#!/usr/bin/env python3
"""Fast Asset-Driven 2D Direct Compositor -> FFmpeg VA-API (no Chromium).

Mendukung:
1. Studio Podcast: Drop-in asset pack di assets-shared/studio/ & characters/{abah,cucu}/
   dengan lip-sync Rhubarb (viseme A-H/X), kedipan mata prosedural, gerak halus,
   dan 3 preset kamera (wide, closeup_abah, closeup_cucu).
2. Multi-Beat 2.5D Cutout Story: Pergantian beat visual tiap 5-8 detik,
   Ken Burns pan/zoom, cutout paper shadow, grafik skala, dan keyword kinetik.
3. Subtitle Singkat Pause-Aware: Memecah kalimat menjadi frasa pendek (3-6 kata)
   memakai word_timings (faster-whisper) bila ada, atau jeda diam 'X' Rhubarb lokal.
"""

from __future__ import annotations

import json
import math
import os
import re
import subprocess
import tempfile
import textwrap
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from pipeline_common import (
    ASSETS_SHARED_DIR,
    SAFE_RUN_SH,
    check_available_memory_mb,
    clean_subtitle_text,
    get_runtime_profile,
    has_vaapi_device,
    has_working_qsv_encoder,
    resolve_font_path,
    run_guarded,
)

WIDTH, HEIGHT = 1920, 1080

_FONT_CACHE: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def get_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    path = resolve_font_path(bold=bold)
    key = (path, size)
    if key not in _FONT_CACHE:
        _FONT_CACHE[key] = ImageFont.truetype(path, size=size)
    return _FONT_CACHE[key]


def _ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - t) ** 3


def _chunk_words_to_phrases(
    words_list: list[str],
    max_words: int = 5,
    max_chars: int = 36,
) -> list[str]:
    phrases: list[str] = []
    buf: list[str] = []
    buf_len = 0

    for w in words_list:
        w_clean = w.strip()
        if not w_clean:
            continue
        would_len = buf_len + (1 if buf else 0) + len(w_clean)
        if buf and (len(buf) >= max_words or would_len > max_chars):
            phrases.append(" ".join(buf))
            buf = [w_clean]
            buf_len = len(w_clean)
        else:
            buf.append(w_clean)
            buf_len = would_len

        if buf and w_clean[-1] in (".", "!", "?", ",", ";", ":"):
            phrases.append(" ".join(buf))
            buf = []
            buf_len = 0

    if buf:
        phrases.append(" ".join(buf))
    return phrases


def build_subtitle_cues(seg: dict[str, Any]) -> list[dict[str, Any]]:
    """Produce short phrase cues synced to faster-whisper words or Rhubarb speech pauses."""
    text = clean_subtitle_text(seg.get("text", ""))
    if not text:
        return []

    seg_start = float(seg["startSec"])
    seg_end = float(seg["endSec"])
    speaker = seg.get("speaker", "abah")
    words_meta = seg.get("words") or []

    # 1. High-accuracy word timestamps (faster-whisper or Edge WordBoundary)
    if words_meta:
        cues: list[dict[str, Any]] = []
        buf_words: list[str] = []
        buf_start = seg_start + float(words_meta[0]["startSec"])
        prev_end = buf_start
        buf_len = 0

        for item in words_meta:
            w = str(item.get("word", "")).strip()
            if not w:
                continue
            w_start = seg_start + float(item["startSec"])
            w_end = seg_start + float(item["endSec"])
            gap = w_start - prev_end
            would_len = buf_len + (1 if buf_words else 0) + len(w)

            if buf_words and (gap >= 0.18 or len(buf_words) >= 5 or would_len > 36):
                cues.append(
                    {
                        "start": buf_start,
                        "end": max(buf_start + 0.15, prev_end + 0.06),
                        "text": " ".join(buf_words),
                        "speaker": speaker,
                    }
                )
                buf_words = [w]
                buf_start = w_start
                buf_len = len(w)
            else:
                if not buf_words:
                    buf_start = w_start
                buf_words.append(w)
                buf_len = would_len

            prev_end = w_end
            if w[-1] in (".", "!", "?", ",", ";", ":"):
                cues.append(
                    {
                        "start": buf_start,
                        "end": max(buf_start + 0.15, w_end + 0.05),
                        "text": " ".join(buf_words),
                        "speaker": speaker,
                    }
                )
                buf_words = []
                buf_len = 0

        if buf_words:
            cues.append(
                {
                    "start": buf_start,
                    "end": max(buf_start + 0.15, prev_end + 0.05),
                    "text": " ".join(buf_words),
                    "speaker": speaker,
                }
            )
        if cues:
            return cues

    # 2. Local pause-aware splitting via Rhubarb non-X speech islands
    phrases = _chunk_words_to_phrases(text.split())
    if not phrases:
        return []

    visemes = seg.get("visemes") or []
    speech_spans: list[tuple[float, float]] = []
    cur_start: float | None = None
    cur_end: float | None = None

    for cue in visemes:
        val = cue.get("value", "X")
        cs = float(cue["start"])
        ce = float(cue["end"])
        if val != "X":
            if cur_start is None:
                cur_start, cur_end = cs, ce
            elif cs - (cur_end or cs) <= 0.18:
                cur_end = ce
            else:
                speech_spans.append((cur_start, cur_end or cur_start))
                cur_start, cur_end = cs, ce
        else:
            if cur_start is not None and (ce - cs) >= 0.18:
                speech_spans.append((cur_start, cur_end or cur_start))
                cur_start, cur_end = None, None

    if cur_start is not None:
        speech_spans.append((cur_start, cur_end or cur_start))

    local_dur = max(0.3, seg_end - seg_start)
    if not speech_spans:
        speech_spans = [(0.0, local_dur)]

    total_speech = sum(max(0.05, e - s) for s, e in speech_spans)
    total_chars = max(1, sum(len(p) for p in phrases))

    # Map cumulative character fractions onto active speech spans
    def speech_frac_to_local_sec(frac: float) -> float:
        target = max(0.0, min(1.0, frac)) * total_speech
        acc = 0.0
        for s, e in speech_spans:
            span = max(0.05, e - s)
            if acc + span >= target:
                return s + (target - acc)
            acc += span
        return speech_spans[-1][1]

    cues_out: list[dict[str, Any]] = []
    char_cursor = 0
    for ph in phrases:
        f0 = char_cursor / total_chars
        char_cursor += len(ph)
        f1 = char_cursor / total_chars
        t0 = seg_start + speech_frac_to_local_sec(f0)
        t1 = seg_start + speech_frac_to_local_sec(f1)
        cues_out.append(
            {
                "start": t0,
                "end": max(t0 + 0.15, t1),
                "text": ph,
                "speaker": speaker,
            }
        )
    return cues_out


