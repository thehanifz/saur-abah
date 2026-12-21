"""Kaggle Batch Script Kernel (Dual-T4, tanpa Cloudflare Tunnel).

Pola eksekusi diadaptasi dari asmr-tools:
- Input dibaca dari dataset privat Kaggle (/kaggle/input/*/)
- 2 proses terpisah berjalan paralel:
  - CUDA_VISIBLE_DEVICES=0: SDXL fp16 (atau Flux NF4 compute_dtype=float16) + rembg
  - CUDA_VISIBLE_DEVICES=1: faster-whisper (float16) word_timings + RVC opsional
- DILARANG memakai torch.bfloat16 atau flash-attn (tidak didukung T4 SM 7.5).
- Output /kaggle/working/bundle.zip + summary.json; kernel otomatis mati setelah selesai.
"""

from __future__ import annotations

import glob
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import threading
import time
import zipfile

GPU0_WORKER = r'''
import json, pathlib, sys, time
import torch

torch.cuda.set_device(0)
meta = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"))
out_dir = pathlib.Path(sys.argv[2])
out_dir.mkdir(parents=True, exist_ok=True)
assets = meta.get("assets", [])
backend = meta.get("image_backend", "sdxl")

if not assets:
    print("gpu0: 0 assets, skip", flush=True)
    sys.exit(0)

from PIL import Image, ImageFilter
import numpy as np
from rembg import new_session, remove

if backend == "flux_nf4":
    from diffusers import BitsAndBytesConfig, FluxPipeline
    nf4_cfg = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_compute_dtype=torch.float16,
    )
    pipe = FluxPipeline.from_pretrained(
        "black-forest-labs/FLUX.1-schnell",
        quantization_config=nf4_cfg,
        torch_dtype=torch.float16,
    ).to("cuda:0")
else:
    from diffusers import AutoencoderKL, StableDiffusionXLPipeline
    vae = AutoencoderKL.from_pretrained("madebyollin/sdxl-vae-fp16-fix", torch_dtype=torch.float16)
    pipe = StableDiffusionXLPipeline.from_pretrained(
        "stabilityai/stable-diffusion-xl-base-1.0",
        vae=vae,
        torch_dtype=torch.float16,
        variant="fp16",
        use_safetensors=True,
    ).to("cuda:0")
    pipe.enable_attention_slicing()

rembg_sess = new_session("u2net")
STYLE_SUFFIX = (
    "flat 2D warm editorial vector illustration, bold saturated colors, "
    "thick clean outlines, centered with generous margin, "
    "isolated on pure solid white background #FFFFFF, "
    "no shadow on background, no text, no watermark"
)


def _compose_asset_prompt(raw_prompt: str) -> str:
    clean = str(raw_prompt or "").strip().rstrip(", ")
    low = clean.lower()
    if "#ffffff" in low or "white background" in low:
        return clean
    return f"{clean}, {STYLE_SUFFIX}" if clean else STYLE_SUFFIX


def _refine_cutout_rgba(img: Image.Image, erode_px: int = 1) -> Image.Image:
    """Erode outermost fringe and decontaminate gray/white halo pixels on RGBA cutouts."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    alpha = Image.fromarray(arr[:, :, 3], mode="L")
    for _ in range(max(0, erode_px)):
        alpha = alpha.filter(ImageFilter.MinFilter(3))
    a_np = np.array(alpha, dtype=np.uint8)

    # Cut faint shadow wisps and clean low-saturation gray/white halos on translucent border
    a_np[a_np < 28] = 0
    rgb = arr[:, :, :3].astype(np.int16)
    c_max = rgb.max(axis=2)
    c_min = rgb.min(axis=2)
    low_chroma = (c_max - c_min) <= 28
    pale_fringe = (a_np > 0) & (a_np < 235) & low_chroma & (c_min >= 180)
    a_np[pale_fringe] = 0

    # Decontaminate remaining semi-transparent edge pixels toward crisp ink/subject tone
    semi = (a_np >= 28) & (a_np < 245)
    if np.any(semi):
        af = a_np[semi].astype(np.float32) / 255.0
        # Un-premultiply against white background (#FFFFFF) and clamp safely
        unmixed = (arr[:, :, :3][semi].astype(np.float32) - (1.0 - af[:, None]) * 255.0) / np.maximum(af[:, None], 0.15)
        arr[:, :, :3][semi] = np.clip(unmixed, 0, 255).astype(np.uint8)

    arr[:, :, 3] = a_np
    return Image.fromarray(arr, mode="RGBA")


t0 = time.time()
for idx, task in enumerate(assets, start=1):
    final_prompt = _compose_asset_prompt(task.get("prompt", ""))
    with torch.inference_mode():
        if backend == "flux_nf4":
            img = pipe(prompt=final_prompt, num_inference_steps=4, guidance_scale=0.0, width=1024, height=1024).images[0]
        else:
            img = pipe(
                prompt=final_prompt,
                negative_prompt="text, watermark, signature, blurry, 3d render, photo",
                num_inference_steps=25,
                guidance_scale=6.5,
                width=1024,
                height=1024,
            ).images[0]
    if task.get("remove_bg", True):
        try:
            img = remove(
                img,
                session=rembg_sess,
                alpha_matting=True,
                alpha_matting_foreground_threshold=245,
                alpha_matting_background_threshold=18,
                alpha_matting_erode_size=12,
            )
        except Exception:
            img = remove(img, session=rembg_sess)
        img = _refine_cutout_rgba(img, erode_px=1)
    img.save(out_dir / f"{task['asset_id']}.png", format="PNG")
    print(f"gpu0: {idx}/{len(assets)} assets ({time.time() - t0:.1f}s)", flush=True)
    if idx % 10 == 0:
        torch.cuda.empty_cache()

torch.cuda.empty_cache()
print("gpu0: DONE", flush=True)
'''

