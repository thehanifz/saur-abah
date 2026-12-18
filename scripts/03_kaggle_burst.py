#!/usr/bin/env python3
"""Stage 3 — Kaggle Burst Sync via Private Dataset + Batch Script Kernel (tanpa tunnel).

Diadaptasi dari pola /mnt/nvme/asmr-tools:
1. Kemas batch_meta.json + audio WAV ke folder stage dataset -> create/version ke Kaggle.
2. Push batch script kernel (GPU T4 x2) -> tunggu COMPLETE (GPU otomatis mati setelah selesai).
3. Unduh output bundle.zip + summary.json -> verifikasi SHA-256 -> ekstrak aman ke episodes/<ep_id>/.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

from align_scene_whisper import realign_episode_from_scene_whisper
from pipeline_common import (
    ASSETS_SHARED_DIR,
    ROOT_DIR,
    clean_subtitle_text,
    get_tts_text,
    load_manifest,
    load_status,
    update_status,
)

KAGGLE_WORKER_DIR = ROOT_DIR / "kaggle-worker"
DEFAULT_OWNER = "thehanifz"


def find_kaggle_cli() -> str:
    env_cli = os.environ.get("KAGGLE_CLI", "").strip()
    if env_cli and Path(env_cli).is_file():
        return env_cli
    for cand in (
        Path(sys.executable).parent / "kaggle",
        ROOT_DIR / ".venv" / "bin" / "kaggle",
    ):
        if cand.is_file():
            return str(cand)
    found = shutil.which("kaggle")
    if found:
        return found
    raise FileNotFoundError("Kaggle CLI tidak ditemukan; install paket 'kaggle' di .venv")


def run_kaggle(args: list[str], timeout: int = 300) -> tuple[int, str, str]:
    cli = find_kaggle_cli()
    proc = subprocess.run(
        [cli, *args],
        text=True,
        capture_output=True,
        timeout=timeout,
        env=os.environ.copy(),
    )
    return proc.returncode, proc.stdout or "", proc.stderr or ""


def compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def safe_extract_bundle(zip_path: Path, ep_dir: Path) -> list[str]:
    ep_resolved = ep_dir.resolve()
    extracted: list[str] = []
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.infolist():
            if member.is_dir():
                continue
            dest = (ep_resolved / member.filename).resolve()
            if dest != ep_resolved and ep_resolved not in dest.parents:
                raise ValueError(f"Zip Slip terdeteksi pada entry: {member.filename}")
            rel = dest.relative_to(ep_resolved).as_posix()
            if not (
                rel.startswith("assets/")
                or rel.startswith("audio_rvc/")
                or rel == "word_timings.json"
            ):
                raise ValueError(f"Path tidak diizinkan dalam bundle.zip: {rel}")
            dest.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(member, "r") as src, dest.open("wb") as dst:
                dst.write(src.read())
            extracted.append(rel)
    return extracted


def stage_dataset_dir(
    ep_dir: Path,
    manifest_assets: list,
    timings: dict,
    dataset_slug: str,
    *,
    include_whisper: bool,
    include_rvc: bool,
) -> Path:
    stage_dir = ep_dir / "kaggle_stage_in"
    shutil.rmtree(stage_dir, ignore_errors=True)
    stage_dir.mkdir(parents=True, exist_ok=True)

    slug_tail = dataset_slug.split("/", 1)[-1]
    ds_meta = {
        "title": slug_tail.replace("-", " ").title(),
        "id": dataset_slug,
        "licenses": [{"name": "CC0-1.0"}],
    }
    (stage_dir / "dataset-metadata.json").write_text(
        json.dumps(ds_meta, indent=2), encoding="utf-8"
    )

    whisper_tasks: list[dict] = []
    rvc_tasks: list[dict] = []
    copied_wavs: set[str] = set()

    if include_whisper or include_rvc:
        for scene_id, scene_data in timings.get("scenes", {}).items():
            lines = scene_data.get("lines", [])
            unique_wavs = {str(l.get("wav_file") or "") for l in lines if l.get("wav_file")}
            shared_scene_wav = len(lines) > 1 and len(unique_wavs) == 1

            for idx_l, line in enumerate(lines):
                wav_path = ep_dir / line["wav_file"]
                if not wav_path.is_file():
                    raise FileNotFoundError(f"WAV dasar tidak ditemukan: {wav_path}")
                arcname = wav_path.name
                if arcname not in copied_wavs:
                    shutil.copy2(wav_path, stage_dir / arcname)
                    copied_wavs.add(arcname)
                if include_whisper:
                    if shared_scene_wav:
                        if idx_l == 0:
                            joined_txt = " ".join(clean_subtitle_text(get_tts_text(x)) for x in lines)
                            whisper_tasks.append(
                                {
                                    "line_id": f"__scene_{scene_id}",
                                    "wav_name": arcname,
                                    "text": joined_txt,
                                }
                            )
                    elif line.get("play_audio", True):
                        whisper_tasks.append(
                            {
                                "line_id": line["line_id"],
                                "wav_name": arcname,
                                "text": clean_subtitle_text(get_tts_text(line)),
                            }
                        )
                if include_rvc and (not shared_scene_wav or idx_l == 0):
                    rvc_tasks.append(
                        {
                            "line_id": line["line_id"],
                            "speaker": line["speaker"],
                            "wav_name": arcname,
                        }
                    )

    batch_meta = {
        "episode_id": ep_dir.name,
        "image_backend": os.environ.get("IMAGE_BACKEND", "sdxl"),
        "whisper_model": os.environ.get("WHISPER_MODEL", "large-v3"),
        "rvc_models_dir": os.environ.get("RVC_MODELS_DIR", "/kaggle/input/abah-rvc-models"),
        "rvc_allow_passthrough": os.environ.get("RVC_ALLOW_PASSTHROUGH", "1") == "1",
        "assets": [a.model_dump() for a in manifest_assets],
        "whisper_tasks": whisper_tasks,
        "rvc_tasks": rvc_tasks,
    }
    (stage_dir / "batch_meta.json").write_text(
        json.dumps(batch_meta, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return stage_dir


def has_reusable_asset(ep_dir: Path, asset_id: str) -> bool:
    """True when asset exists in episode folder OR shared objects library."""
    for base_dir in (ep_dir / "assets", ASSETS_SHARED_DIR / "objects"):
        for ext in ("png", "jpg", "jpeg", "webp", "svg"):
            if (base_dir / f"{asset_id}.{ext}").is_file():
                return True
    return False


def expected_outputs_present(
    ep_dir: Path,
    manifest_assets: list,
    timings: dict,
    require_rvc: bool,
) -> bool:
    for asset in manifest_assets:
        if not has_reusable_asset(ep_dir, asset.asset_id):
            return False
    if require_rvc:
        for scene_data in timings.get("scenes", {}).values():
            for line in scene_data.get("lines", []):
                if not (ep_dir / "audio_rvc" / f"{line['line_id']}.wav").is_file():
                    return False
    return True


def _push_dataset_and_wait(stage_dir: Path, dataset_slug: str, ep_id: str) -> None:
    rc, _, _ = run_kaggle(["datasets", "status", dataset_slug], timeout=60)
    if rc == 0:
        print(f"[KAGGLE] Update versi dataset {dataset_slug}...")
        rc2, so, se = run_kaggle(
            [
                "datasets",
                "version",
                "-p",
                str(stage_dir),
                "-m",
                f"batch {ep_id}",
                "--dir-mode",
                "zip",
            ],
            timeout=600,
        )
    else:
        print(f"[KAGGLE] Buat dataset privat baru {dataset_slug}...")
        rc2, so, se = run_kaggle(
            ["datasets", "create", "-p", str(stage_dir), "--dir-mode", "zip"],
            timeout=600,
        )
    if rc2 != 0:
        raise RuntimeError(f"Upload dataset gagal:\n{so}\n{se}")

    deadline = time.monotonic() + 300
    while time.monotonic() < deadline:
        rc_s, so_s, se_s = run_kaggle(["datasets", "status", dataset_slug], timeout=60)
        if rc_s == 0 and "ready" in (so_s + se_s).lower():
            print(f"[OK] Dataset {dataset_slug} ready")
            return
        time.sleep(5)
    raise TimeoutError(f"Dataset {dataset_slug} tidak kunjung ready")


def _push_kernel_and_wait(
    ep_dir: Path,
    dataset_slug: str,
    kernel_slug: str,
    poll_interval: float,
    timeout_sec: float,
    max_queue_sec: float = 1800.0,
) -> None:
    push_dir = ep_dir / "kaggle_kernel_push"
    shutil.rmtree(push_dir, ignore_errors=True)
    push_dir.mkdir(parents=True, exist_ok=True)

    shutil.copy2(KAGGLE_WORKER_DIR / "burst_kernel.py", push_dir / "burst_kernel.py")
    kmeta = {
        "id": kernel_slug,
        "title": kernel_slug.split("/", 1)[-1].replace("-", " ").title(),
        "code_file": "burst_kernel.py",
        "language": "python",
        "kernel_type": "script",
        "is_private": True,
        "enable_gpu": True,
        "enable_internet": True,
        "dataset_sources": [dataset_slug],
        "competition_sources": [],
        "kernel_sources": [],
        "model_sources": [],
    }
    (push_dir / "kernel-metadata.json").write_text(json.dumps(kmeta, indent=2), encoding="utf-8")

    rc, so, se = run_kaggle(["kernels", "push", "-p", str(push_dir)], timeout=180)
    if rc != 0:
        raise RuntimeError(f"kaggle kernels push gagal:\n{so}\n{se}")
    print(f"[KAGGLE] Kernel {kernel_slug} di-push; memantau progres GPU...")

    deadline = time.monotonic() + timeout_sec
    last_st = None
    queued_since: float | None = None
    queue_resets = 0
    max_queue_resets = 3

    while time.monotonic() < deadline:
        rc_s, so_s, se_s = run_kaggle(["kernels", "status", kernel_slug], timeout=60)
        m = re.search(r"KernelWorkerStatus\.(\w+)", so_s + se_s)
        st = m.group(1) if m else "UNKNOWN"
        if st != last_st:
            print(f"[POLL] Kernel status: {st}")
            last_st = st
        if st == "COMPLETE":
            return
        if st == "QUEUED":
            now = time.monotonic()
            if queued_since is None:
                queued_since = now
            elif max_queue_sec > 0 and (now - queued_since) >= max_queue_sec:
                if queue_resets >= max_queue_resets:
                    raise TimeoutError(
                        f"Kernel {kernel_slug} tetap QUEUED > {max_queue_sec:.0f}s setelah {queue_resets}x reset."
                    )
                queue_resets += 1
                print(
                    f"[QUEUE-RESET {queue_resets}/{max_queue_resets}] Kernel QUEUED > "
                    f"{max_queue_sec:.0f}s; menghapus semua sesi & memulai ulang..."
                )
                run_kaggle(["kernels", "delete", "-y", kernel_slug], timeout=120)
                time.sleep(5)
                rc_r, so_r, se_r = run_kaggle(["kernels", "push", "-p", str(push_dir)], timeout=180)
                if rc_r != 0:
                    raise RuntimeError(f"Push ulang kernel gagal:\n{so_r}\n{se_r}")
                queued_since = None
                last_st = None
                deadline = time.monotonic() + timeout_sec
                continue
        else:
            queued_since = None
        if st in ("ERROR", "CANCELLED", "CANCEL_ACKED"):
            err_dir = ep_dir / "kaggle_err_log"
            shutil.rmtree(err_dir, ignore_errors=True)
            err_dir.mkdir(parents=True, exist_ok=True)
            run_kaggle(["kernels", "output", kernel_slug, "-p", str(err_dir)], timeout=120)
            for lf in sorted(err_dir.glob("*.log")):
                print(f"=== KAGGLE LOG TAIL ({lf.name}) ===")
                print(lf.read_text(errors="replace")[-2000:])
            raise RuntimeError(f"Kernel Kaggle berakhir dengan status {st}")
        time.sleep(poll_interval)
    raise TimeoutError(f"Kernel {kernel_slug} timeout setelah {timeout_sec}s")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Stage 3: Sync batch job with Kaggle Dataset + Batch Script Kernel"
    )
    parser.add_argument("--episode-id", required=True)
    parser.add_argument("--force", action="store_true")
    parser.add_argument(
        "--force-rvc",
        action="store_true",
        help="Paksa konversi RVC di Kaggle meski Stage 2 memakai Gemini TTS",
    )
    parser.add_argument(
        "--force-whisper",
        action="store_true",
        help="Jalankan faster-whisper di Kaggle meski tidak ada prompt aset gambar",
    )
    parser.add_argument("--assets-only", action="store_true", help="Hanya generate aset gambar, tanpa whisper/RVC")
    parser.add_argument("--whisper-only", action="store_true", help="Hanya jalankan faster-whisper (skip generate gambar)")
    parser.add_argument("--force-assets", action="store_true", help="Paksa timpa ulang seluruh PNG aset meski sudah ada")
    parser.add_argument("--resume", action="store_true", help="Lanjut polling & unduh kernel aktif")
    parser.add_argument("--poll-interval", type=float, default=15.0)
    parser.add_argument("--max-queue-sec", type=float, default=1800.0, help="Batas QUEUED sebelum reset semua sesi & restart (default 30 menit = 1800s)")
    parser.add_argument("--timeout-sec", type=float, default=7200.0)
    args = parser.parse_args()

    ep_dir, manifest = load_manifest(args.episode_id)
    timings_path = ep_dir / "timings.json"
    if not timings_path.is_file():
        raise FileNotFoundError("timings.json belum ada; jalankan 02_audio_base.py dulu.")
    timings = json.loads(timings_path.read_text(encoding="utf-8"))

    needs_rvc = bool(timings.get("needs_rvc", False) or args.force_rvc)
    has_assets = bool(manifest.assets_to_generate)

    if not has_assets and not needs_rvc and not args.force_whisper:
        print("[SKIP] Tidak ada aset visual maupun RVC (Gemini TTS aktif); sesi Kaggle tidak diperlukan.")
        update_status(
            ep_dir,
            "03_kaggle_burst",
            {"status": "skipped", "reason": "gemini_tts_active_no_assets"},
        )
        return

    if not os.environ.get("KAGGLE_API_TOKEN", "").strip():
        raise SystemExit("ERROR: KAGGLE_API_TOKEN belum diisi di .env atau environment.")

    owner = os.environ.get("KAGGLE_USERNAME", DEFAULT_OWNER).strip() or DEFAULT_OWNER
    dataset_slug = os.environ.get("KAGGLE_DATASET", f"{owner}/saur-abah-burst-input").strip()
    kernel_slug = os.environ.get("KAGGLE_KERNEL", f"{owner}/saur-abah-burst-worker").strip()

    status = load_status(ep_dir)
    stage_status = status.get("stages", {}).get("03_kaggle_burst", {})

    if (
        not args.force
        and not args.resume
        and stage_status.get("status") == "done"
        and expected_outputs_present(ep_dir, manifest.assets_to_generate, timings, needs_rvc)
    ):
        print("[SKIP] Stage 03_kaggle_burst sudah selesai dan seluruh output tersedia.")
        return

    if not args.resume:
        if args.whisper_only:
            pending_assets = []
        elif args.force_assets:
            pending_assets = manifest.assets_to_generate
        else:
            missing = [
                spec
                for spec in manifest.assets_to_generate
                if not has_reusable_asset(ep_dir, spec.asset_id)
            ]
            pending_assets = missing

        stage_dir = stage_dataset_dir(
            ep_dir,
            pending_assets,
            timings,
            dataset_slug,
            include_whisper=(not args.assets_only) and bool(timings.get("scenes")),
            include_rvc=needs_rvc,
        )
        _push_dataset_and_wait(stage_dir, dataset_slug, manifest.episode_id)
        update_status(
            ep_dir,
            "03_kaggle_burst",
            {"status": "running", "dataset": dataset_slug, "kernel": kernel_slug},
        )
        _push_kernel_and_wait(
            ep_dir,
            dataset_slug,
            kernel_slug,
            args.poll_interval,
            args.timeout_sec,
            max_queue_sec=args.max_queue_sec,
        )
    else:
        print(f"[RESUME] Polling kernel {kernel_slug}...")
        deadline = time.monotonic() + args.timeout_sec
        while time.monotonic() < deadline:
            _, so_s, se_s = run_kaggle(["kernels", "status", kernel_slug], timeout=60)
            m = re.search(r"KernelWorkerStatus\.(\w+)", so_s + se_s)
            st = m.group(1) if m else "UNKNOWN"
            if st == "COMPLETE":
                break
            if st in ("ERROR", "CANCELLED", "CANCEL_ACKED"):
                raise RuntimeError(f"Kernel berakhir dengan status {st}")
            time.sleep(args.poll_interval)

    out_dl_dir = ep_dir / "kaggle_stage_out"
    shutil.rmtree(out_dl_dir, ignore_errors=True)
    out_dl_dir.mkdir(parents=True, exist_ok=True)
    rc_o, so_o, se_o = run_kaggle(
        ["kernels", "output", kernel_slug, "-p", str(out_dl_dir)],
        timeout=600,
    )
    if rc_o != 0:
        raise RuntimeError(f"kaggle kernels output gagal:\n{so_o}\n{se_o}")

    summary_path = out_dl_dir / "summary.json"
    bundle_path = out_dl_dir / "bundle.zip"
    if not summary_path.is_file() or not bundle_path.is_file():
        raise FileNotFoundError("Output Kaggle tidak lengkap (summary.json / bundle.zip tidak ada)")

    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    actual_sha = compute_sha256(bundle_path)
    if summary.get("sha256") and actual_sha != summary["sha256"]:
        raise ValueError(f"Checksum SHA-256 tidak cocok! expected={summary['sha256']} actual={actual_sha}")

    extracted = safe_extract_bundle(bundle_path, ep_dir)
    wt_path = ep_dir / "word_timings.json"
    if wt_path.is_file():
        wt_data = json.loads(wt_path.read_text(encoding="utf-8"))
        if any(str(k).startswith("__scene_") for k in wt_data.keys()):
            align_summary = realign_episode_from_scene_whisper(ep_dir, wt_data, manifest)
            print(
                f"[ALIGN] Penyelarasan Whisper selesai: {align_summary['aligned_scenes']} scene, "
                f"{align_summary['word_timings_lines']} baris ({align_summary['total_duration_sec']}s)."
            )
    update_status(
        ep_dir,
        "03_kaggle_burst",
        {
            "status": "done",
            "kernel": kernel_slug,
            "sha256": actual_sha,
            "extracted_count": len(extracted),
            "elapsed_sec": summary.get("elapsed_sec"),
        },
    )
    print(f"[DONE] Bundle Kaggle terverifikasi ({len(extracted)} file diekstrak ke {ep_dir}). GPU otomatis mati.")


if __name__ == "__main__":
    main()
