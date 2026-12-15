"""Offline contract & guardrail tests for Kaggle Dataset/Kernel burst + pause-aware subtitles."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT_DIR / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))

from fast_compositor import build_subtitle_cues  # noqa: E402

spec = importlib.util.spec_from_file_location(
    "kaggle_burst", SCRIPTS_DIR / "03_kaggle_burst.py"
)
assert spec and spec.loader
kaggle_burst = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kaggle_burst)


def test_kaggle_kernel_guardrails_static() -> None:
    src = (ROOT_DIR / "kaggle-worker" / "burst_kernel.py").read_text(encoding="utf-8")
    compile(src, "kaggle-worker/burst_kernel.py", "exec")

    code_lines = [
        line
        for line in src.splitlines()
        if not line.lstrip().startswith("#") and "DILARANG" not in line
    ]
    code_only = "\n".join(code_lines)

    assert "bfloat16" not in code_only, "DILARANG memakai torch.bfloat16 di T4!"
    assert "flash_attn" not in code_only and "flash-attn" not in code_only, "DILARANG flash-attn di T4!"
    assert "torch.float16" in code_only or 'compute_type="float16"' in code_only
    assert "CUDA_VISIBLE_DEVICES" in code_only
    assert "torch.cuda.empty_cache()" in code_only
    print("[PASS] Static guardrails T4 SM 7.5 pada kaggle-worker/burst_kernel.py")


def test_zip_slip_and_bundle_extraction() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        ep_dir = tmp_path / "ep"
        ep_dir.mkdir()

        bad_zip = tmp_path / "bad.zip"
        with zipfile.ZipFile(bad_zip, "w") as zf:
            zf.writestr("../escape.txt", "pwn")
        try:
            kaggle_burst.safe_extract_bundle(bad_zip, ep_dir)
            raise AssertionError("Harusnya menolak Zip Slip!")
        except ValueError:
            pass

        good_zip = tmp_path / "good.zip"
        with zipfile.ZipFile(good_zip, "w") as zf:
            zf.writestr("assets/mobil_jeruk.png", b"\x89PNG\r\n\x1a\nOK")
            zf.writestr("word_timings.json", json.dumps({"d001": []}))
        extracted = kaggle_burst.safe_extract_bundle(good_zip, ep_dir)
        assert "assets/mobil_jeruk.png" in extracted
        assert "word_timings.json" in extracted
        assert (ep_dir / "word_timings.json").is_file()
    print("[PASS] Zip Slip protection & safe bundle extraction")


def test_dataset_staging_and_sha256() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        ep_dir = Path(tmp) / "ep_demo"
        (ep_dir / "audio" / "raw").mkdir(parents=True)
        wav = ep_dir / "audio" / "raw" / "s01_d001.wav"
        wav.write_bytes(b"RIFF0000WAVEfmt ")

        from pipeline_common import AssetSpec

        assets = [AssetSpec(asset_id="clock_melting", prompt="clock illustration")]
        timings = {
            "scenes": {
                "s01": {
                    "lines": [
                        {
                            "line_id": "d001",
                            "speaker": "abah",
                            "wav_file": "audio/raw/s01_d001.wav",
                            "play_audio": True,
                        }
                    ]
                }
            }
        }
        stage_dir = kaggle_burst.stage_dataset_dir(
            ep_dir,
            assets,
            timings,
            "thehanifz/saur-abah-burst-input",
            include_whisper=True,
            include_rvc=False,
        )
        assert (stage_dir / "dataset-metadata.json").is_file()
        assert (stage_dir / "s01_d001.wav").is_file()
        batch_meta = json.loads((stage_dir / "batch_meta.json").read_text(encoding="utf-8"))
        assert len(batch_meta["assets"]) == 1
        assert len(batch_meta["whisper_tasks"]) == 1
        assert len(batch_meta["rvc_tasks"]) == 0
        assert len(kaggle_burst.compute_sha256(stage_dir / "batch_meta.json")) == 64

        # Shared whole-scene WAV across multiple dialogue lines emits 1 __scene_s01 Whisper task
        scene_wav = ep_dir / "audio" / "s01.wav"
        scene_wav.write_bytes(b"RIFF0000WAVEfmt ")
        shared_timings = {
            "scenes": {
                "s01": {
                    "lines": [
                        {"line_id": "d001", "speaker": "cucu", "wav_file": "audio/s01.wav", "play_audio": True, "tts_text": "Halo Bah"},
                        {"line_id": "d002", "speaker": "abah", "wav_file": "audio/s01.wav", "play_audio": True, "tts_text": "Halo Jang"},
                    ]
                }
            }
        }
        stage_dir_shared = kaggle_burst.stage_dataset_dir(
            ep_dir,
            [],
            shared_timings,
            "thehanifz/saur-abah-burst-input",
            include_whisper=True,
            include_rvc=False,
        )
        bm_shared = json.loads((stage_dir_shared / "batch_meta.json").read_text(encoding="utf-8"))
        assert len(bm_shared["whisper_tasks"]) == 1
        assert bm_shared["whisper_tasks"][0]["line_id"] == "__scene_s01"
        assert "Halo Bah Halo Jang" in bm_shared["whisper_tasks"][0]["text"]
    print("[PASS] Dataset staging (assets + faster-whisper, skip RVC)")


def test_pause_aware_subtitles() -> None:
    # 1. Rhubarb pause-aware splitting
    seg_rhubarb = {
        "speaker": "abah",
        "text": "Eh jangan salah! Dulu kita bikin sendiri dari kulit jeruk Bali.",
        "startSec": 0.0,
        "endSec": 6.0,
        "visemes": [
            {"start": 0.0, "end": 0.2, "value": "X"},
            {"start": 0.2, "end": 1.6, "value": "C"},
            {"start": 1.6, "end": 2.2, "value": "X"},  # pause > 0.18s
            {"start": 2.2, "end": 5.8, "value": "D"},
            {"start": 5.8, "end": 6.0, "value": "X"},
        ],
        "words": [],
    }
    cues = build_subtitle_cues(seg_rhubarb)
    assert len(cues) >= 2
    assert all(len(c["text"].split()) <= 5 for c in cues)

    # 2. faster-whisper word timings splitting
    seg_whisper = {
        "speaker": "cucu",
        "text": "Wah beda jauh banget Ka",
        "startSec": 1.0,
        "endSec": 4.0,
        "visemes": [],
        "words": [
            {"word": "Wah", "startSec": 0.0, "endSec": 0.4},
            {"word": "beda", "startSec": 0.45, "endSec": 0.8},
            {"word": "jauh", "startSec": 1.2, "endSec": 1.6},  # 0.4s gap triggers split!
            {"word": "banget", "startSec": 1.65, "endSec": 2.0},
            {"word": "Ka", "startSec": 2.05, "endSec": 2.3},
        ],
    }
    wcues = build_subtitle_cues(seg_whisper)
    assert len(wcues) == 2
    assert wcues[0]["text"] == "Wah beda"
    assert wcues[1]["text"] == "jauh banget Ka"
    print("[PASS] Pause-aware short subtitle splitting (Rhubarb & faster-whisper)")


def test_kaggle_queue_auto_reset_after_threshold() -> None:
    from unittest import mock

    calls: list[list[str]] = []
    statuses = iter(["QUEUED", "QUEUED", "QUEUED", "RUNNING", "COMPLETE"])

    def fake_run_kaggle(args: list[str], timeout: float = 120.0):
        del timeout
        calls.append(list(args))
        if args[:2] == ["kernels", "status"]:
            st = next(statuses)
            return 0, f"KernelWorkerStatus.{st}", ""
        return 0, "ok", ""

    ticks = iter([0.0, 100.0, 200.0, 1950.0, 2000.0, 2010.0, 2020.0, 2030.0])
    with tempfile.TemporaryDirectory() as tmp:
        with mock.patch.object(kaggle_burst, "run_kaggle", side_effect=fake_run_kaggle), mock.patch.object(
            kaggle_burst.time, "monotonic", side_effect=lambda: next(ticks, 2100.0)
        ), mock.patch.object(kaggle_burst.time, "sleep", return_value=None):
            kaggle_burst._push_kernel_and_wait(
                Path(tmp),
                "thehanifz/ds",
                "thehanifz/saur-abah-burst-worker",
                poll_interval=0.0,
                timeout_sec=7200.0,
                max_queue_sec=1800.0,
            )

    assert any(c[:3] == ["kernels", "delete", "-y"] for c in calls), f"Expected auto-delete: {calls}"
    push_count = sum(1 for c in calls if c[:2] == ["kernels", "push"])
    assert push_count == 2, f"Expected initial push + re-push after >30m QUEUED, got {push_count}"
    print("[PASS] Kaggle QUEUED > 30 menit otomatis stop/delete & restart")


if __name__ == "__main__":
    test_kaggle_kernel_guardrails_static()
    test_zip_slip_and_bundle_extraction()
    test_dataset_staging_and_sha256()
    test_pause_aware_subtitles()
    test_kaggle_queue_auto_reset_after_threshold()
    print("ALL_STAGE3_AND_SUBTITLE_TESTS_PASSED")