def _draw_subtitle_pill(
    canvas: Image.Image,
    cue: dict[str, Any],
    show_speaker_prefix: bool = True,
) -> None:
    text = cue["text"]
    speaker = cue.get("speaker", "abah")
    font = get_font(30, bold=True)
    draw = ImageDraw.Draw(canvas, "RGBA")

    prefix = ("Abah: " if speaker == "abah" else "Raka: ") if show_speaker_prefix else ""
    full_text = prefix + text
    bbox = draw.textbbox((0, 0), full_text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]

    pad_x, pad_y = 26, 14
    pw = tw + pad_x * 2
    ph = th + pad_y * 2
    x0 = (WIDTH - pw) // 2
    y0 = HEIGHT - 54 - ph

    draw.rounded_rectangle(
        [x0, y0, x0 + pw, y0 + ph],
        radius=16,
        fill=(18, 13, 10, 215),
        outline=(240, 195, 130, 75),
        width=2,
    )

    tx = x0 + pad_x
    ty = y0 + pad_y - 2
    if prefix:
        p_bbox = draw.textbbox((0, 0), prefix, font=font)
        p_w = p_bbox[2] - p_bbox[0]
        p_color = (246, 190, 114, 255) if speaker == "abah" else (142, 208, 181, 255)
        draw.text((tx, ty), prefix, font=font, fill=p_color)
        draw.text((tx + p_w, ty), text, font=font, fill=(250, 244, 234, 255))
    else:
        draw.text((tx, ty), text, font=font, fill=(250, 244, 234, 255))


def _load_cutout_asset(asset_path: Path | None, target_box: int = 560) -> Image.Image | None:
    if not asset_path or not asset_path.is_file():
        return None
    if asset_path.suffix.lower() == ".svg":
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
            tmp_png = Path(tmp.name)
        try:
            subprocess.run(
                [
                    "rsvg-convert",
                    "-w",
                    str(target_box),
                    "-h",
                    str(target_box),
                    str(asset_path),
                    "-o",
                    str(tmp_png),
                ],
                check=True,
            )
            img = Image.open(tmp_png).convert("RGBA")
        finally:
            tmp_png.unlink(missing_ok=True)
    else:
        img = Image.open(asset_path).convert("RGBA")
        img.thumbnail((target_box, target_box), Image.Resampling.LANCZOS)
    return img


