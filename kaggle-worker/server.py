"""FastAPI Dual-T4 Burst Worker for Kaggle Notebooks.

Guardrails (Turing SM 7.5 / T4 16GB x2):
- NEVER use torch.bfloat16 or flash-attn.
- Always use torch.float16 or 4-bit NF4 (bitsandbytes).
- Explicit GPU isolation: cuda:0 = image gen + rembg, cuda:1 = RVC inference.
- Call torch.cuda.empty_cache() every 10 generated assets to avoid VRAM fragmentation.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import shutil
import threading
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Literal

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, field_validator

SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$")
WORK_ROOT = Path(os.environ.get("KAGGLE_WORK_ROOT", "/kaggle/working/abah_jobs"))
RVC_MODELS_DIR = Path(os.environ.get("RVC_MODELS_DIR", "/kaggle/input/abah-rvc-models"))
IMAGE_BACKEND = os.environ.get("IMAGE_BACKEND", "sdxl")  # sdxl | flux_nf4
RVC_ALLOW_PASSTHROUGH = os.environ.get("RVC_ALLOW_PASSTHROUGH", "1") == "1"
WORKER_TOKEN = os.environ.get("KAGGLE_WORKER_TOKEN", "")
DRY_RUN = os.environ.get("KAGGLE_WORKER_DRY_RUN", "0") == "1"


def validate_safe_id(value: str, field_name: str = "id") -> str:
    if not SAFE_ID_RE.match(value):
        raise ValueError(f"{field_name} tidak valid: {value!r}")
    return value


class AssetTask(BaseModel):
    asset_id: str
    prompt: str = Field(min_length=3, max_length=1000)
    remove_bg: bool = True

    @field_validator("asset_id")
    @classmethod
    def _chk(cls, v: str) -> str:
        return validate_safe_id(v, "asset_id")


class RvcTask(BaseModel):
    line_id: str
    speaker: Literal["abah", "cucu"]
    wav_name: str

    @field_validator("line_id")
    @classmethod
    def _chk_line(cls, v: str) -> str:
        return validate_safe_id(v, "line_id")

    @field_validator("wav_name")
    @classmethod
    def _chk_wav(cls, v: str) -> str:
        if "/" in v or "\\" in v or ".." in v or not v.endswith(".wav"):
            raise ValueError(f"wav_name tidak valid: {v!r}")
        return v


class BatchRequestMeta(BaseModel):
    episode_id: str
    assets: list[AssetTask] = Field(default_factory=list)
    rvc_tasks: list[RvcTask] = Field(default_factory=list)

    @field_validator("episode_id")
    @classmethod
    def _chk_ep(cls, v: str) -> str:
        return validate_safe_id(v, "episode_id")


app = FastAPI(title="Cerita dari Abah — Kaggle Dual-T4 Worker", version="1.0.0")

_JOBS_LOCK = threading.Lock()
_JOBS: dict[str, dict[str, Any]] = {}
_GPU_RUN_LOCK = threading.Lock()

# Cached lazy-loaded pipelines isolated per GPU
_SD_PIPE: Any = None
_REMBG_SESSION: Any = None
_RVC_INSTANCES: dict[str, Any] = {}


def require_bearer_token(authorization: str | None = Header(default=None)) -> None:
    if not WORKER_TOKEN:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    supplied = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(supplied, WORKER_TOKEN):
        raise HTTPException(status_code=403, detail="Invalid token")


def _safe_extract_zip(zip_path: Path, target_dir: Path) -> None:
    target_resolved = target_dir.resolve()
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.infolist():
            dest = (target_resolved / member.filename).resolve()
            if dest != target_resolved and target_resolved not in dest.parents:
                raise ValueError(f"Zip Slip terdeteksi pada entry: {member.filename}")
        zf.extractall(target_resolved)


def _get_image_pipeline_cuda0() -> tuple[Any, Any]:
    global _SD_PIPE, _REMBG_SESSION
    import torch

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA tidak tersedia untuk worker cuda:0")

    if _SD_PIPE is None:
        if IMAGE_BACKEND == "flux_nf4":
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
            )
            pipe.to("cuda:0")
            _SD_PIPE = pipe
        else:
            from diffusers import AutoencoderKL, StableDiffusionXLPipeline

            vae = AutoencoderKL.from_pretrained(
                "madebyollin/sdxl-vae-fp16-fix",
                torch_dtype=torch.float16,
            )
            pipe = StableDiffusionXLPipeline.from_pretrained(
                "stabilityai/stable-diffusion-xl-base-1.0",
                vae=vae,
                torch_dtype=torch.float16,
                variant="fp16",
                use_safetensors=True,
            )
            pipe.to("cuda:0")
            pipe.enable_attention_slicing()
            _SD_PIPE = pipe

    if _REMBG_SESSION is None:
        from rembg import new_session

        _REMBG_SESSION = new_session(
            "u2net",
            providers=[("CUDAExecutionProvider", {"device_id": 0}), "CPUExecutionProvider"],
        )

    return _SD_PIPE, _REMBG_SESSION


def _run_cuda0_assets(job_id: str, tasks: list[AssetTask], out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    with _JOBS_LOCK:
        _JOBS[job_id]["cuda0"]["status"] = "running"

    if not tasks:
        with _JOBS_LOCK:
            _JOBS[job_id]["cuda0"]["status"] = "done"
        return

    if DRY_RUN:
        from PIL import Image, ImageDraw

        for idx, task in enumerate(tasks, start=1):
            img = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
            draw = ImageDraw.Draw(img)
            draw.rounded_rectangle([40, 40, 472, 472], radius=48, fill=(217, 134, 67, 255))
            img.save(out_dir / f"{task.asset_id}.png", format="PNG")
            with _JOBS_LOCK:
                _JOBS[job_id]["cuda0"]["done"] = idx
        with _JOBS_LOCK:
            _JOBS[job_id]["cuda0"]["status"] = "done"
        return

    import torch
    from rembg import remove

    pipe, rembg_sess = _get_image_pipeline_cuda0()

    with torch.cuda.device("cuda:0"):
        for idx, task in enumerate(tasks, start=1):
            with torch.inference_mode():
                if IMAGE_BACKEND == "flux_nf4":
                    result = pipe(
                        prompt=task.prompt,
                        num_inference_steps=4,
                        guidance_scale=0.0,
                        width=768,
                        height=768,
                    ).images[0]
                else:
                    result = pipe(
                        prompt=task.prompt,
                        negative_prompt="text, watermark, signature, blurry, 3d render, photo",
                        num_inference_steps=25,
                        guidance_scale=6.5,
                        width=1024,
                        height=1024,
                    ).images[0]

            if task.remove_bg:
                result = remove(result, session=rembg_sess)

            result.save(out_dir / f"{task.asset_id}.png", format="PNG")

            with _JOBS_LOCK:
                _JOBS[job_id]["cuda0"]["done"] = idx

            if idx % 10 == 0:
                torch.cuda.empty_cache()

        torch.cuda.empty_cache()

    with _JOBS_LOCK:
        _JOBS[job_id]["cuda0"]["status"] = "done"


def _resolve_rvc_model(speaker: str) -> tuple[Path | None, Path | None]:
    pth = RVC_MODELS_DIR / f"{speaker}.pth"
    idx = RVC_MODELS_DIR / f"{speaker}.index"
    if not pth.is_file():
        return None, None
    return pth, (idx if idx.is_file() else None)


def _get_rvc_cuda1(speaker: str) -> Any | None:
    if speaker in _RVC_INSTANCES:
        return _RVC_INSTANCES[speaker]

    pth, idx = _resolve_rvc_model(speaker)
    if pth is None:
        return None

    from rvc_python.infer import RVCInference

    rvc = RVCInference(device="cuda:1", is_half=True)
    rvc.load_model(str(pth), index_path=str(idx) if idx else "")
    _RVC_INSTANCES[speaker] = rvc
    return rvc


def _run_cuda1_rvc(
    job_id: str,
    tasks: list[RvcTask],
    in_wav_dir: Path,
    out_wav_dir: Path,
) -> None:
    out_wav_dir.mkdir(parents=True, exist_ok=True)
    with _JOBS_LOCK:
        _JOBS[job_id]["cuda1"]["status"] = "running"

    if not tasks:
        with _JOBS_LOCK:
            _JOBS[job_id]["cuda1"]["status"] = "done"
        return

    if DRY_RUN:
        for idx, task in enumerate(tasks, start=1):
            src = in_wav_dir / task.wav_name
            dst = out_wav_dir / f"{task.line_id}.wav"
            shutil.copy2(src, dst)
            with _JOBS_LOCK:
                _JOBS[job_id]["cuda1"]["done"] = idx
        with _JOBS_LOCK:
            _JOBS[job_id]["cuda1"]["status"] = "done"
        return

    import torch

    if torch.cuda.device_count() < 2:
        raise RuntimeError(
            f"Dual-T4 dibutuhkan (cuda:0 & cuda:1), terdeteksi GPU: {torch.cuda.device_count()}"
        )

    with torch.cuda.device("cuda:1"):
        for idx, task in enumerate(tasks, start=1):
            src = in_wav_dir / task.wav_name
            dst = out_wav_dir / f"{task.line_id}.wav"
            if not src.is_file():
                raise FileNotFoundError(f"Base WAV tidak ditemukan di bundle: {task.wav_name}")

            rvc = _get_rvc_cuda1(task.speaker)
            if rvc is None:
                if not RVC_ALLOW_PASSTHROUGH:
                    raise FileNotFoundError(
                        f"Model RVC untuk speaker '{task.speaker}' tidak ditemukan di {RVC_MODELS_DIR}"
                    )
                shutil.copy2(src, dst)
            else:
                rvc.infer_file(str(src), str(dst))

            with _JOBS_LOCK:
                _JOBS[job_id]["cuda1"]["done"] = idx

            if idx % 10 == 0:
                torch.cuda.empty_cache()

        torch.cuda.empty_cache()

    with _JOBS_LOCK:
        _JOBS[job_id]["cuda1"]["status"] = "done"


def _compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _execute_job(job_id: str, meta: BatchRequestMeta, job_dir: Path) -> None:
    in_wav_dir = job_dir / "input_wavs"
    out_root = job_dir / "output"
    out_assets = out_root / "assets"
    out_rvc = out_root / "audio_rvc"
    bundle_path = job_dir / "bundle.zip"

    with _GPU_RUN_LOCK:
        with _JOBS_LOCK:
            _JOBS[job_id]["state"] = "running"
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                fut0 = pool.submit(_run_cuda0_assets, job_id, meta.assets, out_assets)
                fut1 = pool.submit(_run_cuda1_rvc, job_id, meta.rvc_tasks, in_wav_dir, out_rvc)
                fut0.result()
                fut1.result()

            with zipfile.ZipFile(bundle_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for sub_dir, arc_prefix in ((out_assets, "assets"), (out_rvc, "audio_rvc")):
                    if sub_dir.is_dir():
                        for file_path in sorted(sub_dir.iterdir()):
                            if file_path.is_file():
                                zf.write(file_path, arcname=f"{arc_prefix}/{file_path.name}")

            sha256_hex = _compute_sha256(bundle_path)
            with _JOBS_LOCK:
                _JOBS[job_id]["state"] = "completed"
                _JOBS[job_id]["bundle_path"] = str(bundle_path)
                _JOBS[job_id]["sha256"] = sha256_hex
        except Exception as exc:
            with _JOBS_LOCK:
                _JOBS[job_id]["state"] = "failed"
                _JOBS[job_id]["error"] = str(exc)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "image_backend": IMAGE_BACKEND,
        "dry_run": DRY_RUN,
        "rvc_models_dir": str(RVC_MODELS_DIR),
    }


@app.post("/batch/submit", dependencies=[Depends(require_bearer_token)])
async def submit_batch(
    metadata: str = Form(...),
    base_wavs_zip: UploadFile = File(...),
) -> dict[str, str]:
    try:
        meta = BatchRequestMeta.model_validate_json(metadata)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Metadata tidak valid: {exc}") from exc

    job_id = uuid.uuid4().hex[:12]
    job_dir = WORK_ROOT / job_id
    in_wav_dir = job_dir / "input_wavs"
    in_wav_dir.mkdir(parents=True, exist_ok=True)

    zip_upload_path = job_dir / "input_wavs.zip"
    with zip_upload_path.open("wb") as out_f:
        while chunk := await base_wavs_zip.read(1024 * 1024):
            out_f.write(chunk)

    try:
        _safe_extract_zip(zip_upload_path, in_wav_dir)
    except ValueError as exc:
        shutil.rmtree(job_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        zip_upload_path.unlink(missing_ok=True)

    with _JOBS_LOCK:
        _JOBS[job_id] = {
            "job_id": job_id,
            "episode_id": meta.episode_id,
            "state": "queued",
            "cuda0": {
                "total": len(meta.assets),
                "done": 0,
                "status": "queued",
                "backend": IMAGE_BACKEND,
            },
            "cuda1": {
                "total": len(meta.rvc_tasks),
                "done": 0,
                "status": "queued",
            },
            "sha256": None,
            "error": None,
        }

    thread = threading.Thread(
        target=_execute_job,
        args=(job_id, meta, job_dir),
        daemon=True,
    )
    thread.start()
    return {"job_id": job_id}


@app.get("/batch/status/{job_id}", dependencies=[Depends(require_bearer_token)])
def batch_status(job_id: str) -> dict[str, Any]:
    validate_safe_id(job_id, "job_id")
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="job_id tidak ditemukan")
        return {
            "job_id": job["job_id"],
            "episode_id": job["episode_id"],
            "state": job["state"],
            "cuda0": dict(job["cuda0"]),
            "cuda1": dict(job["cuda1"]),
            "sha256": job["sha256"],
            "error": job["error"],
        }


@app.get("/batch/download/{job_id}", dependencies=[Depends(require_bearer_token)])
def batch_download(job_id: str) -> FileResponse:
    validate_safe_id(job_id, "job_id")
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="job_id tidak ditemukan")
        if job["state"] != "completed":
            raise HTTPException(status_code=409, detail=f"Job belum selesai (state={job['state']})")
        bundle_path = Path(job["bundle_path"])
        sha256_hex = job["sha256"]

    if not bundle_path.is_file():
        raise HTTPException(status_code=404, detail="bundle.zip tidak ditemukan")

    return FileResponse(
        path=bundle_path,
        media_type="application/zip",
        filename=f"{job_id}_bundle.zip",
        headers={"X-Bundle-Sha256": sha256_hex or ""},
    )
