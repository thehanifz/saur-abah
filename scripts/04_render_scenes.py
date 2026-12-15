#!/usr/bin/env python3
"""Stage 4 — Rhubarb Lip-Sync analysis & per-scene rendering (Fast Compositor / Remotion)."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import time
from pathlib import Path
from typing import Any

from fast_compositor import (
    _build_scene_audio_wav,
    align_display_words_to_timings,
    detect_speech_spans,
    render_motion_scene,
    render_studio_scene,
)
from pipeline_common import (
    ASSETS_SHARED_DIR,
    REMOTION_DIR,
    check_available_memory_mb,
    clean_subtitle_text,
    cleanup_render_tmp,
    get_display_text,
    get_runtime_profile,
    load_manifest,
    run_guarded,
    update_status,
)


def resolve_dialogue_wav(ep_dir: Path, wav_rel: str, line_id: str) -> Path:
    rvc_wav = ep_dir / "audio_rvc" / f"{line_id}.wav"
    if rvc_wav.is_file():
        return rvc_wav
    base_wav = ep_dir / wav_rel
    if base_wav.is_file():
        return base_wav
    raise FileNotFoundError(f"Audio dialog tidak ditemukan untuk {line_id}")


def resolve_visual_asset(ep_dir: Path, asset_id: str | None) -> Path | None:
    if not asset_id:
        return None
    candidates = [
        ep_dir / "assets" / f"{asset_id}.png",
        ep_dir / "assets" / f"{asset_id}.svg",
        ASSETS_SHARED_DIR / "placeholders" / f"{asset_id}.png",
        ASSETS_SHARED_DIR / "placeholders" / f"{asset_id}.svg",
    ]
    for path in candidates:
        if path.is_file():
            return path
    return None


def resolve_sfx(sfx_id: str | None) -> Path | None:
    if not sfx_id:
        return None
    for ext in ("wav", "mp3"):
        path = ASSETS_SHARED_DIR / "audio" / f"{sfx_id}.{ext}"
        if path.is_file():
            return path
    return None


def extract_visemes(ep_dir: Path, line_id: str, wav_path: Path, force: bool) -> list[dict]:
    viseme_dir = ep_dir / "visemes"
    viseme_dir.mkdir(parents=True, exist_ok=True)
    viseme_path = viseme_dir / f"{line_id}.json"

    if not viseme_path.is_file() or force:
        run_guarded(
            [
                "rhubarb",
                "-f",
                "json",
                "-r",
                "phonetic",
                "-o",
                str(viseme_path),
                str(wav_path),
            ]
        )

    data = json.loads(viseme_path.read_text(encoding="utf-8"))
    return data.get("mouthCues", [])


def find_keyword_speech_time(
    keyword: str | None,
    segments: list[dict[str, Any]],
    line_id: str | None = None,
) -> float | None:
    """Locate spoken scene timestamp (sec) for a keyword using aligned words or text ratio."""
    if not keyword or not keyword.strip():
        return None
    kw_tokens = [
        re.sub(r"[^a-z0-9]", "", tok.lower())
        for tok in clean_subtitle_text(keyword).split()
        if re.sub(r"[^a-z0-9]", "", tok.lower())
    ]
    if not kw_tokens:
        return None

    ordered_segs = [
        s for s in segments if not line_id or s.get("line_id") == line_id
    ]
    if line_id and not ordered_segs:
        ordered_segs = list(segments)

    for seg in ordered_segs:
        seg_start = float(seg.get("startSec", 0.0))
        seg_end = float(seg.get("endSec", seg_start))
        words = seg.get("words") or []
        if words:
            norm_words = [
                (
                    re.sub(r"[^a-z0-9]", "", str(w.get("word", "")).lower()),
                    seg_start + float(w.get("startSec", 0.0)),
                )
                for w in words
            ]
            for i in range(len(norm_words)):
                if all(
                    i + k < len(norm_words) and kw_tokens[k] in norm_words[i + k][0]
                    for k in range(len(kw_tokens))
                ):
                    return round(norm_words[i][1], 3)

        disp = clean_subtitle_text(seg.get("displayText") or seg.get("text") or "")
        if disp:
            pos = disp.lower().find(keyword.strip().lower())
            if pos >= 0:
                frac = pos / max(1, len(disp))
                return round(seg_start + frac * max(0.2, seg_end - seg_start), 3)
    return None


def _sync_beats_with_speech(
    beats: list[dict[str, Any]],
    segments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Ensure visuals with sync_keyword do not appear before the keyword is spoken."""
    synced: list[dict[str, Any]] = [dict(b) for b in beats]
    for idx, beat in enumerate(synced):
        b_start = float(beat.get("start_sec") or 0.0)
        b_end = float(beat.get("end_sec") or (b_start + 4.0))
        if beat.get("sync_keyword"):
            kw_t = find_keyword_speech_time(beat.get("sync_keyword"), segments, beat.get("line_id"))
            if kw_t is not None and kw_t > b_start and kw_t < b_end - 0.8:
                beat["start_sec"] = round(kw_t, 3)
                if idx > 0 and float(synced[idx - 1].get("end_sec") or 0.0) < beat["start_sec"]:
                    synced[idx - 1]["end_sec"] = beat["start_sec"]
                b_start = beat["start_sec"]

        new_els = []
        for el in beat.get("elements") or []:
            elc = dict(el)
            if elc.get("sync_keyword") and elc.get("appear_at_sec") is None:
                el_kw_t = find_keyword_speech_time(
                    elc.get("sync_keyword"), segments, beat.get("line_id")
                )
                if el_kw_t is not None and el_kw_t < b_end - 0.35:
                    elc["appear_at_sec"] = round(max(b_start, el_kw_t), 3)
            new_els.append(elc)
        beat["elements"] = new_els
    return synced