def _make_paper_cutout(img: Image.Image) -> Image.Image:
    """Add subtle warm paper cutout shadow behind transparent PNG asset."""
    pad = 24
    w, h = img.size
    out = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    alpha = img.getchannel("A")
    shadow = Image.new("RGBA", img.size, (20, 14, 10, 110))
    shadow.putalpha(alpha.point(lambda p: int(p * 0.45)))
    shadow_layer = Image.new("RGBA", out.size, (0, 0, 0, 0))
    shadow_layer.paste(shadow, (pad + 8, pad + 14))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(12))
    out.alpha_composite(shadow_layer)
    out.alpha_composite(img, (pad, pad))
    return out


def _build_scene_audio_wav(
    segments: list[dict[str, Any]],
    ep_dir: Path,
    sfx_path: Path | None,
    duration_sec: float,
    out_wav: Path,
) -> None:
    """Mix dialogue WAVs + optional sfx_in into one exact 48kHz stereo scene WAV."""
    inputs: list[str] = []
    filters: list[str] = []
    mix_labels: list[str] = []

    idx = 0
    for seg in segments:
        if seg.get("playAudio") is False:
            continue
        wav_abs = seg.get("wavAbsPath")
        if not wav_abs or not Path(wav_abs).is_file():
            continue
        delay_ms = max(0, int(round(float(seg["startSec"]) * 1000)))
        inputs.extend(["-i", wav_abs])
        filters.append(
            f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,"
            f"adelay={delay_ms}|{delay_ms}[d{idx}]"
        )
        mix_labels.append(f"[d{idx}]")
        idx += 1

    if sfx_path and sfx_path.is_file():
        inputs.extend(["-i", str(sfx_path)])
        filters.append(
            f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=0.35[sfx]"
        )
        mix_labels.append("[sfx]")
        idx += 1

    if not mix_labels:
        run_guarded(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                f"anullsrc=r=48000:cl=stereo:d={duration_sec:.3f}",
                "-c:a",
                "pcm_s16le",
                str(out_wav),
            ]
        )
        return

    if len(mix_labels) == 1:
        filter_str = ";".join(filters) + f";{mix_labels[0]}apad=whole_dur={duration_sec:.3f}[aout]"
    else:
        filter_str = (
            ";".join(filters)
            + f";{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=longest:dropout_transition=0:normalize=0,"
            + f"apad=whole_dur={duration_sec:.3f}[aout]"
        )

    run_guarded(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-threads",
            str(get_runtime_profile().ffmpeg_threads),
            *inputs,
            "-filter_complex",
            filter_str,
            "-map",
            "[aout]",
            "-t",
            f"{duration_sec:.3f}",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(out_wav),
        ]
    )


def _open_ffmpeg_pipe(
    scene_audio_wav: Path,
    out_mp4: Path,
    fps: int,
    duration_sec: float,
) -> subprocess.Popen[bytes]:
    profile = get_runtime_profile()
    check_available_memory_mb(profile.min_mem_mb)
    env = os.environ.copy()
    env["MIN_MEM_MB"] = str(profile.min_mem_mb)

    prefix = [str(SAFE_RUN_SH)] if profile.use_safe_run else []
    win_hw_pref = os.environ.get("WINDOWS_HW_ENCODER", "auto").strip().lower()
    use_vaapi = has_vaapi_device()
    use_qsv = (
        (not use_vaapi)
        and os.name == "nt"
        and win_hw_pref in ("auto", "qsv")
        and has_working_qsv_encoder()
    )

    if use_vaapi:
        ff_cmd = [
            *prefix,
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-vaapi_device",
            "/dev/dri/renderD128",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{WIDTH}x{HEIGHT}",
            "-r",
            str(fps),
            "-i",
            "-",
            "-i",
            str(scene_audio_wav),
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-vf",
            "format=nv12,hwupload",
            "-c:v",
            "h264_vaapi",
            "-qp",
            "20",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-b:a",
            "192k",
            "-t",
            f"{duration_sec:.3f}",
            "-movflags",
            "+faststart",
            str(out_mp4),
        ]
    elif use_qsv:
        ff_cmd = [
            *prefix,
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{WIDTH}x{HEIGHT}",
            "-r",
            str(fps),
            "-i",
            "-",
            "-i",
            str(scene_audio_wav),
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-c:v",
            "h264_qsv",
            "-global_quality",
            "20",
            "-preset",
            "faster",
            "-pix_fmt",
            "nv12",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-b:a",
            "192k",
            "-t",
            f"{duration_sec:.3f}",
            "-movflags",
            "+faststart",
            str(out_mp4),
        ]
    else:
        ff_cmd = [
            *prefix,
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            f"{WIDTH}x{HEIGHT}",
            "-r",
            str(fps),
            "-i",
            "-",
            "-i",
            str(scene_audio_wav),
            "-map",
            "0:v",
            "-map",
            "1:a",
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
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-b:a",
            "192k",
            "-t",
            f"{duration_sec:.3f}",
            "-movflags",
            "+faststart",
            str(out_mp4),
        ]

    return subprocess.Popen(
        ff_cmd,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=env,
    )


