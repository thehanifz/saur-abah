"""Unit tests for skill_visual_director.md rules, rigging, camera lock, and audio mastering."""

from __future__ import annotations

import importlib.util
import inspect
import math
import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT_DIR / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))

from fast_compositor import (  # noqa: E402
    _build_scene_audio_wav,
    _cover_resize,
    _resolve_canvas_size,
    align_display_words_to_timings,
    build_subtitle_cues,
    compute_character_rig_state,
    compute_element_scale,
    compute_studio_camera_boxes,
    select_studio_camera,
)
from pipeline_common import (  # noqa: E402
    EpisodeManifest,
    clean_subtitle_text,
    get_display_text,
    get_tts_text,
)


def _load_mod(name: str, file_name: str):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS_DIR / file_name)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


manifest_mod = _load_mod("stage1_manifest", "01_manifest.py")
render_mod = _load_mod("stage4_render_scenes", "04_render_scenes.py")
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
        {"speaker": "cucu", "emotion": "complaining", "startSec": 0.5, "endSec": 3.0},
        {"speaker": "abah", "emotion": "neutral", "startSec": 3.4, "endSec": 5.0},
        {"speaker": "abah", "emotion": "punchline", "startSec": 5.4, "endSec": 7.0},
    ]
    # Wide by default on gaps and neutral dialogue; closeup on emphasis/punchline
    assert select_studio_camera(segs, 0.1) == "wide"
    assert select_studio_camera(segs, 1.5) == "closeup_cucu"
    assert select_studio_camera(segs, 3.2) == "wide"
    assert select_studio_camera(segs, 4.0) == "wide"
    assert select_studio_camera(segs, 6.0) == "closeup_abah"
    assert select_studio_camera(segs, 1.5, camera="wide", camera_mode="fixed") == "wide"

    layout = {
        "cameras": {
            "wide": {"cx": 960, "cy": 540, "zoom": 1.0},
            "closeup_abah": {"cx": 420, "cy": 495, "zoom": 1.15},
            "closeup_cucu": {"cx": 1500, "cy": 495, "zoom": 1.15},
        }
    }
    boxes = compute_studio_camera_boxes(segs, int(7.5 * 24), 24, layout, transition_frames=9)
    assert boxes[0][2] == 1920.0
    assert boxes[int(1.0 * 24)][2] < 1920.0
    assert math.isclose(boxes[int(2.0 * 24)][2], 1920.0 / 1.15, rel_tol=1e-3)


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
    assert "sidechaincompress=threshold=0.012:ratio=8:attack=12" in fc
    assert "afade=t=in:ss=0:d=2.2" in fc
    assert "afade=t=out" in fc
    assert "alimiter=limit=0.95" in fc


def test_vocal_tag_offset_in_speech_spans_subtitle() -> None:
    seg = {
        "speaker": "abah",
        "text": "Wah, beda jauh banget!",
        "rawText": "<laugh> Wah, beda jauh banget!",
        "startSec": 10.0,
        "endSec": 16.0,
        "speechSpans": [(0.0, 2.2), (2.5, 6.0)],
        "visemes": [],
        "words": [],
    }
    cues = build_subtitle_cues(seg)
    assert cues
    # Leading <laugh> consumes initial time so spoken subtitle starts after t > 10.8s, not 10.0s
    assert cues[0]["start"] > 10.8


