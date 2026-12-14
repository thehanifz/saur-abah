"""Unit tests for skill_visual_director.md rules, rigging, camera lock, and audio mastering."""

from __future__ import annotations

import importlib.util
import math
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT_DIR / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))

from fast_compositor import compute_character_rig_state, select_studio_camera  # noqa: E402
from pipeline_common import EpisodeManifest  # noqa: E402


def _load_mod(name: str, file_name: str):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS_DIR / file_name)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


manifest_mod = _load_mod("stage1_manifest", "01_manifest.py")
final_mix_mod = _load_mod("stage5_final_mix", "05_final_mix.py")


def test_slice60_passes_visual_director_rules() -> None:
    raw = manifest_mod.build_slice60_manifest("test_slice60")
    m = EpisodeManifest.model_validate(raw)
    issues = manifest_mod.validate_visual_director_rules(m)
    assert issues == [], f"Seharusnya lolos 5 Hukum Visual, dapat: {issues}"


def test_visual_director_catches_all_five_law_violations() -> None:
    bad_manifest = EpisodeManifest.model_validate(
        {
            "episode_id": "bad_ep",
            "title": "Bad Visual Test",
            "fps": 24,
            "assets_to_generate": [
                {
                    "asset_id": "shared_item",
                    "prompt": "a toy car on dark forest background",
                    "remove_bg": False,
                }
            ],
            "scenes": [
                {
                    "scene_id": "s01",
                    "type": "motion_graphic",
                    "template": "split_contrast",
                    "beats": [
                        {
                            "beat_id": "b01",
                            "start_sec": 0.0,
                            "end_sec": 7.2,  # > 5.5s violates Law 1
                            "asset_id": "shared_item",
                            "bars": [{"label": "Fake", "pct": 80}],  # violates Law 3
                        }
                    ],
                    "dialogues": [{"line_id": "d1", "speaker": "abah", "text": "Tes satu."}],
                },
                {
                    "scene_id": "s02",
                    "type": "motion_graphic",
                    "template": "process_flow",
                    "beats": [
                        {
                            "beat_id": "b01",
                            "start_sec": 2.0,
                            "end_sec": 5.5,
                            "asset_id": "shared_item",  # repeated across scenes violates Law 5
                            "stamp_badge": {"text": "EARLY", "appear_at_sec": 1.0},  # < start_sec violates Law 4
                        }
                    ],
                    "dialogues": [{"line_id": "d2", "speaker": "cucu", "text": "Tes dua."}],
                },
            ],
        }
    )
    issues = manifest_mod.validate_visual_director_rules(bad_manifest)
    joined = "\n".join(issues)
    assert "[Hukum 1]" in joined
    assert "[Hukum 2]" in joined
    assert "[Hukum 3]" in joined
    assert "[Hukum 4]" in joined
    assert "[Hukum 5]" in joined


def test_speaker_locked_camera_and_gap_wide() -> None:
    segs = [
        {"speaker": "cucu", "startSec": 0.5, "endSec": 3.0},
        {"speaker": "abah", "startSec": 4.0, "endSec": 7.0},  # gap = 1.0s > 0.6s
    ]
    assert select_studio_camera(segs, 0.1) == "wide"
    assert select_studio_camera(segs, 1.5) == "closeup_cucu"
    assert select_studio_camera(segs, 3.5) == "wide"
    assert select_studio_camera(segs, 5.0) == "closeup_abah"
    assert select_studio_camera(segs, 1.5, camera="wide", camera_mode="fixed") == "wide"


def test_character_rig_blink_and_neck_motion() -> None:
    # Abah blinks at frame 0..3 (cycle 105), open at frame 4
    assert compute_character_rig_state(0, False, "abah")["blink_closed"] is True
    assert compute_character_rig_state(3, False, "abah")["blink_closed"] is True
    assert compute_character_rig_state(4, False, "abah")["blink_closed"] is False
    assert compute_character_rig_state(105, False, "abah")["blink_closed"] is True

    # Cucu blinks with phase offset 45, cycle 90 -> closed at frame 45..48
    assert compute_character_rig_state(0, False, "cucu")["blink_closed"] is False
    assert compute_character_rig_state(45, False, "cucu")["blink_closed"] is True

    speaking = compute_character_rig_state(10, True, "abah")
    assert math.isclose(speaking["head_angle_deg"], math.sin(10 * 0.42) * 2.0, rel_tol=1e-6)
    assert speaking["breathe_dy"] == 0.0

    idle = compute_character_rig_state(10, False, "abah")
    assert idle["head_angle_deg"] == 0.0
    assert math.isclose(idle["breathe_dy"], math.sin(10 * 0.12) * 2.5, rel_tol=1e-6)


def test_master_audio_filter_complex() -> None:
    fc = final_mix_mod.build_master_filter_complex(total_duration_sec=120.0)
    assert "loudnorm=I=-16" in fc
    assert "volume=-40.0dB" in fc
    assert "volume=-28.0dB" in fc
    assert "sidechaincompress" in fc
    assert "afade=t=in" in fc
    assert "afade=t=out" in fc
    assert "alimiter=limit=0.95" in fc
