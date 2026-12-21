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


def test_cutout_edge_cleanup_and_shared_objects_skip() -> None:
    from PIL import Image
    import prepare_uploaded_asset as prep

    # White background + gray halo around a solid dark square
    img = Image.new("RGBA", (24, 24), (255, 255, 255, 255))
    for y in range(6, 18):
        for x in range(6, 18):
            img.putpixel((x, y), (40, 40, 40, 255))
    # Simulate pale gray semi-transparent halo at border
    img.putpixel((5, 10), (210, 210, 210, 140))

    cleaned = prep.strip_white_background(img, erode_px=1)
    assert cleaned.getpixel((0, 0))[3] == 0
    assert cleaned.getpixel((5, 10))[3] == 0
    assert cleaned.getpixel((11, 11))[3] == 255

    src = (ROOT_DIR / "kaggle-worker" / "burst_kernel.py").read_text(encoding="utf-8")
    assert "alpha_matting=True" in src
    assert "width=1024, height=1024" in src
    assert "_refine_cutout_rgba" in src

    # Shared object in assets-shared/objects/ satisfies has_reusable_asset
    with tempfile.TemporaryDirectory() as tmp:
        ep_dir = Path(tmp) / "ep_x"
        (ep_dir / "assets").mkdir(parents=True)
        shared_obj = kaggle_burst.ASSETS_SHARED_DIR / "objects" / "_unit_test_dummy.png"
        try:
            shared_obj.parent.mkdir(parents=True, exist_ok=True)
            shared_obj.write_bytes(b"\x89PNG\r\n\x1a\n")
            assert kaggle_burst.has_reusable_asset(ep_dir, "_unit_test_dummy") is True
            assert kaggle_burst.has_reusable_asset(ep_dir, "_missing_dummy") is False
        finally:
            if shared_obj.exists():
                shared_obj.unlink()


def test_whisper_alignment_never_crushes_unanchored_line() -> None:
    from align_scene_whisper import align_scene_lines_from_whisper

    lines = [
        {"line_id": "d001", "speaker": "cucu", "tts_text": "Kalau bayar pakai dompet fisik bah tiap buka dompet langsung terasa menipis"},
        {"line_id": "d002", "speaker": "abah", "tts_text": "Oh pantesan abah mah kalau lembaran merah biru di dompet tinggal satu langsung ngerem"},
        {"line_id": "d003", "speaker": "cucu", "tts_text": "Persis bah karena tidak ada rasa kehilangan fisik otak menganggap cuma mindahin angka"},
    ]
    # Simulate hallucinated middle section where only line 1 and line 3 align cleanly (total 34s)
    wh_words = [
        {"word": "Kalau", "startSec": 0.2, "endSec": 0.6},
        {"word": "bayar", "startSec": 0.6, "endSec": 1.0},
        {"word": "pakai", "startSec": 1.0, "endSec": 1.4},
        {"word": "dompet", "startSec": 1.4, "endSec": 1.8},
        {"word": "fisik", "startSec": 1.8, "endSec": 2.2},
        {"word": "langsung", "startSec": 2.3, "endSec": 2.8},
        {"word": "menipis", "startSec": 9.8, "endSec": 10.4},
        # Spurious hallucinated single match near 22s
        {"word": "bah", "startSec": 22.0, "endSec": 22.3},
        {"word": "Persis", "startSec": 23.0, "endSec": 23.5},
        {"word": "karena", "startSec": 23.6, "endSec": 24.0},
        {"word": "otak", "startSec": 25.0, "endSec": 25.5},
        {"word": "menganggap", "startSec": 26.0, "endSec": 27.0},
        {"word": "angka", "startSec": 32.0, "endSec": 33.2},
    ]
    updated, _ = align_scene_lines_from_whisper(lines, wh_words, 34.0)
    assert len(updated) == 3
    assert updated[1]["duration_sec"] >= 8.0, f"Middle line crushed: {updated[1]}"
    assert round(sum(u["duration_sec"] for u in updated), 3) == 34.0


