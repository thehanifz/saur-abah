#!/usr/bin/env python3
"""Safely validate, convert uploaded audio to 24kHz mono WAV, and update timings/audio manifests."""

from __future__ import annotations

import argparse
import hashlib
import json
import time
import wave
from pathlib import Path
from typing import Any

from pipeline_common import (
    get_display_text,
    get_runtime_profile,
    get_tts_text,
    load_manifest,
    run_guarded,
    update_status,
)

TARGET_SAMPLE_RATE = 24000
TARGET_CHANNELS = 1
TARGET_SAMPLE_WIDTH = 2


def inspect_wav(wav_path: Path) -> dict[str, Any]:
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        channels = wf.getnchannels()
        if frames <= 0 or rate <= 0:
            raise ValueError("File audio hasil konversi kosong (0 frame).")
        duration_sec = round(frames / float(rate), 3)
    sha256 = hashlib.sha256(wav_path.read_bytes()).hexdigest()[:16]
    return {
        "sample_rate": rate,
        "channels": channels,
        "duration_sec": duration_sec,
        "sha256": sha256,
    }


def transcode_to_24k_mono_wav(src_path: Path, dst_wav: Path) -> dict[str, Any]:
    dst_wav.parent.mkdir(parents=True, exist_ok=True)
    tmp_wav = dst_wav.with_suffix(".tmp.wav")
    try:
        run_guarded(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-threads",
                str(get_runtime_profile().ffmpeg_threads),
                "-i",
                str(src_path),
                "-vn",
                "-ar",
                str(TARGET_SAMPLE_RATE),
                "-ac",
                str(TARGET_CHANNELS),
                "-sample_fmt",
                "s16",
                str(tmp_wav),
            ]
        )
        meta = inspect_wav(tmp_wav)
        tmp_wav.replace(dst_wav)
        return meta
    finally:
        tmp_wav.unlink(missing_ok=True)