GPU1_WORKER = r'''
import json, pathlib, shutil, sys, time
import torch

torch.cuda.set_device(0)
meta = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"))
in_dir = pathlib.Path(sys.argv[2])
out_root = pathlib.Path(sys.argv[3])

whisper_tasks = meta.get("whisper_tasks", [])
rvc_tasks = meta.get("rvc_tasks", [])

if whisper_tasks:
    import wave
    import numpy as np
    from faster_whisper import WhisperModel

    def _load_wav_16k_float32(wav_path: pathlib.Path) -> np.ndarray:
        with wave.open(str(wav_path), "rb") as wf:
            sr = wf.getframerate()
            ch = wf.getnchannels()
            raw = wf.readframes(wf.getnframes())
        arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if ch > 1:
            arr = arr.reshape(-1, ch).mean(axis=1)
        if sr != 16000 and len(arr) > 0:
            try:
                import math
                from scipy.signal import resample_poly
                g = math.gcd(16000, sr)
                arr = resample_poly(arr, 16000 // g, sr // g).astype(np.float32)
            except Exception:
                if sr > 16000:
                    kernel_w = max(2, int(round(sr / 16000.0)))
                    kernel = np.ones(kernel_w, dtype=np.float32) / float(kernel_w)
                    arr = np.convolve(arr, kernel, mode="same")
                new_len = max(1, int(round(len(arr) * 16000.0 / sr)))
                x_old = np.linspace(0.0, 1.0, num=len(arr), endpoint=False)
                x_new = np.linspace(0.0, 1.0, num=new_len, endpoint=False)
                arr = np.interp(x_new, x_old, arr).astype(np.float32)
        return arr

    _PODCAST_PROMPT = (
        "Podcast bahasa Indonesia santai dengan logat Sunda antara Abah dan Cucu. "
        "Contoh istilah: Abah, Jang, Ujang, POVcast Motion, teh, mah, atuh, sok, QRIS, rupiah."
    )
    model_size = meta.get("whisper_model", "large-v3")
    def _run_whisper_on(dev: str, ctype: str) -> dict:
        m = WhisperModel(model_size, device=dev, compute_type=ctype)
        out_map = {}
        t_start = time.time()
        for idx, task in enumerate(whisper_tasks, start=1):
            wav_path = in_dir / task["wav_name"]
            if not wav_path.is_file():
                continue
            audio_16k = _load_wav_16k_float32(wav_path)
            segments, _ = m.transcribe(
                audio_16k,
                language="id",
                word_timestamps=True,
                vad_filter=False,
                condition_on_previous_text=False,
                compression_ratio_threshold=2.2,
                no_speech_threshold=0.6,
                initial_prompt=_PODCAST_PROMPT,
            )
            seg_list = list(segments)
            words = []
            for seg in seg_list:
                for w in getattr(seg, "words", []) or []:
                    words.append({
                        "word": w.word.strip(),
                        "startSec": round(float(w.start), 4),
                        "endSec": round(float(w.end), 4),
                    })
            out_map[task["line_id"]] = words
            print(f"gpu1-whisper ({dev}): {idx}/{len(whisper_tasks)} ({time.time() - t_start:.1f}s)", flush=True)
        del m
        return out_map

    try:
        word_timings = _run_whisper_on("cuda", "float16")
    except Exception as exc:
        print(f"gpu1-whisper: CUDA float16 gagal saat inferensi ({exc}), fallback CPU int8...", flush=True)
        word_timings = _run_whisper_on("cpu", "int8")
    (out_root / "word_timings.json").write_text(json.dumps(word_timings, indent=2, ensure_ascii=False), encoding="utf-8")
    torch.cuda.empty_cache()

if rvc_tasks:
    rvc_out = out_root / "audio_rvc"
    rvc_out.mkdir(parents=True, exist_ok=True)
    models_dir = pathlib.Path(meta.get("rvc_models_dir", "/kaggle/input/abah-rvc-models"))
    allow_pass = bool(meta.get("rvc_allow_passthrough", True))
    loaded = {}
    for idx, task in enumerate(rvc_tasks, start=1):
        src = in_dir / task["wav_name"]
        dst = rvc_out / f"{task['line_id']}.wav"
        spk = task["speaker"]
        if spk not in loaded:
            pth = models_dir / f"{spk}.pth"
            idx_file = models_dir / f"{spk}.index"
            if pth.is_file():
                from rvc_python.infer import RVCInference
                inst = RVCInference(device="cuda:0", is_half=True)
                inst.load_model(str(pth), index_path=str(idx_file) if idx_file.is_file() else "")
                loaded[spk] = inst
            else:
                loaded[spk] = None
        if loaded[spk] is None:
            if not allow_pass:
                raise FileNotFoundError(f"Model RVC {spk}.pth tidak ditemukan")
            shutil.copy2(src, dst)
        else:
            loaded[spk].infer_file(str(src), str(dst))
        if idx % 10 == 0:
            torch.cuda.empty_cache()
    torch.cuda.empty_cache()

print("gpu1: DONE", flush=True)
'''


