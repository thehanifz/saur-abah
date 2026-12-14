#!/usr/bin/env python3
"""Stage 4 — Rhubarb Lip-Sync analysis & per-scene rendering (Fast Compositor / Remotion)."""

from __future__ import annotations

import argparse
import json
import shutil
import time
from pathlib import Path

from fast_compositor import (
    _build_scene_audio_wav,
    render_motion_scene,
    render_studio_scene,
)
from pipeline_common import (
    ASSETS_SHARED_DIR,
    REMOTION_DIR,
    check_available_memory_mb,
    clean_subtitle_text,
    cleanup_render_tmp,
    find_browser_executable,
    get_runtime_profile,
    load_manifest,
    resolve_remotion_cmd,
    resolve_rhubarb_bin,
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


def resolve_sfx(sfx_id: str) -> Path | None:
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
                resolve_rhubarb_bin(),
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
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    ep_dir, manifest = load_manifest(args.episode_id)
    timings_path = ep_dir / "timings.json"
    if not timings_path.is_file():
        raise FileNotFoundError("timings.json belum ada; jalankan 02_audio_base.py dulu.")

    timings = json.loads(timings_path.read_text(encoding="utf-8"))

    # Optional word_timings.json produced by faster-whisper on Kaggle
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
    remotion_base_cmd = resolve_remotion_cmd(REMOTION_DIR) if args.engine == "remotion" else []
    browser_exe = find_browser_executable() if args.engine == "remotion" else None
    print(
        f"[PROFILE] mode={profile.mode} | os={profile.os_name} | cpu={profile.cpu_count} | "
        f"engine={args.engine} | remotion_concurrency={profile.remotion_concurrency} | "
        f"ffmpeg_threads={profile.ffmpeg_threads} | safe_run={profile.use_safe_run}"
    )

    rendered_scenes: list[dict] = []

    for idx, scene in enumerate(manifest.scenes, start=1):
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

        if args.engine == "fast":
            scene_audio_wav = scenes_out_dir / f"scene_{idx:03d}_{scene.scene_id}_audio.wav"
            try:
                segments_props = []
                for line_info in scene_timing["lines"]:
                    line_id = line_info["line_id"]
                    play_audio = bool(line_info.get("play_audio", True))
                    wav_src = resolve_dialogue_wav(ep_dir, line_info["wav_file"], line_id)
                    # Run Rhubarb on all lines (fast) for lip-sync + pause-aware subtitle fallback
                    visemes = extract_visemes(ep_dir, line_id, wav_src, args.force)
                    words = whisper_timings.get(line_id) or line_info.get("words", [])
                    segments_props.append(
                        {
                            "line_id": line_id,
                            "speaker": line_info["speaker"],
                            "text": clean_subtitle_text(line_info["text"]),
                            "emotion": line_info.get("emotion", "neutral"),
                            "startSec": line_info["start_sec"],
                            "endSec": line_info["end_sec"],
                            "wavAbsPath": str(wav_src),
                            "playAudio": play_audio,
                            "visemes": visemes,
                            "words": words,
                        }
                    )

                visual_props = dict(scene.visual_props)
                if visual_props.get("asset_id"):
                    apath = resolve_visual_asset(ep_dir, visual_props["asset_id"])
                    if apath:
                        visual_props["assetAbsPath"] = str(apath)

                sfx_path = resolve_sfx(scene.sfx_in) if scene.sfx_in else None

                props_payload = {
                    "episode_id": manifest.episode_id,
                    "episode_title": manifest.title,
                    "scene_id": scene.scene_id,
                    "type": scene.type,
                    "camera": scene.camera,
                    "template": scene.template,
                    "durationSec": duration_sec,
                    "visual_props": visual_props,
                    "segments": segments_props,
                }
                props_path = scenes_out_dir / f"scene_{idx:03d}_{scene.scene_id}_props.json"
                props_path.write_text(
                    json.dumps(props_payload, indent=2, ensure_ascii=False),
                    encoding="utf-8",
                )

                _build_scene_audio_wav(
                    segments_props, ep_dir, sfx_path, duration_sec, scene_audio_wav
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
            # Optional Remotion legacy path
            shutil.rmtree(scene_media_dir, ignore_errors=True)
            scene_media_dir.mkdir(parents=True, exist_ok=True)
            try:
                segments_props = []
                for line_info in scene_timing["lines"]:
                    line_id = line_info["line_id"]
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

                    segments_props.append(
                        {
                            "line_id": line_id,
                            "speaker": line_info["speaker"],
                            "text": clean_subtitle_text(line_info["text"]),
                            "emotion": line_info.get("emotion", "neutral"),
                            "startSec": line_info["start_sec"],
                            "endSec": line_info["end_sec"],
                            "audioPublicPath": audio_public_path,
                            "playAudio": play_audio,
                            "visemes": visemes,
                            "words": whisper_timings.get(line_id) or line_info.get("words", []),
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
                    "scene_id": scene.scene_id,
                    "type": scene.type,
                    "camera": scene.camera,
                    "template": scene.template,
                    "durationSec": duration_sec,
                    "sfxInPublicPath": sfx_public_path,
                    "visual_props": visual_props,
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
                render_cmd = [
                    *remotion_base_cmd,
                    "render",
                    "src/index.ts",
                    "EpisodeScene",
                    str(out_mp4),
                    f"--props={props_path}",
                    f"--concurrency={profile.remotion_concurrency}",
                    f"--gl={profile.gl_renderer}",
                ]
                if browser_exe:
                    render_cmd.append(f"--browser-executable={browser_exe}")

                run_guarded(
                    render_cmd,
                    cwd=REMOTION_DIR,
                    min_mem_mb=profile.min_mem_mb,
                    clean_tmp=True,
                )
            finally:
                shutil.rmtree(scene_media_dir, ignore_errors=True)
                cleanup_render_tmp()

        if not out_mp4.is_file() or out_mp4.stat().st_size == 0:
            raise RuntimeError(f"Render selesai tanpa menghasilkan file valid: {out_mp4}")

        elapsed = round(time.monotonic() - t0, 2)
        mem_after = check_available_memory_mb(min(1024, profile.min_mem_mb))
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