def _crop_to_camera(img: Image.Image, cx: float, cy: float, zoom: float) -> Image.Image:
    if abs(zoom - 1.0) < 1e-3:
        return img
    cw = WIDTH / zoom
    ch = HEIGHT / zoom
    x0 = max(0.0, min(WIDTH - cw, cx - cw / 2.0))
    y0 = max(0.0, min(HEIGHT - ch, cy - ch / 2.0))
    cropped = img.crop((x0, y0, x0 + cw, y0 + ch))
    return cropped.resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR)


def _load_character_assets(char_dir: Path, scale: float) -> dict[str, Image.Image]:
    if not char_dir.is_dir():
        raise FileNotFoundError(f"Asset karakter tidak ditemukan: {char_dir}")
    parts: dict[str, Image.Image] = {}
    for png in char_dir.glob("*.png"):
        im = Image.open(png).convert("RGBA")
        if abs(scale - 1.0) > 1e-3:
            nw = max(1, int(round(im.width * scale)))
            nh = max(1, int(round(im.height * scale)))
            im = im.resize((nw, nh), Image.Resampling.LANCZOS)
        parts[png.stem] = im
    return parts


def _get_viseme_at(visemes: list[dict[str, Any]], local_sec: float) -> str:
    for cue in visemes:
        if float(cue["start"]) <= local_sec <= float(cue["end"]):
            return str(cue.get("value", "X"))
    return "X"


def render_studio_scene(
    scene_props: dict[str, Any],
    scene_audio_wav: Path,
    out_mp4: Path,
    fps: int,
) -> None:
    studio_dir = ASSETS_SHARED_DIR / "studio"
    layout = json.loads((studio_dir / "layout.json").read_text(encoding="utf-8"))

    bg_full = Image.open(studio_dir / "bg.png").convert("RGBA")
    desk_full = Image.open(studio_dir / "desk_fg.png").convert("RGBA")

    cam_name = scene_props.get("camera", "wide")
    cam_cfg = layout["cameras"].get(cam_name, layout["cameras"]["wide"])
    zoom = float(cam_cfg.get("zoom", 1.0))
    cx = float(cam_cfg.get("cx", WIDTH / 2))
    cy = float(cam_cfg.get("cy", HEIGHT / 2))

    # Pre-crop background and desk once for speed
    bg_cam = _crop_to_camera(bg_full, cx, cy, zoom)
    desk_cam = _crop_to_camera(desk_full, cx, cy, zoom)

    # Pre-compute character positions in camera space
    cw = WIDTH / zoom
    ch = HEIGHT / zoom
    cam_x0 = max(0.0, min(WIDTH - cw, cx - cw / 2.0))
    cam_y0 = max(0.0, min(HEIGHT - ch, cy - ch / 2.0))

    char_packs: dict[str, dict[str, Any]] = {}
    for spk in ("abah", "cucu"):
        c_cfg = layout["characters"][spk]
        total_scale = float(c_cfg.get("scale", 1.0)) * zoom
        parts = _load_character_assets(ASSETS_SHARED_DIR / "characters" / spk, total_scale)
        sample = parts["head"]
        px = int(round((float(c_cfg["center_x"]) - cam_x0) * zoom - sample.width / 2))
        py = int(round((float(c_cfg["center_y"]) - cam_y0) * zoom - sample.height / 2))
        char_packs[spk] = {"parts": parts, "x": px, "y": py}

    segments = scene_props.get("segments", [])
    subtitle_cues: list[dict[str, Any]] = []
    for seg in segments:
        subtitle_cues.extend(build_subtitle_cues(seg))

    duration_sec = float(scene_props["durationSec"])
    total_frames = max(1, int(math.ceil(duration_sec * fps)))

    # Pre-render episode badge onto bg_cam
    ep_title = scene_props.get("episode_title", "")
    if ep_title:
        bdraw = ImageDraw.Draw(bg_cam, "RGBA")
        bfont = get_font(20, bold=True)
        bb = bdraw.textbbox((0, 0), ep_title, font=bfont)
        bw = (bb[2] - bb[0]) + 36
        bh = (bb[3] - bb[1]) + 20
        bdraw.rounded_rectangle(
            [42, 32, 42 + bw, 32 + bh],
            radius=12,
            fill=(24, 16, 12, 185),
            outline=(246, 213, 159, 85),
            width=1,
        )
        bdraw.text((60, 41), ep_title, font=bfont, fill=(246, 213, 159, 255))

    proc = _open_ffmpeg_pipe(scene_audio_wav, out_mp4, fps, duration_sec)
    assert proc.stdin is not None

    try:
        for frame_idx in range(total_frames):
            t_sec = frame_idx / fps

            active_seg = None
            for seg in segments:
                if float(seg["startSec"]) <= t_sec <= float(seg["endSec"]):
                    active_seg = seg
                    break

            active_cue = None
            for cue in subtitle_cues:
                if cue["start"] <= t_sec <= cue["end"]:
                    active_cue = cue
                    break

            frame_img = bg_cam.copy()

            for spk in ("abah", "cucu"):
                pack = char_packs[spk]
                parts = pack["parts"]
                bx, by = pack["x"], pack["y"]
                is_speaking = active_seg is not None and active_seg.get("speaker") == spk

                breathe_dy = int(round(math.sin(t_sec * 2.1 + (0.0 if spk == "abah" else 1.5)) * 3.5 * zoom))
                nod_dy = int(round(math.sin(frame_idx * 0.45) * 2.2 * zoom)) if is_speaking else 0

                # Procedural blink
                blink_period = int(round((3.4 if spk == "abah" else 2.9) * fps))
                blink_offset = 18 if spk == "abah" else 47
                blink_closed = ((frame_idx + blink_offset) % max(1, blink_period)) < 3
                eyes_key = "eyes_closed" if blink_closed else "eyes_open"

                viseme = "X"
                if is_speaking and active_seg is not None:
                    viseme = _get_viseme_at(
                        active_seg.get("visemes", []),
                        t_sec - float(active_seg["startSec"]),
                    )
                mouth_key = f"mouth_{viseme}" if f"mouth_{viseme}" in parts else "mouth_X"

                frame_img.alpha_composite(parts["body"], (bx, by + breathe_dy))
                head_y = by + breathe_dy + nod_dy
                frame_img.alpha_composite(parts["head"], (bx, head_y))
                frame_img.alpha_composite(parts[eyes_key], (bx, head_y))
                frame_img.alpha_composite(parts[mouth_key], (bx, head_y))

            frame_img.alpha_composite(desk_cam, (0, 0))

            if active_cue:
                _draw_subtitle_pill(frame_img, active_cue, show_speaker_prefix=True)

            proc.stdin.write(frame_img.convert("RGB").tobytes())

        proc.stdin.close()
        stderr_bytes = proc.stderr.read() if proc.stderr else b""
        rc = proc.wait()
        if rc != 0:
            raise RuntimeError(
                f"FFmpeg pipe gagal (exit={rc}): {stderr_bytes.decode('utf-8', 'replace')[-1200:]}"
            )
    except Exception:
        proc.kill()
        proc.wait()
        raise


