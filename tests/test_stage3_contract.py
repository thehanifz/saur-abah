"""Offline contract & guardrail tests for Stage 3 (Kaggle worker + client)."""

from __future__ import annotations

import hashlib
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT_DIR / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))

# Load 03_kaggle_burst module dynamically (filename starts with digit)
spec = importlib.util.spec_from_file_location(
    "kaggle_burst", SCRIPTS_DIR / "03_kaggle_burst.py"
)
assert spec and spec.loader
kaggle_burst = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kaggle_burst)


def test_kaggle_worker_guardrails_static() -> None:
    server_src = (ROOT_DIR / "kaggle-worker" / "server.py").read_text(encoding="utf-8")
    # Verify syntax
    compile(server_src, "kaggle-worker/server.py", "exec")

    # Strip docstrings/comments lines starting with # or inside top docstring
    code_lines = [
        line
        for line in server_src.splitlines()
        if not line.lstrip().startswith("#")
        and "NEVER use" not in line
    ]
    code_only = "\n".join(code_lines)

    assert "bfloat16" not in code_only, "DILARANG memakai torch.bfloat16 di T4!"
    assert "flash_attn" not in code_only and "flash-attn" not in code_only, "DILARANG flash-attn di T4!"
    assert "torch.float16" in code_only
    assert "cuda:0" in code_only
    assert "cuda:1" in code_only
    assert "torch.cuda.empty_cache()" in code_only
    print("[PASS] Static guardrails T4 SM 7.5 pada kaggle-worker/server.py")


def test_zip_slip_protection() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        bad_zip = tmp_path / "bad.zip"
        target = tmp_path / "ep"
        target.mkdir()
        with zipfile.ZipFile(bad_zip, "w") as zf:
            zf.writestr("../escape.txt", "pwn")
        try:
            kaggle_burst.safe_extract_bundle(bad_zip, target)
            raise AssertionError("Harusnya menolak Zip Slip!")
        except ValueError:
            pass
    print("[PASS] Zip Slip protection di safe_extract_bundle()")


def test_stage3_http_roundtrip() -> None:
    expected_token = "test-secret-token"
    job_id = "job123abc"

    # Build a valid response bundle.zip in memory
    bundle_buf = io.BytesIO()
    with zipfile.ZipFile(bundle_buf, "w") as zf:
        zf.writestr("assets/clock_melting.png", b"\x89PNG\r\n\x1a\nFAKEPNG")
        zf.writestr("audio_rvc/d001.wav", b"RIFF0000WAVEfmt ")
    bundle_bytes = bundle_buf.getvalue()
    bundle_sha = hashlib.sha256(bundle_bytes).hexdigest()

    poll_count = 0

    class MockHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:
            return

        def _check_auth(self) -> bool:
            if self.headers.get("Authorization") != f"Bearer {expected_token}":
                self.send_response(401)
                self.end_headers()
                return False
            return True

        def do_POST(self) -> None:
            if not self._check_auth():
                return
            assert self.path == "/batch/submit"
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(length)
            assert b"clock_melting" in body
            assert b"d001.wav" in body
            payload = json.dumps({"job_id": job_id}).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_GET(self) -> None:
            nonlocal poll_count
            if not self._check_auth():
                return
            if self.path == f"/batch/status/{job_id}":
                poll_count += 1
                state = "running" if poll_count == 1 else "completed"
                payload = json.dumps(
                    {
                        "job_id": job_id,
                        "episode_id": "test_ep",
                        "state": state,
                        "cuda0": {"total": 1, "done": 1 if state == "completed" else 0, "status": state},
                        "cuda1": {"total": 1, "done": 1 if state == "completed" else 0, "status": state},
                        "sha256": bundle_sha if state == "completed" else None,
                        "error": None,
                    }
                ).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
            elif self.path == f"/batch/download/{job_id}":
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("X-Bundle-Sha256", bundle_sha)
                self.send_header("Content-Length", str(len(bundle_bytes)))
                self.end_headers()
                self.wfile.write(bundle_bytes)
            else:
                self.send_response(404)
                self.end_headers()

    server = HTTPServer(("127.0.0.1", 0), MockHandler)
    port = server.server_address[1]
    srv_thread = threading.Thread(target=server.serve_forever, daemon=True)
    srv_thread.start()

    ep_id = "test_stage3_tmp"
    ep_dir = ROOT_DIR / "episodes" / ep_id
    try:
        (ep_dir / "audio_base").mkdir(parents=True, exist_ok=True)
        (ep_dir / "audio_base" / "d001.wav").write_bytes(b"RIFF0000WAVEfmt ")
        manifest = {
            "episode_id": ep_id,
            "title": "Test Stage 3",
            "fps": 30,
            "resolution": [1920, 1080],
            "assets_to_generate": [
                {"asset_id": "clock_melting", "prompt": "clock", "remove_bg": True}
            ],
            "scenes": [
                {
                    "scene_id": "s01",
                    "type": "studio_podcast",
                    "camera": "wide",
                    "dialogues": [
                        {
                            "line_id": "d001",
                            "speaker": "abah",
                            "text": "Halo tes.",
                            "emotion": "warm",
                            "pause_after_ms": 300,
                        }
                    ],
                }
            ],
        }
        (ep_dir / "episode_manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        timings = {
            "episode_id": ep_id,
            "tts_engine": "edge_tts_fallback",
            "needs_rvc": True,
            "scenes": {
                "s01": {
                    "duration_sec": 2.0,
                    "lines": [
                        {
                            "line_id": "d001",
                            "speaker": "abah",
                            "text": "Halo tes.",
                            "wav_file": "audio_base/d001.wav",
                        }
                    ],
                }
            },
            "total_duration_sec": 2.0,
        }
        (ep_dir / "timings.json").write_text(json.dumps(timings), encoding="utf-8")

        env = os.environ.copy()
        env["KAGGLE_WORKER_TOKEN"] = expected_token
        proc = subprocess.run(
            [
                str(ROOT_DIR / ".venv" / "bin" / "python"),
                str(SCRIPTS_DIR / "03_kaggle_burst.py"),
                "--episode-id",
                ep_id,
                "--kaggle-url",
                f"http://127.0.0.1:{port}",
                "--poll-interval",
                "0.1",
            ],
            env=env,
            text=True,
            capture_output=True,
            check=True,
        )
        assert "Bundle terverifikasi" in proc.stdout
        assert (ep_dir / "assets" / "clock_melting.png").is_file()
        assert (ep_dir / "audio_rvc" / "d001.wav").is_file()

        # Re-run without --force to verify idempotency skip
        proc2 = subprocess.run(
            [
                str(ROOT_DIR / ".venv" / "bin" / "python"),
                str(SCRIPTS_DIR / "03_kaggle_burst.py"),
                "--episode-id",
                ep_id,
                "--kaggle-url",
                f"http://127.0.0.1:{port}",
            ],
            env=env,
            text=True,
            capture_output=True,
            check=True,
        )
        assert "[SKIP]" in proc2.stdout
        print("[PASS] End-to-end HTTP roundtrip + SHA-256 + idempotency 03_kaggle_burst.py")
    finally:
        server.shutdown()
        server.server_close()
        import shutil
        shutil.rmtree(ep_dir, ignore_errors=True)


if __name__ == "__main__":
    test_kaggle_worker_guardrails_static()
    test_zip_slip_protection()
    test_stage3_http_roundtrip()
    print("ALL_STAGE3_TESTS_PASSED")