def test_polish_text_scale_sync_and_no_speaker_prefix() -> None:
    manifest = EpisodeManifest.model_validate(
        {
            "episode_id": "ep_test",
            "title": "Test",
            "scenes": [
                {
                    "scene_id": "s01",
                    "type": "studio_podcast",
                    "dialogues": [
                        {
                            "line_id": "d001",
                            "speaker": "cucu",
                            "tts_text": "Kok enggak ada waifai buat temen-temen?",
                            "display_text": "Kok enggak ada Wi-Fi buat temen-temen?",
                        }
                    ],
                }
            ],
        }
    )
    dl = manifest.scenes[0].dialogues[0]
    assert "waifai" in get_tts_text(dl)
    assert "Wi-Fi" in get_display_text(dl)
    assert clean_subtitle_text("duduk bareng temen -temen di masing -masing meja") == (
        "duduk bareng temen-temen di masing-masing meja"
    )

    aligned = align_display_words_to_timings(
        "Padahal enggak ada Wi-Fi sama temen-temen!",
        [
            {"word": "Padahal", "startSec": 0.1, "endSec": 0.4},
            {"word": "enggak", "startSec": 0.45, "endSec": 0.7},
            {"word": "ada", "startSec": 0.72, "endSec": 0.9},
            {"word": "waifai", "startSec": 0.95, "endSec": 1.3},
            {"word": "sama", "startSec": 1.35, "endSec": 1.6},
            {"word": "temen", "startSec": 1.65, "endSec": 1.9},
            {"word": "-temen!", "startSec": 1.9, "endSec": 2.3},
        ],
    )
    assert [w["word"] for w in aligned] == ["Padahal", "enggak", "ada", "Wi-Fi", "sama", "temen-temen!"]
    cues = build_subtitle_cues(
        {
            "speaker": "cucu",
            "displayText": "Padahal enggak ada Wi-Fi sama temen-temen!",
            "startSec": 0.0,
            "endSec": 2.5,
            "words": aligned,
        }
    )
    joined_cues = " ".join(c["text"] for c in cues)
    assert "temen-temen!" in joined_cues
    assert "temen -temen" not in joined_cues
    assert "Wi-Fi" in joined_cues
    assert "Raka:" not in joined_cues and "Abah:" not in joined_cues

    assert math.isclose(compute_element_scale(1.0, 1), 1.35, rel_tol=1e-6)
    assert math.isclose(compute_element_scale(1.0, 2), 1.0, rel_tol=1e-6)
    assert "volume=-12dB" in inspect.getsource(_build_scene_audio_wav)

    beats = [
        {
            "beat_id": "b01",
            "line_id": "d004",
            "start_sec": 0.0,
            "end_sec": 6.0,
            "elements": [{"asset_id": "teko_kopi_gelas", "sync_keyword": "kopi"}],
        }
    ]
    segs = [
        {
            "line_id": "d004",
            "startSec": 0.0,
            "endSec": 6.0,
            "text": "Modalnya cuma kopi hitam",
            "words": [
                {"word": "Modalnya", "startSec": 1.2, "endSec": 1.8},
                {"word": "cuma", "startSec": 2.0, "endSec": 2.4},
                {"word": "kopi", "startSec": 3.4, "endSec": 3.9},
                {"word": "hitam", "startSec": 4.0, "endSec": 4.5},
            ],
        }
    ]
    synced = render_mod._sync_beats_with_speech(beats, segs)
    assert synced[0]["elements"][0]["appear_at_sec"] == 3.4


def test_longform_hook_exemption_and_9_16_canvas_helpers() -> None:
    # Cold-open hook scene can tease assets used later in mid-story without violating Hukum 5
    manifest = EpisodeManifest.model_validate(
        {
            "episode_id": "ep_hook_test",
            "title": "Uji Hook & Portrait",
            "resolution": [1080, 1920],
            "scenes": [
                {
                    "scene_id": "s01",
                    "scene_role": "hook",
                    "hook_source_scene_id": "s03",
                    "type": "motion_graphic",
                    "beats": [
                        {
                            "beat_id": "b01",
                            "start_sec": 0.0,
                            "end_sec": 4.0,
                            "headline": "Cuplikan Klimaks",
                            "elements": [{"asset_id": "teko_kopi"}],
                        }
                    ],
                    "dialogues": [
                        {
                            "line_id": "d001",
                            "speaker": "abah",
                            "tts_text": "Ini cuplikan awalnya!",
                            "display_text": "Ini cuplikan awalnya!",
                        }
                    ],
                },
                {
                    "scene_id": "s02",
                    "scene_role": "intro",
                    "type": "studio_podcast",
                    "dialogues": [
                        {
                            "line_id": "d002",
                            "speaker": "cucu",
                            "tts_text": "Halo semuanya!",
                            "display_text": "Halo semuanya!",
                        }
                    ],
                },
                {
                    "scene_id": "s03",
                    "scene_role": "climax",
                    "type": "motion_graphic",
                    "beats": [
                        {
                            "beat_id": "b01",
                            "start_sec": 0.0,
                            "end_sec": 4.0,
                            "headline": "Adegan Utama",
                            "elements": [{"asset_id": "teko_kopi"}],
                        }
                    ],
                    "dialogues": [
                        {
                            "line_id": "d003",
                            "speaker": "abah",
                            "tts_text": "Nah ini ceritanya!",
                            "display_text": "Nah ini ceritanya!",
                        }
                    ],
                },
            ],
        }
    )
    violations = manifest_mod.validate_visual_director_rules(manifest)
    assert not any("[Hukum 5]" in v for v in violations), f"Unexpected Hukum 5: {violations}"

    assert _resolve_canvas_size({"resolution": [1080, 1920]}) == (1080, 1920)
    assert _resolve_canvas_size({}) == (1920, 1080)

    from PIL import Image

    wide_bg = Image.new("RGB", (1920, 1080), (20, 20, 20))
    cropped = _cover_resize(wide_bg, 1080, 1920)
    assert cropped.size == (1080, 1920)


