#!/usr/bin/env python3
"""Stage 3 — Kaggle Burst Sync Client (submit, poll, verify SHA-256, safe extract)."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import time
import zipfile
from pathlib import Path

import httpx

from pipeline_common import (
    load_manifest,
    load_status,
    update_status,
)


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
            # Only allow assets/* or audio_rvc/*
            rel = dest.relative_to(ep_resolved).as_posix()
            if not (rel.startswith("assets/") or rel.startswith("audio_rvc/")):
                raise ValueError(f"Path tidak diizinkan dalam bundle.zip: {rel}")
            dest.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(member, "r") as src, dest.open("wb") as dst:
                dst.write(src.read())
            extracted.append(rel)
    return extracted


def build_base_wavs_zip(
    ep_dir: Path,
    timings: dict,
    out_zip: Path,
    include_rvc: bool,
) -> list[dict]:
    rvc_tasks: list[dict] = []
    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        if not include_rvc:
            return rvc_tasks
        seen_wavs: set[str] = set()
        for scene_data in timings.get("scenes", {}).values():
            for line in scene_data.get("lines", []):
                wav_rel = line["wav_file"]
                wav_path = ep_dir / wav_rel
                if not wav_path.is_file():
                    raise FileNotFoundError(f"WAV dasar tidak ditemukan: {wav_path}")
                arcname = wav_path.name
                if arcname not in seen_wavs:
                    zf.write(wav_path, arcname=arcname)
                    seen_wavs.add(arcname)
                rvc_tasks.append(
                    {
                        "line_id": line["line_id"],
                        "speaker": line["speaker"],
                        "wav_name": arcname,
                    }
                )
    return rvc_tasks


def expected_outputs_present(
    ep_dir: Path,
    manifest_assets: list,
    timings: dict,
    require_rvc: bool,
) -> bool:
    for asset in manifest_assets:
        if not (ep_dir / "assets" / f"{asset.asset_id}.png").is_file():
            return False
    if require_rvc:
        for scene_data in timings.get("scenes", {}).values():
            for line in scene_data.get("lines", []):
                if not (ep_dir / "audio_rvc" / f"{line['line_id']}.wav").is_file():
                    return False
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 3: Sync batch job with Kaggle Dual-T4")
    parser.add_argument("--episode-id", required=True)
    parser.add_argument(
        "--kaggle-url",
        default=os.environ.get("KAGGLE_TUNNEL_URL", ""),
        help="Base URL Cloudflare Tunnel Kaggle (atau env KAGGLE_TUNNEL_URL)",
    )
    parser.add_argument(
        "--token",
        default=os.environ.get("KAGGLE_WORKER_TOKEN", ""),
        help="Bearer token worker (atau env KAGGLE_WORKER_TOKEN)",
    )
    parser.add_argument("--job-id", help="Resume polling/download job_id yang sudah ada")
    parser.add_argument("--poll-interval", type=float, default=5.0)
    parser.add_argument("--timeout-sec", type=float, default=1800.0)
    parser.add_argument("--force", action="store_true")
    parser.add_argument(
        "--force-rvc",
        action="store_true",
        help="Paksa kirim audio ke Kaggle RVC meskipun memakai Gemini TTS",
    )
    args = parser.parse_args()

    ep_dir, manifest = load_manifest(args.episode_id)
    timings_path = ep_dir / "timings.json"
    if not timings_path.is_file():
        raise FileNotFoundError("timings.json belum ada; jalankan 02_audio_base.py dulu.")
    timings = json.loads(timings_path.read_text(encoding="utf-8"))

    needs_rvc = bool(timings.get("needs_rvc", False) or args.force_rvc)

    if not manifest.assets_to_generate and not needs_rvc:
        print("[SKIP] Tidak ada aset visual maupun RVC (Gemini TTS aktif); sesi Kaggle tidak diperlukan.")
        update_status(
            ep_dir,
            "03_kaggle_burst",
            {"status": "skipped", "reason": "gemini_tts_active_no_assets"},
        )
        return

    if not args.kaggle_url:
        raise SystemExit("ERROR: --kaggle-url (atau env KAGGLE_TUNNEL_URL) wajib diisi.")

    base_url = args.kaggle_url.rstrip("/")
    status = load_status(ep_dir)
    stage_status = status.get("stages", {}).get("03_kaggle_burst", {})

    if (
        not args.force
        and not args.job_id
        and stage_status.get("status") == "done"
        and expected_outputs_present(ep_dir, manifest.assets_to_generate, timings, needs_rvc)
    ):
        print("[SKIP] Stage 03_kaggle_burst sudah selesai dan seluruh output tersedia.")
        return

    headers = {}
    if args.token:
        headers["Authorization"] = f"Bearer {args.token}"

    job_id = args.job_id or (
        stage_status.get("job_id")
        if not args.force and stage_status.get("status") in {"submitted", "running"}
        else None
    )

    with httpx.Client(base_url=base_url, headers=headers, timeout=120.0) as client:
        if not job_id:
            upload_zip = ep_dir / "base_wavs_upload.zip"
            try:
                rvc_tasks = build_base_wavs_zip(ep_dir, timings, upload_zip, include_rvc=needs_rvc)
                meta_payload = {
                    "episode_id": manifest.episode_id,
                    "assets": [a.model_dump() for a in manifest.assets_to_generate],
                    "rvc_tasks": rvc_tasks,
                }
                print(
                    f"[SUBMIT] Mengirim {len(meta_payload['assets'])} prompt aset + "
                    f"{len(rvc_tasks)} WAV ke {base_url}..."
                )
                with upload_zip.open("rb") as f:
                    resp = client.post(
                        "/batch/submit",
                        data={"metadata": json.dumps(meta_payload)},
                        files={"base_wavs_zip": ("base_wavs.zip", f, "application/zip")},
                    )
                resp.raise_for_status()
                job_id = resp.json()["job_id"]
                update_status(
                    ep_dir,
                    "03_kaggle_burst",
                    {"status": "submitted", "job_id": job_id},
                )
                print(f"[OK] job_id={job_id}")
            finally:
                upload_zip.unlink(missing_ok=True)
        else:
            print(f"[RESUME] Melanjutkan polling job_id={job_id}...")

        deadline = time.monotonic() + args.timeout_sec
        expected_sha256: str | None = None
        while True:
            if time.monotonic() > deadline:
                raise TimeoutError(f"Timeout menunggu job {job_id} selesai.")

            st_resp = client.get(f"/batch/status/{job_id}")
            st_resp.raise_for_status()
            st_data = st_resp.json()

            c0 = st_data.get("cuda0", {})
            c1 = st_data.get("cuda1", {})
            state = st_data.get("state")
            print(
                f"[POLL] state={state} | cuda:0 {c0.get('done', 0)}/{c0.get('total', 0)} ({c0.get('status')}) | "
                f"cuda:1 {c1.get('done', 0)}/{c1.get('total', 0)} ({c1.get('status')})"
            )

            if state == "completed":
                expected_sha256 = st_data.get("sha256")
                break
            if state == "failed":
                raise RuntimeError(f"Job Kaggle gagal: {st_data.get('error')}")

            time.sleep(args.poll_interval)

        bundle_path = ep_dir / "bundle.zip"
        print(f"[DOWNLOAD] Mengunduh {bundle_path.name}...")
        with client.stream("GET", f"/batch/download/{job_id}") as dl_resp:
            dl_resp.raise_for_status()
            header_sha = dl_resp.headers.get("X-Bundle-Sha256")
            if header_sha:
                expected_sha256 = expected_sha256 or header_sha
            with bundle_path.open("wb") as out_f:
                for chunk in dl_resp.iter_bytes(chunk_size=1024 * 1024):
                    out_f.write(chunk)

        actual_sha256 = compute_sha256(bundle_path)
        if expected_sha256 and actual_sha256 != expected_sha256:
            raise ValueError(
                f"Checksum SHA-256 tidak cocok! expected={expected_sha256}, actual={actual_sha256}"
            )

        extracted_files = safe_extract_bundle(bundle_path, ep_dir)
        update_status(
            ep_dir,
            "03_kaggle_burst",
            {
                "status": "done",
                "job_id": job_id,
                "sha256": actual_sha256,
                "extracted_count": len(extracted_files),
            },
        )
        print(
            f"[DONE] Bundle terverifikasi (SHA-256={actual_sha256[:12]}...), "
            f"{len(extracted_files)} file diekstrak ke {ep_dir}"
        )
        print("⚠️  PENTING: Segera MATIKAN (Stop Session) Kaggle Notebook Anda agar kuota GPU T4 tidak terbuang!")


if __name__ == "__main__":
    main()