def test_av_sync_audit_gate() -> None:
    from audit_av_sync import audit_episode_av_sync

    with tempfile.TemporaryDirectory() as tmp:
        ep_dir = Path(tmp) / "ep_sync_test"
        ep_dir.mkdir(parents=True)
        manifest = {
            "episode_id": "ep_sync_test",
            "title": "Test Sync",
            "scenes": [
                {
                    "scene_id": "s01",
                    "type": "motion_graphic",
                    "dialogues": [
                        {
                            "line_id": "d001",
                            "speaker": "cucu",
                            "tts_text": "Sekarang bayar pakai QRIS di POVcast Motion.",
                            "display_text": "Sekarang bayar pakai QRIS di POVcast Motion.",
                        },
                        {
                            "line_id": "d002",
                            "speaker": "abah",
                            "tts_text": "Nah éta pisan, Jang.",
                            "display_text": "Nah eta pisan, Jang.",
                        },
                    ],
                    "beats": [
                        {
                            "beat_id": "b01",
                            "start_sec": 0.0,
                            "end_sec": 5.0,
                            "layout": "vox_collage",
                            "headline": "Bayar Pakai QRIS",
                            "highlight_word": "QRIS",
                            "highlight_at_sec": 1.0,
                            "elements": [],
                        },
                        {
                            "beat_id": "b02",
                            "start_sec": 5.0,
                            "end_sec": 8.0,
                            "layout": "studio_cutback",
                            "cutback_speaker": "abah",
                            "headline": "Nah Eta Pisan",
                            "elements": [],
                        },
                    ],
                }
            ],
        }
        timings = {
            "scenes": {
                "s01": {
                    "duration_sec": 8.0,
                    "lines": [
                        {
                            "line_id": "d001",
                            "speaker": "cucu",
                            "start_sec": 0.0,
                            "end_sec": 5.0,
                            "duration_sec": 5.0,
                            "display_text": "Sekarang bayar pakai QRIS di POVcast Motion.",
                        },
                        {
                            "line_id": "d002",
                            "speaker": "abah",
                            "start_sec": 5.0,
                            "end_sec": 8.0,
                            "duration_sec": 3.0,
                            "display_text": "Nah eta pisan, Jang.",
                        },
                    ],
                }
            }
        }
        wt = {
            "d001": [
                {"word": "Sekarang", "startSec": 0.0, "endSec": 0.5},
                {"word": "bayar", "startSec": 0.6, "endSec": 1.1},
                {"word": "pakai", "startSec": 1.2, "endSec": 1.8},
                {"word": "QRIS", "startSec": 2.4, "endSec": 2.9},
                {"word": "di", "startSec": 3.0, "endSec": 3.2},
                {"word": "POVcast", "startSec": 3.3, "endSec": 4.0},
                {"word": "Motion.", "startSec": 4.1, "endSec": 4.9},
            ],
            "d002": [
                {"word": "Nah", "startSec": 0.2, "endSec": 0.6},
                {"word": "eta", "startSec": 0.7, "endSec": 1.2},
                {"word": "pisan", "startSec": 1.3, "endSec": 1.9},
                {"word": "Jang.", "startSec": 2.0, "endSec": 2.7},
            ],
        }
        (ep_dir / "episode_manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        (ep_dir / "timings.json").write_text(json.dumps(timings), encoding="utf-8")
        (ep_dir / "word_timings.json").write_text(json.dumps(wt), encoding="utf-8")

        bad_rep = audit_episode_av_sync(ep_dir)
        codes = {e["code"] for e in bad_rep["errors"]}
        assert "BAD_PHONETIC_QRIS" in codes
        assert "BAD_PHONETIC_POVCAST" in codes
        assert "EARLY_VISUAL_LEAD" in codes
        assert "EARLY_HIGHLIGHT_TRIGGER" in codes

        manifest["scenes"][0]["dialogues"][0]["tts_text"] = (
            "Sekarang jokes bapak-bapak bayar pakai kyuris di pofkes mousyen."
        )
        manifest["scenes"][0]["beats"][0]["sync_keyword"] = "Sekarang"
        manifest["scenes"][0]["beats"][0]["highlight_at_sec"] = 2.4
        manifest["scenes"][0]["sfx_in"] = "sfx_tidak_ada_xyz"
        (ep_dir / "episode_manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        joke_rep = audit_episode_av_sync(ep_dir)
        assert any(e["code"] == "META_JOKE_VALIDATION" for e in joke_rep["errors"])
        assert any(e["code"] == "MISSING_SFX_ASSET" for e in joke_rep["errors"])

        # Also verify Abah addressing & harsh pronoun guards on ep007+
        manifest["scenes"][0]["dialogues"][1]["tts_text"] = (
            "[warm] Siap Ka, ku manéh kerjain dulu ya."
        )
        (ep_dir / "episode_manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        addr_rep = audit_episode_av_sync(ep_dir)
        addr_codes = {e["code"] for e in addr_rep["errors"]}
        assert "BAD_ABAH_ADDRESSING" in addr_codes
        assert "ABAH_HARSH_PRONOUN" in addr_codes

        # Fix phonetics, remove meta joke validation, use real SFX ID, & allow lowercase Sundanese 'ka'
        manifest["scenes"][0]["dialogues"][0]["tts_text"] = (
            "Sekarang bayar pakai kyuris di pofkes mousyen."
        )
        manifest["scenes"][0]["dialogues"][1]["tts_text"] = (
            "[warm] Nah eta pisan, coba jujur ka diri sorangan, Jang."
        )
        manifest["scenes"][0]["sfx_in"] = "paper_flip"
        (ep_dir / "episode_manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

        ok_rep = audit_episode_av_sync(ep_dir)
        assert ok_rep["passed"] is True, f"Expected 0 sync errors, got: {ok_rep}"

        # Speaker alias normalization for 'ujang'/'jang'
        from pipeline_common import DialogueLine
        audio_spec = importlib.util.spec_from_file_location(
            "stage2_audio_base", SCRIPTS_DIR / "02_audio_base.py"
        )
        assert audio_spec and audio_spec.loader
        audio_mod = importlib.util.module_from_spec(audio_spec)
        audio_spec.loader.exec_module(audio_mod)
        assert DialogueLine(line_id="d1", speaker="ujang", text="Halo Bah").speaker == "cucu"
        assert DialogueLine(line_id="d2", speaker="jang", text="Halo Bah").speaker == "cucu"
        assert audio_mod.normalize_speaker("ujang") == "Cucu"
        assert audio_mod.normalize_speaker("Jang") == "Cucu"


if __name__ == "__main__":
    test_kaggle_kernel_guardrails_static()
    test_zip_slip_and_bundle_extraction()
    test_dataset_staging_and_sha256()
    test_pause_aware_subtitles()
    test_kaggle_queue_auto_reset_after_threshold()
    test_cutout_edge_cleanup_and_shared_objects_skip()
    test_whisper_alignment_never_crushes_unanchored_line()
    test_av_sync_audit_gate()
    print("ALL_STAGE3_AND_SUBTITLE_TESTS_PASSED")