def test_prepare_uploaded_audio_rebuilds_partial_and_complete_timings(tmp_path: Path) -> None:
    import wave

    upload_audio_mod = _load_mod("prepare_uploaded_audio", "prepare_uploaded_audio.py")
    ep_dir = tmp_path / "ep_audio_test"
    (ep_dir / "audio" / "raw").mkdir(parents=True, exist_ok=True)
    wav1 = ep_dir / "audio" / "raw" / "s01_d001.wav"
    with wave.open(str(wav1), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(24000)
        wf.writeframes(b"\x00\x00" * 12000)  # 0.5s

    manifest = EpisodeManifest.model_validate(
        {
            "episode_id": "ep_audio_test",
            "title": "Audio Manual Test",
            "scenes": [
                {
                    "scene_id": "s01",
                    "type": "studio_podcast",
                    "dialogues": [
                        {"line_id": "d001", "speaker": "cucu", "tts_text": "Tes satu.", "display_text": "Tes satu."},
                        {"line_id": "d002", "speaker": "abah", "tts_text": "Tes dua.", "display_text": "Tes dua."},
                    ],
                }
            ],
        }
    )

    partial = upload_audio_mod.rebuild_timings_from_raw_wavs(ep_dir, manifest, updated_key=("s01", "d001"))
    assert partial["ready_lines"] == 1
    assert partial["total_lines"] == 2
    assert partial["all_complete"] is False

    wav2 = ep_dir / "audio" / "raw" / "s01_d002.wav"
    with wave.open(str(wav2), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(24000)
        wf.writeframes(b"\x00\x00" * 12000)

    complete = upload_audio_mod.rebuild_timings_from_raw_wavs(ep_dir, manifest, updated_key=("s01", "d002"))
    assert complete["ready_lines"] == 2
    assert complete["all_complete"] is True
    assert (ep_dir / "timings.json").is_file()
    assert (ep_dir / "audio" / "audio_manifest.json").is_file()


def test_align_scene_lines_from_whisper_and_viseme_slice() -> None:
    align_mod = _load_mod("align_scene_whisper", "align_scene_whisper.py")
    lines = [
        {"line_id": "d001", "speaker": "cucu", "tts_text": "Bah, kemarin janjian jam tujuh.", "display_text": "Bah, kemarin janjian jam tujuh."},
        {"line_id": "d002", "speaker": "abah", "tts_text": "Wah, jam tujuh mah malam atuh, Jang.", "display_text": "Wah, jam tujuh mah malam atuh, Jang."},
    ]
    wh_words = [
        {"word": "Bah,", "startSec": 0.2, "endSec": 0.6},
        {"word": "kemarin", "startSec": 0.65, "endSec": 1.1},
        {"word": "janjian", "startSec": 1.15, "endSec": 1.6},
        {"word": "jam", "startSec": 1.65, "endSec": 1.9},
        {"word": "tujuh.", "startSec": 1.95, "endSec": 2.4},
        {"word": "Wah,", "startSec": 3.0, "endSec": 3.4},
        {"word": "jam", "startSec": 3.45, "endSec": 3.8},
        {"word": "tujuh", "startSec": 3.85, "endSec": 4.2},
        {"word": "mah", "startSec": 4.25, "endSec": 4.5},
        {"word": "malam", "startSec": 4.55, "endSec": 4.9},
        {"word": "atuh,", "startSec": 4.95, "endSec": 5.3},
        {"word": "Jang.", "startSec": 5.35, "endSec": 5.8},
    ]
    out_lines, out_words = align_mod.align_scene_lines_from_whisper(lines, wh_words, 6.2)
    assert out_lines[0]["play_audio"] is True
    assert out_lines[1]["play_audio"] is False
    # Midpoint cut between d001 (end=2.4) and d002 (start=3.0) = 2.7
    assert math.isclose(out_lines[0]["end_sec"], 2.7, rel_tol=1e-3)
    assert math.isclose(out_lines[1]["start_sec"], 2.7, rel_tol=1e-3)
    assert math.isclose(out_lines[1]["end_sec"], 6.2, rel_tol=1e-3)
    assert out_words["d002"][0]["word"] == "Wah,"
    assert math.isclose(out_words["d002"][0]["startSec"], 0.3, rel_tol=1e-3)

    cues = [
        {"start": 0.0, "end": 2.5, "value": "A"},
        {"start": 2.5, "end": 3.5, "value": "C"},
        {"start": 3.5, "end": 5.0, "value": "X"},
    ]
    sliced = render_mod.slice_visemes_for_window(cues, 2.7, 6.2)
    assert sliced[0] == {"start": 0.0, "end": 0.8, "value": "C"}
    assert sliced[1] == {"start": 0.8, "end": 2.3, "value": "X"}

    drifted_beats = [
        {"beat_id": "b01", "line_id": "d001", "start_sec": 0.0, "end_sec": 4.8},
        {"beat_id": "b02", "line_id": "d001", "start_sec": 4.8, "end_sec": 9.6},
        {"beat_id": "b03", "line_id": "d002", "start_sec": 9.6, "end_sec": 14.4},
    ]
    segs_long = [
        {"line_id": "d001", "startSec": 0.0, "endSec": 12.0},
        {"line_id": "d002", "startSec": 12.0, "endSec": 22.0},
    ]
    realigned = render_mod._realign_beats_to_segments(drifted_beats, segs_long)
    assert math.isclose(realigned[0]["end_sec"], 6.0, rel_tol=1e-3)
    assert math.isclose(realigned[1]["end_sec"], 12.0, rel_tol=1e-3)
    assert math.isclose(realigned[2]["start_sec"], 12.0, rel_tol=1e-3)
    assert math.isclose(realigned[2]["end_sec"], 22.0, rel_tol=1e-3)


def test_muse_standard_tts_and_bracket_subtitle_cleanup() -> None:
    audio_mod = importlib.import_module("02_audio_base")
    assert audio_mod.DEFAULT_TEMPERATURE == 1.0

    # Satu suara satu style: tidak menumpuk emotion_style pada Style
    abah_style = audio_mod.build_line_style(
        "Abah",
        {"emotion": "nostalgic", "emotion_style": "ignored extra"},
        audio_mod.DEFAULT_VOICE_PROFILES,
    )
    assert abah_style == audio_mod.DEFAULT_VOICE_PROFILES["Abah"]["base_style"]

    # Emosi & reaksi vokal dikonversi ke tag kurung siku Muse
    formatted = audio_mod.format_muse_tts_text(
        {"emotion": "mischievous", "tts_text": "<laugh> Zaman dulu mah <short pause> seru!"}
    )
    assert formatted == "[playful, chuckling] [laughs] Zaman dulu mah [short pause] seru!"

    # Subtitle & word cleanup wajib membuang tag kurung siku maupun <...>
    assert clean_subtitle_text(formatted) == "Zaman dulu mah seru!"

    # Sanitasi label emosi dalam (...) dan prefix complaining/animatif
    noisy = audio_mod.format_muse_tts_text(
        {
            "emotion": "complaining",
            "tts_text": "complaining/animatif: (complaining) Abah mah dulu (tahun 1998) <laugh> susah sinyal!",
        }
    )
    assert noisy == "[complaining, animated] Abah mah dulu (tahun 1998) [laughs] susah sinyal!"

    # Kata "Abah" di awal kalimat biasa tanpa titik dua tidak boleh terpotong
    plain_abah = audio_mod.format_muse_tts_text(
        {"emotion": "warm", "tts_text": "(warm) Abah mah santai saja, Jang."}
    )
    assert plain_abah == "[warm] Abah mah santai saja, Jang."


def test_shared_objects_lookup_priority(tmp_path: Path) -> None:
    ep_dir = tmp_path / "ep_shared"
    (ep_dir / "assets").mkdir(parents=True)
    shared_obj = render_mod.ASSETS_SHARED_DIR / "objects" / "_unit_shared_item.svg"
    try:
        shared_obj.parent.mkdir(parents=True, exist_ok=True)
        shared_obj.write_text("<svg/>", encoding="utf-8")
        # Fallback to shared object when episode folder lacks it
        resolved = render_mod.resolve_visual_asset(ep_dir, "_unit_shared_item")
        assert resolved == shared_obj
        # Episode-specific asset overrides shared library
        ep_override = ep_dir / "assets" / "_unit_shared_item.png"
        ep_override.write_bytes(b"\x89PNG\r\n\x1a\n")
        assert render_mod.resolve_visual_asset(ep_dir, "_unit_shared_item") == ep_override
    finally:
        if shared_obj.exists():
            shared_obj.unlink()


def test_editorial_svg_motion_diversify_and_schema() -> None:
    raw = {
        "episode_id": "test_div",
        "title": "Uji Variasi Motion",
        "fps": 24,
        "resolution": [1920, 1080],
        "assets_to_generate": [],
        "scenes": [
            {
                "scene_id": "s01",
                "type": "motion_graphic",
                "template": "process_flow",
                "bg_theme": "paper_warm",
                "beats": [
                    {
                        "beat_id": "b01",
                        "start_sec": 0.0,
                        "end_sec": 3.5,
                        "transition": "paper_wipe",
                        "headline": "Mobil Kulit Jeruk",
                        "layout": "center_callout",
                        "elements": [{"asset_id": "a1", "pivot": "50% 80%", "secondary_motion": "pendulum"}],
                    },
                    {
                        "beat_id": "b02",
                        "start_sec": 3.5,
                        "end_sec": 7.0,
                        "transition": "paper_wipe",
                        "headline": "Rakit Dengan Bambu",
                        "layout": "center_callout",
                        "elements": [{"asset_id": "a2", "frame_style": "cutout"}],
                    },
                    {
                        "beat_id": "b03",
                        "start_sec": 7.0,
                        "end_sec": 10.5,
                        "transition": "zoom_through",
                        "headline": "Rute Desa Abah",
                        "layout": "map_route",
                        "route_stops": [
                            {"label": "Saung", "x": 20, "y": 60},
                            {"label": "Pasar", "x": 80, "y": 40},
                        ],
                    },
                    {
                        "beat_id": "b04",
                        "start_sec": 10.5,
                        "end_sec": 14.0,
                        "headline": "Komponen Roda",
                        "layout": "blueprint_callout",
                        "callouts": [{"label": "Sandal Jepit", "anchor_x": 880, "anchor_y": 540, "side": "left"}],
                    },
                    {
                        "beat_id": "b05",
                        "start_sec": 14.0,
                        "end_sec": 17.5,
                        "headline": "Alur Mainan",
                        "layout": "diagram_flow",
                        "flow_nodes": [{"title": "Potong"}, {"title": "Rakit"}],
                    },
                    {
                        "beat_id": "b06",
                        "start_sec": 17.5,
                        "end_sec": 21.0,
                        "headline": "Linimasa Permainan",
                        "layout": "timeline_track",
                        "milestones": [{"marker": "1985", "title": "Mainan Kayu"}],
                    },
                ],
                "dialogues": [{"line_id": "d1", "speaker": "abah", "text": "Dulu mainan bikin sendiri."}],
            }
        ],
    }

    diversified = manifest_mod.diversify_visual_beats(raw)
    beats = diversified["scenes"][0]["beats"]
    # b02 tidak boleh pakai transition/layout identik dengan b01
    assert beats[1]["transition"] != beats[0]["transition"]
    assert beats[1]["layout"] == "vox_collage"
    assert beats[1]["frame_style"] == "cutout"
    assert beats[0]["highlight_word"] == "Jeruk"

    m = EpisodeManifest.model_validate(diversified)
    issues = manifest_mod.validate_visual_director_rules(m)
    assert issues == [], f"Seharusnya lolos audit visual, dapat: {issues}"


def _object_3d_issues(beats: list[dict]) -> list[str]:
    timed = [
        {"beat_id": f"b{i}", "start_sec": i * 4.0, "end_sec": i * 4.0 + 4.0, "headline": "Benda Lawas", **beat}
        for i, beat in enumerate(beats)
    ]
    m = EpisodeManifest.model_validate(
        {
            "episode_id": "tes_3d",
            "title": "Tes 3D",
            "scenes": [
                {
                    "scene_id": "s01",
                    "type": "motion_graphic",
                    "beats": timed,
                    "dialogues": [{"line_id": "d1", "speaker": "abah", "text": "Ini koin lima ratus perak."}],
                }
            ],
        }
    )
    return [i for i in manifest_mod.validate_visual_director_rules(m) if i.startswith("[3D]")]


def test_object_3d_limit_and_model_rules() -> None:
    koin = {"layout": "object_3d", "model_3d": "koin"}
    teko = {"layout": "object_3d", "model_3d": "teko"}
    kartu = {"layout": "quote_highlight"}
    assert _object_3d_issues([koin, kartu, teko]) == []
    assert len(_object_3d_issues([koin, kartu, teko, kartu, koin])) == 1
    assert "tanpa model_3d" in _object_3d_issues([{"layout": "object_3d"}])[0]
    # render_mode memilih 3D tanpa menghapus layout 2D, dan model tersimpan boleh ada di mode 2D.
    koin_mode = {**kartu, "render_mode": "3d", "model_3d": "koin"}
    assert _object_3d_issues([koin_mode, kartu, {**teko, "render_mode": "3d"}]) == []
    assert _object_3d_issues([{**koin_mode, "render_mode": "2d"}] * 3) == []
    assert len(_object_3d_issues([koin_mode, kartu, koin_mode, kartu, koin_mode])) == 1
    assert "selalu 2D" in _object_3d_issues([{**koin_mode, "layout": "studio_cutback"}])[0]
    with pytest.raises(ValueError):
        _object_3d_issues([{"layout": "object_3d", "model_3d": "mobil"}])


def test_webgl_renderer_only_for_object_3d_scenes(monkeypatch: pytest.MonkeyPatch) -> None:
    render_mod = _load_mod("stage4_render", "04_render_scenes.py")
    flat = {"beats": [{"layout": "quote_highlight"}]}
    solid = {"beats": [{"layout": "quote_highlight"}, {"layout": "object_3d", "model_3d": "koin"}]}
    hook = {"hookClips": [{"scene": flat}, {"scene": solid}]}
    by_mode = {"beats": [{"layout": "quote_highlight", "render_mode": "3d", "model_3d": "koin"}]}
    back_to_2d = {"beats": [{"layout": "object_3d", "render_mode": "2d", "model_3d": "koin"}]}

    monkeypatch.setattr(render_mod.Path, "exists", lambda self: True)
    assert render_mod._gl_renderer_for(flat, "egl") == "egl"
    assert render_mod._gl_renderer_for({"hookClips": [{"scene": flat}]}, "egl") == "egl"
    assert render_mod._gl_renderer_for(solid, "egl") == "angle-egl"
    assert render_mod._gl_renderer_for(hook, "egl") == "angle-egl"
    assert render_mod._gl_renderer_for(by_mode, "egl") == "angle-egl"
    assert render_mod._gl_renderer_for(back_to_2d, "egl") == "egl"
    monkeypatch.setattr(render_mod.Path, "exists", lambda self: False)
    assert render_mod._gl_renderer_for(solid, "egl") == "swangle"