def _expand_scene_to_beats(
    scene_props: dict[str, Any],
    duration_sec: float,
) -> list[dict[str, Any]]:
    """Use explicit visual_props.beats or auto-expand legacy motion props into multi-beat 5-8s storybeats."""
    vprops = scene_props.get("visual_props", {})
    segments = scene_props.get("segments", [])

    if isinstance(vprops.get("beats"), list) and vprops["beats"]:
        beats_in = vprops["beats"]
        seg_by_id = {s["line_id"]: s for s in segments}
        resolved: list[dict[str, Any]] = []
        n = len(beats_in)
        cursor = 0.0
        for idx, b in enumerate(beats_in):
            b_copy = dict(b)
            if "start_sec" in b_copy and "end_sec" in b_copy:
                s_t, e_t = float(b_copy["start_sec"]), float(b_copy["end_sec"])
            elif b_copy.get("line_id") in seg_by_id:
                seg = seg_by_id[b_copy["line_id"]]
                s_t = cursor if idx == 0 else float(seg["startSec"])
                e_t = duration_sec if idx == n - 1 else float(seg["endSec"]) + 0.3
            else:
                chunk = duration_sec / n
                s_t = idx * chunk
                e_t = duration_sec if idx == n - 1 else (idx + 1) * chunk
            b_copy["start_sec"] = max(0.0, s_t)
            b_copy["end_sec"] = min(duration_sec, max(s_t + 0.5, e_t))
            cursor = b_copy["end_sec"]
            resolved.append(b_copy)
        if resolved:
            resolved[0]["start_sec"] = 0.0
            resolved[-1]["end_sec"] = duration_sec
        return resolved

    # Auto-convert legacy scale_comparison or kinetic_diagram into multi-beat story
    headline = vprops.get("headline", "Cerita dari Abah")
    asset_id = vprops.get("asset_id")
    asset_abs = vprops.get("assetAbsPath")
    template = scene_props.get("template", "scale_comparison")

    if template == "kinetic_diagram" and vprops.get("points"):
        points = vprops["points"]
        total_beats = len(points) + 1
        chunk = duration_sec / total_beats
        beats: list[dict[str, Any]] = [
            {
                "start_sec": 0.0,
                "end_sec": chunk,
                "layout": "spotlight_cutout",
                "kicker": "CERITA ABAH",
                "headline": headline,
                "keyword": points[0].get("title", ""),
                "note": points[0].get("detail", ""),
                "asset_id": asset_id,
                "assetAbsPath": asset_abs,
                "motion": "zoom_in",
                "theme": "dark",
            }
        ]
        for idx, pt in enumerate(points):
            beats.append(
                {
                    "start_sec": (idx + 1) * chunk,
                    "end_sec": duration_sec if idx == len(points) - 1 else (idx + 2) * chunk,
                    "layout": "step_sequence",
                    "kicker": f"POIN {idx + 1} / {len(points)}",
                    "headline": headline,
                    "points": points,
                    "active_index": idx,
                    "asset_id": asset_id,
                    "assetAbsPath": asset_abs,
                    "motion": "pan_right" if idx % 2 == 0 else "pan_left",
                    "theme": "dark",
                }
            )
        return beats

    if vprops.get("bars"):
        bars = vprops["bars"]
        note = vprops.get("highlight_note", "")
        has_note = bool(note)
        total_beats = 2 if has_note else 1
        b1_end = duration_sec * (0.62 if has_note else 1.0)
        beats = [
            {
                "start_sec": 0.0,
                "end_sec": b1_end,
                "layout": "split_comparison",
                "kicker": "PERBANDINGAN",
                "headline": headline,
                "bars": bars,
                "asset_id": asset_id,
                "assetAbsPath": asset_abs,
                "motion": "zoom_in",
                "theme": "paper",
            }
        ]
        if has_note:
            beats.append(
                {
                    "start_sec": b1_end,
                    "end_sec": duration_sec,
                    "layout": "spotlight_cutout",
                    "kicker": "INTI CERITA",
                    "headline": headline,
                    "keyword": "Pelajaran Utama",
                    "note": note,
                    "asset_id": asset_id,
                    "assetAbsPath": asset_abs,
                    "motion": "pan_left",
                    "theme": "paper",
                }
            )
        return beats

    return [
        {
            "start_sec": 0.0,
            "end_sec": duration_sec,
            "layout": "spotlight_cutout",
            "kicker": "CERITA ABAH",
            "headline": headline,
            "asset_id": asset_id,
            "assetAbsPath": asset_abs,
            "motion": "zoom_in",
            "theme": "paper",
        }
    ]