def rebuild_timings_from_raw_wavs(
    ep_dir: Path,
    manifest: Any,
    updated_key: tuple[str, str] | None = None,
) -> dict[str, Any]:
    """Rebuild timings.json & audio_manifest.json from existing raw WAVs without losing cached lines."""
    audio_raw_dir = ep_dir / "audio" / "raw"
    timings_path = ep_dir / "timings.json"
    audio_manifest_path = ep_dir / "audio" / "audio_manifest.json"
    fps = manifest.fps

    existing_timings: dict[str, Any] = {}
    if timings_path.is_file():
        try:
            existing_timings = json.loads(timings_path.read_text(encoding="utf-8"))
        except Exception:
            existing_timings = {}

    timings_scenes: dict[str, Any] = {}
    audio_manifest_scenes: list[dict[str, Any]] = []
    total_lines = 0
    ready_lines = 0
    engines_seen: set[str] = set()

    for scene in manifest.scenes:
        existing_lines = {
            str(item.get("line_id")): item
            for item in existing_timings.get("scenes", {}).get(scene.scene_id, {}).get("lines", [])
            if isinstance(item, dict) and item.get("line_id")
        }
        scene_mono_wav = audio_raw_dir / f"{scene.scene_id}.wav"
        scene_cursor = 0.0
        scene_lines_out: list[dict[str, Any]] = []

        for dl in scene.dialogues:
            total_lines += 1
            ld = dl.model_dump()
            lid = str(ld["line_id"])
            line_wav = audio_raw_dir / f"{scene.scene_id}_{lid}.wav"
            cached = existing_lines.get(lid)
            is_just_uploaded = updated_key == (scene.scene_id, lid)

            if line_wav.is_file() and line_wav.stat().st_size > 1024:
                ready_lines += 1
                meta = inspect_wav(line_wav)
                dur_sec = float(meta["duration_sec"])
                if is_just_uploaded:
                    engine_used = "manual_upload"
                    words: list[dict[str, Any]] = []
                else:
                    engine_used = str((cached or {}).get("tts_engine") or "manual_upload")
                    words = list((cached or {}).get("words") or [])
                engines_seen.add(engine_used)

                start_sec = round(scene_cursor, 4)
                end_sec = round(scene_cursor + dur_sec, 4)
                pause_ms = int(ld.get("pause_after_ms") or 350)
                scene_cursor = end_sec + (pause_ms / 1000.0)
                scene_lines_out.append(
                    {
                        "line_id": lid,
                        "speaker": ld["speaker"],
                        "text": get_display_text(ld),
                        "tts_text": get_tts_text(ld),
                        "display_text": get_display_text(ld),
                        "emotion": ld.get("emotion", "neutral"),
                        "emotion_style": ld.get("emotion_style"),
                        "camera_focus": ld.get("camera_focus"),
                        "wav_file": str(line_wav.relative_to(ep_dir)),
                        "play_audio": True,
                        "tts_engine": engine_used,
                        "duration_sec": round(dur_sec, 4),
                        "pause_after_ms": pause_ms,
                        "start_sec": start_sec,
                        "end_sec": end_sec,
                        "words": words,
                    }
                )
            elif (
                scene_mono_wav.is_file()
                and scene_mono_wav.stat().st_size > 1024
                and cached
                and str(cached.get("wav_file") or "") == str(scene_mono_wav.relative_to(ep_dir))
            ):
                ready_lines += 1
                engines_seen.add(str(cached.get("tts_engine") or "gemini_tts"))
                scene_lines_out.append(cached)
                scene_cursor = max(scene_cursor, float(cached.get("end_sec") or 0) + 0.35)

        if scene_lines_out:
            scene_duration = round(max(1.0, scene_cursor), 4)
            timings_scenes[scene.scene_id] = {
                "duration_sec": scene_duration,
                "lines": scene_lines_out,
            }
            audio_manifest_scenes.append(
                {
                    "scene_id": scene.scene_id,
                    "type": scene.type,
                    "duration_sec": scene_duration,
                    "duration_frames": int(round(scene_duration * fps)),
                    "sample_rate": TARGET_SAMPLE_RATE,
                    "channels": TARGET_CHANNELS,
                    "lines": [
                        {
                            "line_id": sl["line_id"],
                            "wav_path": sl["wav_file"],
                            "tts_engine": sl["tts_engine"],
                        }
                        for sl in scene_lines_out
                    ],
                }
            )

    total_duration = round(sum(float(v["duration_sec"]) for v in timings_scenes.values()), 4)
    has_edge = "edge_tts_fallback" in engines_seen
    tts_engine_label = (
        "manual_upload"
        if engines_seen == {"manual_upload"}
        else ("edge_tts_fallback" if has_edge else "gemini_tts")
    )

    timings_payload = {
        "episode_id": manifest.episode_id,
        "tts_engine": tts_engine_label,
        "needs_rvc": has_edge,
        "scenes": timings_scenes,
        "total_duration_sec": total_duration,
    }
    timings_path.write_text(
        json.dumps(timings_payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    audio_manifest_payload = {
        "episode_id": manifest.episode_id,
        "model": tts_engine_label,
        "fps": fps,
        "sample_rate": TARGET_SAMPLE_RATE,
        "channels": TARGET_CHANNELS,
        "needs_rvc": has_edge,
        "total_duration_sec": total_duration,
        "total_frames": sum(
            int(round(float(v["duration_sec"]) * fps)) for v in timings_scenes.values()
        ),
        "scenes": audio_manifest_scenes,
    }
    audio_manifest_path.parent.mkdir(parents=True, exist_ok=True)
    audio_manifest_path.write_text(
        json.dumps(audio_manifest_payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    all_complete = total_lines > 0 and ready_lines == total_lines
    update_status(
        ep_dir,
        "02_audio_base",
        {
            "status": "done" if all_complete else "partial",
            "ready_lines": ready_lines,
            "total_lines": total_lines,
            "total_duration_sec": total_duration,
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        },
    )
    return {
        "ready_lines": ready_lines,
        "total_lines": total_lines,
        "all_complete": all_complete,
        "total_duration_sec": total_duration,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate & transcode uploaded audio line to 24kHz mono WAV.")
    parser.add_argument("--episode-id", required=True)
    parser.add_argument("--scene-id", required=True)
    parser.add_argument("--line-id", required=True)
    parser.add_argument("--input", required=True, type=Path)
    args = parser.parse_args()

    ep_dir, manifest = load_manifest(args.episode_id)
    target_scene = next((s for s in manifest.scenes if s.scene_id == args.scene_id), None)
    if target_scene is None:
        raise ValueError(f"Scene '{args.scene_id}' tidak ditemukan di manifest.")
    target_line = next((d for d in target_scene.dialogues if d.line_id == args.line_id), None)
    if target_line is None:
        raise ValueError(f"Line '{args.line_id}' tidak ditemukan pada scene '{args.scene_id}'.")

    dst_wav = ep_dir / "audio" / "raw" / f"{args.scene_id}_{args.line_id}.wav"
    meta = transcode_to_24k_mono_wav(args.input, dst_wav)
    summary = rebuild_timings_from_raw_wavs(ep_dir, manifest, updated_key=(args.scene_id, args.line_id))
    print(
        json.dumps(
            {
                "ok": True,
                "wav_file": str(dst_wav.relative_to(ep_dir)),
                "duration_sec": meta["duration_sec"],
                **summary,
            }
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
