#!/usr/bin/env python3
"""Stage 5 — FFmpeg Concat, Audio Mastering (-16 LUFS + BGM Ducking) & Final Encode."""

from __future__ import annotations

import argparse
import os
import time
from pathlib import Path

from pipeline_common import (
    ASSETS_SHARED_DIR,
    get_runtime_profile,
    has_vaapi_device,
    has_working_qsv_encoder,
    load_manifest,
    probe_duration_sec,
    run_guarded,
    update_status,
)


def build_master_filter_complex(
    total_duration_sec: float,
    room_tone_db: float = -40.0,
    bgm_db: float = -28.0,
) -> str:
    """Build FFmpeg mastering graph: -16 LUFS dialog + room tone + ducked BGM + limiter."""
    fade_out = ""
    if total_duration_sec > 3.0:
        fade_start = max(0.5, total_duration_sec - 1.5)
        fade_out = f",afade=t=out:st={fade_start:.2f}:d=1.5"

    return (
        "[0:a]aformat=sample_rates=48000:channel_layouts=stereo,"
        "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,asplit=2[dlg_mix][dlg_sc];"
        f"[1:a]aformat=sample_rates=48000:channel_layouts=stereo,volume={room_tone_db:.1f}dB[rt];"
        f"[2:a]aformat=sample_rates=48000:channel_layouts=stereo,volume={bgm_db:.1f}dB,"
        f"afade=t=in:ss=0:d=2.2:curve=qsin{fade_out}[bgm_raw];"
        "[bgm_raw][dlg_sc]sidechaincompress=threshold=0.012:ratio=8:attack=12:release=550[bgm_ducked];"
        "[dlg_mix][rt][bgm_ducked]amix=inputs=3:duration=first:dropout_transition=0:normalize=0,"
        "alimiter=limit=0.95[aout]"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 5: Concat & Audio Mastering")
    parser.add_argument("--episode-id", required=True)
    parser.add_argument("--room-tone-db", type=float, default=-40.0)
    parser.add_argument("--bgm-db", type=float, default=-28.0)
    args = parser.parse_args()

    ep_dir, manifest = load_manifest(args.episode_id)
    scenes_dir = ep_dir / "scenes"

    scene_files: list[Path] = []
    for idx, scene in enumerate(manifest.scenes, start=1):
        mp4 = scenes_dir / f"scene_{idx:03d}_{scene.scene_id}.mp4"
        if not mp4.is_file():
            raise FileNotFoundError(f"Scene MP4 belum dirender: {mp4}")
        scene_files.append(mp4)

    # Sisipkan cold-open B&W hook di paling depan jika sudah dirender oleh Stage 4.
    hook_mp4 = scenes_dir / "scene_000_hook.mp4"
    if hook_mp4.is_file():
        scene_files.insert(0, hook_mp4)

    concat_txt = scenes_dir / "concat.txt"
    concat_lines = [f"file '{p.resolve().as_posix()}'" for p in scene_files]
    concat_txt.write_text("\n".join(concat_lines) + "\n", encoding="utf-8")

    room_tone = ASSETS_SHARED_DIR / "audio" / "room_tone.wav"
    bgm = ASSETS_SHARED_DIR / "audio" / "bgm_warm_lofi.wav"
    if not room_tone.is_file() or not bgm.is_file():
        raise FileNotFoundError(
            "Shared audio (room_tone.wav / bgm_warm_lofi.wav) belum ada; jalankan init_shared_assets.py"
        )

    out_mp4 = ep_dir / "final_episode.mp4"
    total_scene_dur = sum(probe_duration_sec(p) for p in scene_files)
    filter_complex = build_master_filter_complex(
        total_duration_sec=total_scene_dur,
        room_tone_db=args.room_tone_db,
        bgm_db=args.bgm_db,
    )

    profile = get_runtime_profile()
    win_hw_pref = os.environ.get("WINDOWS_HW_ENCODER", "auto").strip().lower()
    use_vaapi = has_vaapi_device()
    use_qsv = (
        (not use_vaapi)
        and os.name == "nt"
        and win_hw_pref in ("auto", "qsv")
        and has_working_qsv_encoder()
    )

    if use_vaapi:
        encoder_label = "h264_vaapi"
        cmd = [
            "ffmpeg",
            "-y",
            "-vaapi_device",
            "/dev/dri/renderD128",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_txt),
            "-stream_loop",
            "-1",
            "-i",
            str(room_tone),
            "-stream_loop",
            "-1",
            "-i",
            str(bgm),
            "-filter_complex",
            filter_complex,
            "-map",
            "0:v",
            "-vf",
            "format=nv12,hwupload",
            "-c:v",
            "h264_vaapi",
            "-qp",
            "20",
            "-map",
            "[aout]",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(out_mp4),
        ]
    elif use_qsv:
        encoder_label = "h264_qsv"
        cmd = [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_txt),
            "-stream_loop",
            "-1",
            "-i",
            str(room_tone),
            "-stream_loop",
            "-1",
            "-i",
            str(bgm),
            "-filter_complex",
            filter_complex,
            "-map",
            "0:v",
            "-c:v",
            "h264_qsv",
            "-global_quality",
            "20",
            "-preset",
            "faster",
            "-pix_fmt",
            "nv12",
            "-map",
            "[aout]",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(out_mp4),
        ]
    else:
        encoder_label = (
            "libx264_fallback"
            if profile.mode == "lxc_constrained"
            else f"libx264_t{profile.ffmpeg_threads}"
        )
        cmd = [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_txt),
            "-stream_loop",
            "-1",
            "-i",
            str(room_tone),
            "-stream_loop",
            "-1",
            "-i",
            str(bgm),
            "-filter_complex",
            filter_complex,
            "-map",
            "0:v",
            "-c:v",
            "libx264",
            "-threads",
            str(profile.ffmpeg_threads),
            "-preset",
            "veryfast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-map",
            "[aout]",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-b:a",
            "192k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(out_mp4),
        ]

    t0 = time.monotonic()
    print(f"[MIX] Encoding final episode via {encoder_label} (profile={profile.mode})...")
    run_guarded(cmd, min_mem_mb=profile.min_mem_mb)
    elapsed = round(time.monotonic() - t0, 2)
    final_dur = round(probe_duration_sec(out_mp4), 2)

    update_status(
        ep_dir,
        "05_final_mix",
        {
            "status": "done",
            "encoder": encoder_label,
            "output": str(out_mp4.relative_to(ep_dir)),
            "duration_sec": final_dur,
            "encode_elapsed_sec": elapsed,
        },
    )
    print(f"[DONE] {out_mp4} ({final_dur}s, encoder={encoder_label}, waktu={elapsed}s)")


if __name__ == "__main__":
    main()
