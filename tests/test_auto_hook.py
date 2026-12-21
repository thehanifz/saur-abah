"""Unit tests for automatic B&W cold-open hook selection & media prefixing."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import SimpleNamespace

ROOT_DIR = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT_DIR / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))

spec = importlib.util.spec_from_file_location(
    "render_scenes_mod", SCRIPTS_DIR / "04_render_scenes.py"
)
assert spec and spec.loader
render_scenes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(render_scenes)


def _scene(
    scene_id: str,
    scene_type: str,
    scene_role: str,
    emotions: list[str],
    hook_source_scene_id: str | None = None,
) -> SimpleNamespace:
    return SimpleNamespace(
        scene_id=scene_id,
        type=scene_type,
        scene_role=scene_role,
        hook_source_scene_id=hook_source_scene_id,
        dialogues=[
            SimpleNamespace(line_id=f"{scene_id}_d{i+1}", emotion=emo)
            for i, emo in enumerate(emotions)
        ],
    )


def test_single_scene_returns_empty() -> None:
    manifest = SimpleNamespace(scenes=[_scene("s01", "studio_podcast", "intro", ["warm"])])
    timings = {
        "scenes": {
            "s01": {"lines": [{"line_id": "s01_d1", "start_sec": 0.0, "end_sec": 5.0}]}
        }
    }
    assert render_scenes.select_auto_hook_clips(manifest, timings) == []


def test_explicit_hook_skips_auto_hook() -> None:
    manifest = SimpleNamespace(
        scenes=[
            _scene("s01", "motion_graphic", "hook", ["surprised"], hook_source_scene_id="s03"),
            _scene("s02", "studio_podcast", "intro", ["warm"]),
            _scene("s03", "motion_graphic", "climax", ["punchline"]),
        ]
    )
    timings = {
        "scenes": {
            "s03": {"lines": [{"line_id": "s03_d1", "start_sec": 1.0, "end_sec": 5.0}]}
        }
    }
    assert render_scenes.select_auto_hook_clips(manifest, timings) == []


def test_picks_two_different_scenes_max_10s_and_skips_intro_closing() -> None:
    manifest = SimpleNamespace(
        scenes=[
            _scene("s01", "studio_podcast", "intro", ["surprised"]),
            _scene("s02", "motion_graphic", "story", ["warm", "complaining"]),
            _scene("s03", "motion_graphic", "climax", ["punchline", "neutral"]),
            _scene("s04", "studio_podcast", "closing", ["laughing"]),
        ]
    )
    timings = {
        "scenes": {
            "s01": {"lines": [{"line_id": "s01_d1", "start_sec": 0.0, "end_sec": 5.0}]},
            "s02": {
                "lines": [
                    {"line_id": "s02_d1", "start_sec": 0.0, "end_sec": 4.0},
                    {"line_id": "s02_d2", "start_sec": 4.2, "end_sec": 12.0},
                ]
            },
            "s03": {
                "lines": [
                    {"line_id": "s03_d1", "start_sec": 2.0, "end_sec": 9.0},
                    {"line_id": "s03_d2", "start_sec": 9.2, "end_sec": 13.0},
                ]
            },
            "s04": {"lines": [{"line_id": "s04_d1", "start_sec": 0.0, "end_sec": 4.0}]},
        }
    }
    clips = render_scenes.select_auto_hook_clips(manifest, timings)
    assert len(clips) == 2
    assert clips[0]["source_scene_id"] == "s03"
    assert clips[1]["source_scene_id"] == "s02"
    assert clips[0]["start_sec"] == 2.0
    assert clips[1]["start_sec"] == 4.2
    total = sum(c["duration_sec"] for c in clips)
    assert total <= 10.0
    assert all(c["source_scene_id"] not in ("s01", "s04") for c in clips)


def test_prefix_scene_media_paths_is_idempotent() -> None:
    sample = {
        "audioPublicPath": "scene_media/s03_d1.wav",
        "already": "scene_media/hook_s03/x.png",
        "beats": [{"assetPublicPath": "scene_media/coin.svg"}],
    }
    out = render_scenes._prefix_scene_media_paths(sample, "hook_s03")
    assert out["audioPublicPath"] == "scene_media/hook_s03/s03_d1.wav"
    assert out["already"] == "scene_media/hook_s03/x.png"
    assert out["beats"][0]["assetPublicPath"] == "scene_media/hook_s03/coin.svg"