def _resolve_beats_assets(
    beats_raw: list[dict[str, Any]],
    ep_dir: Path,
    *,
    stage_dir: Path | None = None,
) -> list[dict[str, Any]]:
    resolved_beats: list[dict[str, Any]] = []

    def _map_asset(aid: str | None) -> tuple[str | None, str | None]:
        if not aid:
            return None, None
        src = resolve_visual_asset(ep_dir, aid)
        if not src:
            return None, None
        if stage_dir is not None:
            dst = stage_dir / src.name
            if not dst.exists():
                shutil.copy2(src, dst)
            return str(src), f"scene_media/{dst.name}"
        return str(src), None

    for b in beats_raw:
        bc = dict(b)
        abs_p, pub_p = _map_asset(bc.get("asset_id"))
        if abs_p:
            bc["assetAbsPath"] = abs_p
        if pub_p:
            bc["assetPublicPath"] = pub_p

        if bc.get("sfx"):
            sfx_src = resolve_sfx(bc["sfx"])
            if sfx_src:
                bc["sfxAbsPath"] = str(sfx_src)
                if stage_dir is not None:
                    sdst = stage_dir / sfx_src.name
                    if not sdst.exists():
                        shutil.copy2(sfx_src, sdst)
                    bc["sfxPublicPath"] = f"scene_media/{sdst.name}"

        new_els = []
        for el in bc.get("elements") or []:
            elc = dict(el)
            e_abs, e_pub = _map_asset(elc.get("asset_id"))
            if e_abs:
                elc["assetAbsPath"] = e_abs
            if e_pub:
                elc["assetPublicPath"] = e_pub
            new_els.append(elc)
        bc["elements"] = new_els

        for side in ("contrast_left", "contrast_right"):
            if isinstance(bc.get(side), dict):
                col = dict(bc[side])
                c_abs, c_pub = _map_asset(col.get("asset_id"))
                if c_abs:
                    col["assetAbsPath"] = c_abs
                if c_pub:
                    col["assetPublicPath"] = c_pub
                bc[side] = col

        resolved_beats.append(bc)
    return resolved_beats


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Stage 4: Lip-Sync & per-scene render (fast compositor / remotion)"
    )
    parser.add_argument("--episode-id", required=True)
    parser.add_argument(
        "--engine",
        choices=["fast", "remotion"],
        default="fast",
        help="Engine render (default: fast = Asset-Driven Pillow -> VA-API)",
    )
    parser.add_argument("--scene", help="Render ulang 1 scene spesifik (mis. s03)")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    ep_dir, manifest = load_manifest(args.episode_id)
    if args.scene and args.scene not in {s.scene_id for s in manifest.scenes}:
        raise ValueError(f"Scene '{args.scene}' tidak ditemukan di {args.episode_id}")
    timings_path = ep_dir / "timings.json"
    if not timings_path.is_file():
        raise FileNotFoundError("timings.json belum ada; jalankan 02_audio_base.py dulu.")

    timings = json.loads(timings_path.read_text(encoding="utf-8"))

    whisper_path = ep_dir / "word_timings.json"
    whisper_timings: dict = (
        json.loads(whisper_path.read_text(encoding="utf-8"))
        if whisper_path.is_file()
        else {}
    )

    scenes_out_dir = ep_dir / "scenes"
    scenes_out_dir.mkdir(parents=True, exist_ok=True)
    scene_media_dir = REMOTION_DIR / "public" / "scene_media"

    profile = get_runtime_profile()
    rendered_scenes: list[dict] = []

    for idx, scene in enumerate(manifest.scenes, start=1):
        if args.scene and scene.scene_id != args.scene:
            continue
        out_mp4 = scenes_out_dir / f"scene_{idx:03d}_{scene.scene_id}.mp4"
        scene_timing = timings["scenes"][scene.scene_id]
        duration_sec = float(scene_timing["duration_sec"])

        if duration_sec > 65.0:
            raise ValueError(
                f"GUARDRAIL ABORT: Durasi scene {scene.scene_id} ({duration_sec:.1f}s) melebihi batas 60s."
            )

        if out_mp4.is_file() and not args.force:
            print(f"[SKIP] {out_mp4.name} sudah ada")
            rendered_scenes.append(
                {"scene_id": scene.scene_id, "file": out_mp4.name, "skipped": True}
            )
            continue

        mem_before = check_available_memory_mb(profile.min_mem_mb)
        t0 = time.monotonic()

        raw_beats = (
            [b.model_dump() for b in scene.beats]
            if scene.beats
            else list(scene.visual_props.get("beats", []))
        )
        manifest_lines_by_id = {dl.line_id: dl for dl in scene.dialogues}

        if args.engine == "fast":
            scene_audio_wav = scenes_out_dir / f"scene_{idx:03d}_{scene.scene_id}_audio.wav"
            try:
                segments_props = []
                for line_info in scene_timing["lines"]:
                    line_id = line_info["line_id"]
                    m_line = manifest_lines_by_id.get(line_id)
                    play_audio = bool(line_info.get("play_audio", True))
                    wav_src = resolve_dialogue_wav(ep_dir, line_info["wav_file"], line_id)
                    visemes = extract_visemes(ep_dir, line_id, wav_src, args.force)
                    disp_raw = (
                        get_display_text(m_line)
                        if m_line is not None
                        else str(line_info.get("display_text") or line_info.get("text") or "")
                    )
                    disp_clean = clean_subtitle_text(disp_raw)
                    raw_words = whisper_timings.get(line_id) or line_info.get("words", [])
                    words = align_display_words_to_timings(disp_clean, raw_words) if raw_words else []
                    speech_spans = (
                        []
                        if words
                        else detect_speech_spans(
                            wav_src, float(line_info["end_sec"]) - float(line_info["start_sec"])
                        )
                    )
                    segments_props.append(
                        {
                            "line_id": line_id,
                            "speaker": line_info["speaker"],
                            "text": disp_clean,
                            "displayText": disp_clean,
                            "rawText": line_info.get("tts_text") or line_info["text"],
                            "emotion": (m_line.emotion if m_line is not None else line_info.get("emotion", "neutral")),
                            "camera_focus": (m_line.camera_focus if m_line is not None else line_info.get("camera_focus")),
                            "startSec": line_info["start_sec"],
                            "endSec": line_info["end_sec"],
                            "wavAbsPath": str(wav_src),
                            "playAudio": play_audio,
                            "visemes": visemes,
                            "speechSpans": speech_spans,
                            "words": words,
                        }
                    )

                visual_props = dict(scene.visual_props)
                if visual_props.get("asset_id"):
                    apath = resolve_visual_asset(ep_dir, visual_props["asset_id"])
                    if apath:
                        visual_props["assetAbsPath"] = str(apath)

                resolved_beats = _sync_beats_with_speech(
                    _resolve_beats_assets(raw_beats, ep_dir),
                    segments_props,
                )
                sfx_path = resolve_sfx(scene.sfx_in) if scene.sfx_in else None

                props_payload = {
                    "episode_id": manifest.episode_id,
                    "episode_title": manifest.title,
                    "resolution": list(manifest.resolution),
                    "scene_id": scene.scene_id,
                    "type": scene.type,
                    "scene_role": scene.scene_role,
                    "camera": scene.camera,
                    "camera_mode": scene.camera_mode,
                    "bg_theme": scene.bg_theme,
                    "template": scene.template,
                    "durationSec": duration_sec,
                    "visual_props": visual_props,
                    "beats": resolved_beats,
                    "segments": segments_props,
                }
                props_path = scenes_out_dir / f"scene_{idx:03d}_{scene.scene_id}_props.json"
                props_path.write_text(
                    json.dumps(props_payload, indent=2, ensure_ascii=False),
                    encoding="utf-8",
                )

                _build_scene_audio_wav(
                    segments_props,
                    resolved_beats,
                    sfx_path,
                    duration_sec,
                    scene_audio_wav,
                )

                print(
                    f"[RENDER:fast] {scene.scene_id} ({scene.type}, {duration_sec:.2f}s @ "
                    f"{manifest.fps}fps, MemAvail={mem_before} MB)..."
                )
                if scene.type == "studio_podcast":
                    render_studio_scene(props_payload, scene_audio_wav, out_mp4, manifest.fps)
                else:
                    render_motion_scene(
                        props_payload,
                        scene_audio_wav,
                        out_mp4,
                        manifest.fps,
                        lambda aid: resolve_visual_asset(ep_dir, aid),
                    )
            finally:
                scene_audio_wav.unlink(missing_ok=True)
        else:
            shutil.rmtree(scene_media_dir, ignore_errors=True)
            scene_media_dir.mkdir(parents=True, exist_ok=True)
            try:
                segments_props = []
                for line_info in scene_timing["lines"]:
                    line_id = line_info["line_id"]
                    m_line = manifest_lines_by_id.get(line_id)
                    play_audio = bool(line_info.get("play_audio", True))
                    wav_src = resolve_dialogue_wav(ep_dir, line_info["wav_file"], line_id)
                    audio_public_path = ""
                    if play_audio:
                        wav_dst = scene_media_dir / f"{line_id}_{wav_src.name}"
                        shutil.copy2(wav_src, wav_dst)
                        audio_public_path = f"scene_media/{wav_dst.name}"

                    visemes = (
                        extract_visemes(ep_dir, line_id, wav_src, args.force)
                        if scene.type == "studio_podcast"
                        else []
                    )

                    disp_raw = (
                        get_display_text(m_line)
                        if m_line is not None
                        else str(line_info.get("display_text") or line_info.get("text") or "")
                    )
                    disp_clean = clean_subtitle_text(disp_raw)
                    raw_words = whisper_timings.get(line_id) or line_info.get("words", [])
                    words = align_display_words_to_timings(disp_clean, raw_words) if raw_words else []

                    segments_props.append(
                        {
                            "line_id": line_id,
                            "speaker": line_info["speaker"],
                            "text": disp_clean,
                            "displayText": disp_clean,
                            "emotion": (m_line.emotion if m_line is not None else line_info.get("emotion", "neutral")),
                            "camera_focus": (m_line.camera_focus if m_line is not None else line_info.get("camera_focus")),
                            "startSec": line_info["start_sec"],
                            "endSec": line_info["end_sec"],
                            "audioPublicPath": audio_public_path,
                            "playAudio": play_audio,
                            "visemes": visemes,
                            "words": words,
                        }
                    )

                visual_props = dict(scene.visual_props)
                asset_id = visual_props.get("asset_id")
                if asset_id:
                    asset_src = resolve_visual_asset(ep_dir, asset_id)
                    if asset_src:
                        asset_dst = scene_media_dir / asset_src.name
                        shutil.copy2(asset_src, asset_dst)
                        visual_props["assetPublicPath"] = f"scene_media/{asset_dst.name}"

                resolved_beats = _sync_beats_with_speech(
                    _resolve_beats_assets(raw_beats, ep_dir, stage_dir=scene_media_dir),
                    segments_props,
                )

                sfx_public_path = None
                if scene.sfx_in:
                    sfx_src = resolve_sfx(scene.sfx_in)
                    if sfx_src:
                        sfx_dst = scene_media_dir / sfx_src.name
                        shutil.copy2(sfx_src, sfx_dst)
                        sfx_public_path = f"scene_media/{sfx_dst.name}"

                props_payload = {
                    "episode_id": manifest.episode_id,
                    "episode_title": manifest.title,
                    "resolution": list(manifest.resolution),
                    "scene_id": scene.scene_id,
                    "type": scene.type,
                    "scene_role": scene.scene_role,
                    "camera": scene.camera,
                    "camera_mode": scene.camera_mode,
                    "bg_theme": scene.bg_theme,
                    "template": scene.template,
                    "durationSec": duration_sec,
                    "sfxInPublicPath": sfx_public_path,
                    "visual_props": visual_props,
                    "beats": resolved_beats,
                    "segments": segments_props,
                }

                props_path = scenes_out_dir / f"scene_{idx:03d}_{scene.scene_id}_props.json"
                props_path.write_text(
                    json.dumps(props_payload, indent=2, ensure_ascii=False),
                    encoding="utf-8",
                )

                print(
                    f"[RENDER:remotion] {scene.scene_id} ({scene.type}, {duration_sec:.2f}s, "
                    f"MemAvail={mem_before} MB)..."
                )
                run_guarded(
                    [
                        "pnpm",
                        "exec",
                        "remotion",
                        "render",
                        "src/index.ts",
                        "EpisodeScene",
                        str(out_mp4),
                        f"--props={props_path}",
                        f"--concurrency={profile.remotion_concurrency}",
                        f"--gl={profile.gl_renderer}",
                        "--browser-executable=/usr/bin/chromium",
                    ],
                    cwd=REMOTION_DIR,
                    min_mem_mb=profile.min_mem_mb,
                    clean_tmp=True,
                )
            finally:
                shutil.rmtree(scene_media_dir, ignore_errors=True)
                cleanup_render_tmp()

        elapsed = round(time.monotonic() - t0, 2)
        mem_after = check_available_memory_mb(max(512, profile.min_mem_mb // 2))
        print(
            f"[OK]          {out_mp4.name} selesai dalam {elapsed}s (MemAvail sesudah={mem_after} MB)"
        )
        rendered_scenes.append(
            {
                "scene_id": scene.scene_id,
                "file": out_mp4.name,
                "engine": args.engine,
                "duration_sec": duration_sec,
                "render_elapsed_sec": elapsed,
                "mem_avail_before_mb": mem_before,
                "mem_avail_after_mb": mem_after,
            }
        )

    update_status(
        ep_dir,
        "04_render_scenes",
        {
            "status": "done",
            "engine": args.engine,
            "scenes": rendered_scenes,
        },
    )


if __name__ == "__main__":
    main()