def _install_deps(need_images: bool, need_whisper: bool, need_rvc: bool) -> None:
    pkgs = ["pillow"]
    if need_images:
        pkgs.extend(["diffusers>=0.31.0", "transformers>=4.46.0", "accelerate>=1.0.0", "bitsandbytes>=0.44.0", "rembg[gpu]>=2.0.59"])
    if need_whisper:
        pkgs.append("faster-whisper>=1.1.0")
    if need_rvc:
        pkgs.append("rvc-python>=0.1.5")
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", *pkgs], check=True)


def _compute_sha256(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    t_all = time.time()
    meta_files = sorted(glob.glob("/kaggle/input/**/batch_meta.json", recursive=True))
    if not meta_files:
        raise FileNotFoundError("batch_meta.json tidak ditemukan di /kaggle/input/")
    meta_path = pathlib.Path(meta_files[0])
    in_dir = meta_path.parent
    meta = json.loads(meta_path.read_text(encoding="utf-8"))

    need_images = bool(meta.get("assets"))
    need_whisper = bool(meta.get("whisper_tasks"))
    need_rvc = bool(meta.get("rvc_tasks"))
    _install_deps(need_images, need_whisper, need_rvc)

    import torch
    ngpu = torch.cuda.device_count()
    print(f"Detected GPUs: {ngpu}", flush=True)

    work_out = pathlib.Path("/tmp/burst_out")
    assets_out = work_out / "assets"
    assets_out.mkdir(parents=True, exist_ok=True)

    pathlib.Path("/tmp/gpu0_worker.py").write_text(GPU0_WORKER, encoding="utf-8")
    pathlib.Path("/tmp/gpu1_worker.py").write_text(GPU1_WORKER, encoding="utf-8")

    procs = []
    env0 = dict(os.environ)
    env0["CUDA_VISIBLE_DEVICES"] = "0"
    p0 = subprocess.Popen(
        [sys.executable, "/tmp/gpu0_worker.py", str(meta_path), str(assets_out)],
        env=env0, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1,
    )
    procs.append(("gpu0", p0))

    env1 = dict(os.environ)
    env1["CUDA_VISIBLE_DEVICES"] = "1" if ngpu >= 2 else "0"
    nv_libs = [str(p) for p in pathlib.Path("/usr/local").rglob("nvidia/*/lib") if p.is_dir()]
    if nv_libs:
        cur_ld = env1.get("LD_LIBRARY_PATH", "")
        env1["LD_LIBRARY_PATH"] = ":".join(nv_libs + ([cur_ld] if cur_ld else []))
    p1 = subprocess.Popen(
        [sys.executable, "/tmp/gpu1_worker.py", str(meta_path), str(in_dir), str(work_out)],
        env=env1, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1,
    )
    procs.append(("gpu1", p1))

    def _pump(proc: subprocess.Popen[str]) -> None:
        assert proc.stdout is not None
        for line in proc.stdout:
            line = line.rstrip()
            if line:
                print(line, flush=True)
        proc.wait()

    threads = [threading.Thread(target=_pump, args=(pr,), daemon=True) for _, pr in procs]
    for th in threads:
        th.start()
    for th in threads:
        th.join()

    for label, pr in procs:
        if pr.returncode != 0:
            raise RuntimeError(f"Worker {label} gagal dengan exit={pr.returncode}")

    bundle_path = pathlib.Path("/kaggle/working/bundle.zip")
    packed_files = []
    with zipfile.ZipFile(bundle_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in sorted(work_out.rglob("*")):
            if p.is_file():
                arc = p.relative_to(work_out).as_posix()
                zf.write(p, arcname=arc)
                packed_files.append(arc)

    summary = {
        "ok": True,
        "episode_id": meta.get("episode_id"),
        "sha256": _compute_sha256(bundle_path),
        "files": packed_files,
        "elapsed_sec": round(time.time() - t_all, 1),
    }
    pathlib.Path("/kaggle/working/summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("BURST SUMMARY:", json.dumps(summary), flush=True)


if __name__ == "__main__":
    main()