def _draw_wrapped_text(
    draw: ImageDraw.ImageDraw,
    pos: tuple[int, int],
    text: str,
    font: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int, int],
    max_chars: int = 34,
    line_gap: int = 10,
) -> int:
    lines = textwrap.wrap(text, width=max_chars) or [text]
    x, y = pos
    for ln in lines:
        draw.text((x, y), ln, font=font, fill=fill)
        bb = draw.textbbox((0, 0), ln, font=font)
        y += (bb[3] - bb[1]) + line_gap
    return y


def render_motion_scene(
    scene_props: dict[str, Any],
    scene_audio_wav: Path,
    out_mp4: Path,
    fps: int,
    asset_resolver: Any,
) -> None:
    story_dir = ASSETS_SHARED_DIR / "story"
    bg_paper = Image.open(story_dir / "paper_warm.png").convert("RGBA")
    bg_dark = Image.open(story_dir / "dark_editorial.png").convert("RGBA")

    duration_sec = float(scene_props["durationSec"])
    total_frames = max(1, int(math.ceil(duration_sec * fps)))

    beats = _expand_scene_to_beats(scene_props, duration_sec)

    # Pre-load & cutout-shadow all beat assets once
    cutout_cache: dict[str, Image.Image] = {}
    for b in beats:
        key = str(b.get("assetAbsPath") or b.get("asset_id") or "")
        if not key or key in cutout_cache:
            continue
        apath = Path(b["assetAbsPath"]) if b.get("assetAbsPath") else asset_resolver(b.get("asset_id"))
        raw_img = _load_cutout_asset(apath, target_box=480)
        if raw_img is not None:
            cutout_cache[key] = _make_paper_cutout(raw_img)

    segments = scene_props.get("segments", [])
    subtitle_cues: list[dict[str, Any]] = []
    for seg in segments:
        subtitle_cues.extend(build_subtitle_cues(seg))

    proc = _open_ffmpeg_pipe(scene_audio_wav, out_mp4, fps, duration_sec)
    assert proc.stdin is not None

    try:
        for frame_idx in range(total_frames):
            t_sec = frame_idx / fps

            beat = beats[-1]
            for b in beats:
                if float(b["start_sec"]) <= t_sec < float(b["end_sec"]):
                    beat = b
                    break

            b_start = float(beat["start_sec"])
            b_end = max(b_start + 0.1, float(beat["end_sec"]))
            b_elapsed = t_sec - b_start
            b_prog = max(0.0, min(1.0, b_elapsed / (b_end - b_start)))
            enter = _ease_out_cubic(min(1.0, b_elapsed / 0.45))

            is_dark = beat.get("theme") == "dark"
            frame_img = (bg_dark if is_dark else bg_paper).copy()
            draw = ImageDraw.Draw(frame_img, "RGBA")

            title_color = (247, 239, 226, 255) if is_dark else (38, 27, 20, 255)
            muted_color = (207, 214, 210, 255) if is_dark else (72, 54, 40, 255)
            accent_fill = (217, 134, 67, 255) if is_dark else (181, 82, 51, 255)
            accent_text = (27, 20, 16, 255) if is_dark else (255, 248, 239, 255)

            # Kicker pill + Headline
            kicker = str(beat.get("kicker") or "CERITA ABAH")
            kfont = get_font(22, bold=True)
            kbb = draw.textbbox((0, 0), kicker, font=kfont)
            kw = (kbb[2] - kbb[0]) + 36
            kh = (kbb[3] - kbb[1]) + 18
            hy_shift = int(round((1.0 - enter) * -28))
            draw.rounded_rectangle([108, 66 + hy_shift, 108 + kw, 66 + hy_shift + kh], radius=22, fill=accent_fill)
            draw.text((126, 73 + hy_shift), kicker, font=kfont, fill=accent_text)

            hfont = get_font(54, bold=True)
            headline = str(beat.get("headline") or "")
            _draw_wrapped_text(draw, (108, 128 + hy_shift), headline, hfont, title_color, max_chars=44)

            # Cutout asset with Ken Burns pan/zoom + floating bob
            asset_key = str(beat.get("assetAbsPath") or beat.get("asset_id") or "")
            cutout = cutout_cache.get(asset_key)
            layout_kind = beat.get("layout", "spotlight_cutout")

            if cutout is not None:
                motion = beat.get("motion", "zoom_in")
                kb_scale = 0.92 + 0.14 * enter + (0.06 * b_prog if motion == "zoom_in" else 0.03 * b_prog)
                pan_dx = 0
                if motion == "pan_left":
                    pan_dx = int(round((0.5 - b_prog) * 34))
                elif motion == "pan_right":
                    pan_dx = int(round((b_prog - 0.5) * 34))
                float_dy = int(round(math.sin(t_sec * 2.2) * 8))

                nw = max(40, int(round(cutout.width * kb_scale)))
                nh = max(40, int(round(cutout.height * kb_scale)))
                scaled_cut = cutout.resize((nw, nh), Image.Resampling.BILINEAR)

                card_x, card_y, card_w, card_h = 108, 258, 560, 560
                card_bg = (40, 51, 48, 235) if is_dark else (239, 227, 205, 240)
                card_border = (246, 213, 159, 75) if is_dark else (213, 193, 160, 255)
                draw.rounded_rectangle(
                    [card_x, card_y, card_x + card_w, card_y + card_h],
                    radius=34,
                    fill=card_bg,
                    outline=card_border,
                    width=3,
                )
                ax = card_x + (card_w - nw) // 2 + pan_dx
                ay = card_y + (card_h - nh) // 2 + float_dy
                # Clip inside card nicely via temp paste
                frame_img.alpha_composite(scaled_cut, (max(20, ax), max(160, ay)))
                draw = ImageDraw.Draw(frame_img, "RGBA")

            # Right column per beat layout
            rx = 740
            rw = WIDTH - rx - 108

            if layout_kind == "split_comparison" and beat.get("bars"):
                bars = beat["bars"]
                max_pct = max(1.0, max(float(item["pct"]) for item in bars))
                lfont = get_font(32, bold=True)
                ry = 290
                for idx, bar in enumerate(bars):
                    bar_prog = _ease_out_cubic(max(0.0, min(1.0, (b_elapsed - idx * 0.35) / 0.9)))
                    pct_val = float(bar["pct"])
                    label = str(bar["label"])
                    color_hex = str(bar.get("color") or ("#b55233" if idx == 0 else "#356659")).lstrip("#")
                    bar_rgb = tuple(int(color_hex[i : i + 2], 16) for i in (0, 2, 4))

                    draw.text((rx, ry), label, font=lfont, fill=title_color)
                    pct_str = f"{int(round(pct_val * bar_prog))}%"
                    pbb = draw.textbbox((0, 0), pct_str, font=lfont)
                    draw.text((rx + rw - (pbb[2] - pbb[0]), ry), pct_str, font=lfont, fill=(*bar_rgb, 255))

                    track_y = ry + 52
                    draw.rounded_rectangle(
                        [rx, track_y, rx + rw, track_y + 58],
                        radius=18,
                        fill=(228, 213, 188, 255) if not is_dark else (48, 58, 54, 255),
                        outline=(203, 182, 149, 255) if not is_dark else (90, 105, 98, 255),
                        width=2,
                    )
                    fill_w = max(24, int(round((pct_val / max_pct) * rw * bar_prog)))
                    draw.rounded_rectangle(
                        [rx + 2, track_y + 2, min(rx + rw - 2, rx + fill_w), track_y + 56],
                        radius=16,
                        fill=(*bar_rgb, 255),
                    )
                    ry += 165

            elif layout_kind == "step_sequence" and beat.get("points"):
                points = beat["points"]
                active_i = int(beat.get("active_index", 0))
                tfont = get_font(30, bold=True)
                dfont = get_font(24, bold=False)
                ry = 264
                for idx, pt in enumerate(points):
                    is_active = idx == active_i
                    slide_x = int(round((1.0 - enter) * 40)) if is_active else 0
                    box_fill = (
                        (52, 69, 63, 245) if (is_dark and is_active)
                        else (36, 46, 43, 210) if is_dark
                        else (255, 248, 236, 248) if is_active
                        else (242, 232, 212, 200)
                    )
                    outline = (240, 179, 110, 255) if is_active else (160, 150, 135, 80)
                    card_h = 170
                    draw.rounded_rectangle(
                        [rx + slide_x, ry, rx + rw + slide_x, ry + card_h],
                        radius=22,
                        fill=box_fill,
                        outline=outline,
                        width=3 if is_active else 1,
                    )
                    pt_title_col = (246, 197, 133, 255) if (is_dark and is_active) else title_color
                    draw.text((rx + 28 + slide_x, ry + 22), f"{idx + 1}. {pt['title']}", font=tfont, fill=pt_title_col)
                    _draw_wrapped_text(
                        draw,
                        (rx + 28 + slide_x, ry + 70),
                        str(pt["detail"]),
                        dfont,
                        muted_color,
                        max_chars=52,
                        line_gap=6,
                    )
                    ry += card_h + 22

            else:
                # spotlight_cutout: bold keyword + editorial note card
                kw_text = str(beat.get("keyword") or beat.get("headline") or "")
                note_text = str(beat.get("note") or "")
                kw_font = get_font(48, bold=True)
                n_font = get_font(30, bold=False)
                slide_x = int(round((1.0 - enter) * 45))
                next_y = _draw_wrapped_text(
                    draw,
                    (rx + slide_x, 300),
                    kw_text,
                    kw_font,
                    (246, 197, 133, 255) if is_dark else (181, 82, 51, 255),
                    max_chars=28,
                    line_gap=12,
                )
                if note_text:
                    card_y = next_y + 24
                    card_fill = (44, 56, 52, 235) if is_dark else (255, 248, 236, 240)
                    draw.rounded_rectangle(
                        [rx + slide_x, card_y, rx + rw + slide_x, card_y + 230],
                        radius=22,
                        fill=card_fill,
                        outline=(240, 179, 110, 170) if is_dark else (181, 82, 51, 180),
                        width=3,
                    )
                    _draw_wrapped_text(
                        draw,
                        (rx + 32 + slide_x, card_y + 34),
                        note_text,
                        n_font,
                        title_color,
                        max_chars=44,
                        line_gap=10,
                    )

            # Pause-aware compact subtitle pill at bottom
            active_cue = None
            for cue in subtitle_cues:
                if cue["start"] <= t_sec <= cue["end"]:
                    active_cue = cue
                    break
            if active_cue:
                _draw_subtitle_pill(frame_img, active_cue, show_speaker_prefix=False)

            proc.stdin.write(frame_img.convert("RGB").tobytes())

        proc.stdin.close()
        stderr_bytes = proc.stderr.read() if proc.stderr else b""
        rc = proc.wait()
        if rc != 0:
            raise RuntimeError(
                f"FFmpeg pipe gagal (exit={rc}): {stderr_bytes.decode('utf-8', 'replace')[-1200:]}"
            )
    except Exception:
        proc.kill()
        proc.wait()
        raise
