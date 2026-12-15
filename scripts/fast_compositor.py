#!/usr/bin/env python3
"""Fast Asset-Driven 2D Direct Compositor -> FFmpeg VA-API/QSV/x264 (no Chromium).

Mendukung penuh skill_visual_director.md:
1. Studio Podcast:
   - Drop-in asset pack di assets-shared/studio/ & characters/{abah,cucu}/
   - Dynamic camera: wide default, smooth ease-in-out 1.15x zoom (8-10 frame) saat kalimat penekanan/punchline, kembali wide saat jeda
   - Auto-blink 4 frame tiap 105f (Abah) & 90f (Cucu), rotasi angguk poros leher 85% (sin(f*0.42)*2deg),
     napas diam (sin(f*0.12)*2.5px), dan mouth_X otomatis saat selesai bicara.
2. Visual v2 Multi-Beat 2.5D Cutout Story (aturan 3-5 detik):
   - Continuous micro-motion (bg drift 1.00 -> 1.04), transisi snappy (6-10 frame)
   - Dekomposisi komponen atomik elements[] (drop_spring, slide_in_left, pop_bounce, drive_bounce, callout), skala 1.35x untuk elemen tunggal
   - Template: blueprint_assembly (center_callout/assembly_attach/hero_drive), process_flow,
     split_contrast (tanpa persentase mengarang), dan data_comparison
   - Stamp badge anti-spoiler & elemen tersinkron keyword/suara + SFX per beat (-12 dB)
3. Subtitle Singkat Pause-Aware tanpa nama pembicara (word_timings faster-whisper atau jeda diam 'X' Rhubarb).
"""

from __future__ import annotations

from difflib import SequenceMatcher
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
    STUDIO_EMPHASIS_EMOTIONS,
    check_available_memory_mb,
    clean_subtitle_text,
    get_runtime_profile,
    has_vaapi_device,
    has_working_qsv_encoder,
    run_guarded,
)

FONT_BOLD_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

WIDTH, HEIGHT = 1920, 1080

_FONT_CACHE: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def get_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    path = FONT_BOLD_PATH if bold else FONT_REG_PATH
    key = (path, size)
    if key not in _FONT_CACHE:
        _FONT_CACHE[key] = ImageFont.truetype(path, size=size)
    return _FONT_CACHE[key]


def _ease_out_cubic(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - t) ** 3


def _ease_in_out_cosine(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 0.5 * (1.0 - math.cos(math.pi * t))


def _snappy_spring(t: float) -> float:
    """Fast damped spring approximation (6-10 frames snappy entrance, minimal overshoot)."""
    t = max(0.0, min(1.0, t))
    if t >= 1.0:
        return 1.0
    return 1.0 - math.exp(-7.5 * t) * math.cos(5.2 * t)


def select_studio_camera(
    segments: list[dict[str, Any]],
    t_sec: float,
    camera: str = "speaker_locked",
    camera_mode: str = "speaker_locked",
) -> str:
    """Return active studio camera preset: wide by default, 1.15x speaker closeup only on emphasis/punchline."""
    if camera_mode == "fixed" and camera != "speaker_locked":
        return camera

    if not segments:
        return "wide"

    for seg in segments:
        if float(seg["startSec"]) <= t_sec <= float(seg["endSec"]):
            explicit = str(seg.get("camera_focus") or "").strip().lower()
            if explicit in ("wide", "closeup_abah", "closeup_cucu"):
                return explicit
            emotion = str(seg.get("emotion") or "neutral").strip().lower()
            if emotion in STUDIO_EMPHASIS_EMOTIONS:
                return "closeup_abah" if seg.get("speaker") == "abah" else "closeup_cucu"
            return "wide"

    return "wide"


def _camera_crop_box_for_preset(
    cam_name: str,
    layout: dict[str, Any],
) -> tuple[float, float, float, float]:
    """Compute (x0, y0, cw, ch) viewport for a camera preset, clamping closeup zoom around speaker."""
    cameras = layout.get("cameras", {})
    cam_cfg = cameras.get(cam_name, cameras.get("wide", {"cx": WIDTH / 2, "cy": HEIGHT / 2, "zoom": 1.0}))
    zoom = float(cam_cfg.get("zoom", 1.0))
    if cam_name == "wide" or zoom <= 1.001:
        return (0.0, 0.0, float(WIDTH), float(HEIGHT))
    # Cap/target speaker punch-in at 1.15x unless layout explicitly customizes smaller zoom
    zoom = min(zoom, 1.15) if zoom > 1.15 else zoom
    cx = float(cam_cfg.get("cx", WIDTH / 2))
    cy = float(cam_cfg.get("cy", HEIGHT / 2))
    cw = WIDTH / zoom
    ch = HEIGHT / zoom
    x0 = max(0.0, min(WIDTH - cw, cx - cw / 2.0))
    y0 = max(0.0, min(HEIGHT - ch, cy - ch / 2.0))
    return (x0, y0, cw, ch)


def compute_studio_camera_boxes(
    segments: list[dict[str, Any]],
    total_frames: int,
    fps: int,
    layout: dict[str, Any],
    camera: str = "speaker_locked",
    camera_mode: str = "speaker_locked",
    transition_frames: int = 9,
) -> list[tuple[float, float, float, float]]:
    """Build smooth eased (8-10 frame) viewport trajectory across all frames of a studio scene."""
    raw_targets = [
        select_studio_camera(segments, fi / fps, camera, camera_mode)
        for fi in range(total_frames)
    ]
    if total_frames <= 0:
        return []

    boxes: list[tuple[float, float, float, float]] = []
    cur_box = _camera_crop_box_for_preset(raw_targets[0], layout)
    from_box = cur_box
    to_box = cur_box
    active_target = raw_targets[0]
    trans_frame = transition_frames

    for target in raw_targets:
        if target != active_target:
            from_box = cur_box
            to_box = _camera_crop_box_for_preset(target, layout)
            active_target = target
            trans_frame = 0

        if trans_frame < transition_frames:
            trans_frame += 1
            p = _ease_in_out_cosine(trans_frame / float(transition_frames))
            cur_box = tuple(
                from_box[i] + (to_box[i] - from_box[i]) * p for i in range(4)
            )  # type: ignore[assignment]
        else:
            cur_box = to_box
        boxes.append(cur_box)
    return boxes


def compute_character_rig_state(
    frame_idx: int,
    is_speaking: bool,
    speaker: str,
) -> dict[str, Any]:
    """Compute procedural blink, neck-pivot rotation, and idle breathing per skill_visual_director.md."""
    is_abah = speaker == "abah"
    blink_cycle = 105 if is_abah else 90
    phase_offset = 0 if is_abah else 45
    blink_closed = ((frame_idx + phase_offset) % blink_cycle) < 4

    if is_speaking:
        head_angle_deg = math.sin(frame_idx * 0.42) * 2.0
        breathe_dy = 0.0
    else:
        head_angle_deg = 0.0
        breathe_dy = math.sin(frame_idx * 0.12) * 2.5

    return {
        "blink_closed": blink_closed,
        "head_angle_deg": head_angle_deg,
        "breathe_dy": breathe_dy,
    }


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


def detect_speech_spans(wav_path: Path, duration_sec: float) -> list[tuple[float, float]]:
    """Detect real non-silent speech intervals in a WAV using ffmpeg silencedetect."""
    if not wav_path.is_file() or duration_sec <= 0:
        return [(0.0, max(0.1, duration_sec))]
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(wav_path),
            "-af",
            "silencedetect=noise=-32dB:d=0.20",
            "-f",
            "null",
            "-",
        ],
        text=True,
        capture_output=True,
    )
    output = proc.stderr or ""
    silences: list[tuple[float, float]] = []
    cur_start: float | None = None
    for line in output.splitlines():
        m_start = re.search(r"silence_start:\s*([0-9.]+)", line)
        if m_start:
            cur_start = float(m_start.group(1))
            continue
        m_end = re.search(r"silence_end:\s*([0-9.]+)", line)
        if m_end and cur_start is not None:
            silences.append((cur_start, float(m_end.group(1))))
            cur_start = None
    if cur_start is not None:
        silences.append((cur_start, duration_sec))

    spans: list[tuple[float, float]] = []
    cursor = 0.0
    for s_start, s_end in silences:
        if s_start - cursor >= 0.08:
            spans.append((round(cursor, 3), round(s_start, 3)))
        cursor = max(cursor, s_end)
    if duration_sec - cursor >= 0.08:
        spans.append((round(cursor, 3), round(duration_sec, 3)))
    return spans or [(0.0, round(duration_sec, 3))]


def _tokenize_with_vocal_weights(raw_text: str) -> list[tuple[str, int, bool]]:
    """Split raw text into phrase units, preserving <laugh>/<sigh> weights for timing alignment."""
    units: list[tuple[str, int, bool]] = []
    parts = re.split(r"(<[^>]+>)", raw_text)
    for part in parts:
        part = part.strip()
        if not part:
            continue
        if part.startswith("<") and part.endswith(">"):
            tag = part.lower()
            weight = 18 if "laugh" in tag else 12
            units.append((part, weight, True))
        else:
            cleaned = clean_subtitle_text(part)
            if not cleaned:
                continue
            for ph in _chunk_words_to_phrases(cleaned.split()):
                units.append((ph, max(4, len(ph)), False))
    return units


def merge_hyphen_word_timings(words_meta: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Merge Whisper tokens split around hyphens (e.g. 'temen' + '-temen.') into single tokens."""
    merged: list[dict[str, Any]] = []
    join_next = False
    for item in words_meta:
        w = str(item.get("word", "")).strip()
        if not w:
            continue
        w_start = float(item["startSec"])
        w_end = float(item["endSec"])
        if merged and (w.startswith("-") or join_next):
            prev = merged[-1]
            prev["word"] = f"{prev['word']}{w}"
            prev["endSec"] = max(float(prev["endSec"]), w_end)
        else:
            merged.append({"word": w, "startSec": w_start, "endSec": w_end})
        join_next = w.endswith("-")
    return merged


def align_display_words_to_timings(
    display_text: str,
    raw_words: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Map canonical display_text tokens onto faster-whisper speech timestamps."""
    merged = merge_hyphen_word_timings(raw_words)
    if not merged:
        return []
    cleaned_disp = clean_subtitle_text(display_text)
    disp_tokens = [t for t in cleaned_disp.split() if t]
    if not disp_tokens:
        return merged
    if len(disp_tokens) == len(merged):
        return [
            {
                "word": disp_tokens[i],
                "startSec": merged[i]["startSec"],
                "endSec": merged[i]["endSec"],
            }
            for i in range(len(disp_tokens))
        ]

    src_norm = [re.sub(r"[^a-z0-9]", "", str(m["word"]).lower()) for m in merged]
    dst_norm = [re.sub(r"[^a-z0-9]", "", t.lower()) for t in disp_tokens]
    matcher = SequenceMatcher(None, src_norm, dst_norm)
    out: list[dict[str, Any]] = []
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        d_count = j2 - j1
        if d_count == 0:
            continue
        if tag == "equal" and (i2 - i1) == d_count:
            for k in range(d_count):
                out.append(
                    {
                        "word": disp_tokens[j1 + k],
                        "startSec": merged[i1 + k]["startSec"],
                        "endSec": merged[i1 + k]["endSec"],
                    }
                )
            continue
        if i2 > i1:
            t_start = float(merged[i1]["startSec"])
            t_end = float(merged[i2 - 1]["endSec"])
        elif out:
            t_start = float(out[-1]["endSec"])
            t_end = float(merged[i1]["startSec"]) if i1 < len(merged) else t_start + 0.15 * d_count
        else:
            t_start = 0.0
            t_end = float(merged[0]["startSec"]) if merged else 0.15 * d_count
        span = max(0.05 * d_count, t_end - t_start)
        step = span / d_count
        for k in range(d_count):
            ws = t_start + k * step
            we = ws + step
            out.append(
                {
                    "word": disp_tokens[j1 + k],
                    "startSec": round(ws, 3),
                    "endSec": round(we, 3),
                }
            )
    return out


def build_subtitle_cues(seg: dict[str, Any]) -> list[dict[str, Any]]:
    """Produce short phrase cues synced to faster-whisper words or silencedetect speech spans."""
    display_src = seg.get("displayText") or seg.get("text") or seg.get("rawText") or ""
    raw_text = seg.get("rawText") or display_src
    text = clean_subtitle_text(display_src)
    if not text:
        return []

    seg_start = float(seg["startSec"])
    seg_end = float(seg["endSec"])
    speaker = seg.get("speaker", "abah")
    words_meta = seg.get("words") or []

    if words_meta:
        aligned_words = align_display_words_to_timings(text, words_meta)
        cues: list[dict[str, Any]] = []
        buf_words: list[str] = []
        buf_start = seg_start + float(aligned_words[0]["startSec"])
        prev_end = buf_start
        buf_len = 0

        for item in aligned_words:
            w = str(item.get("word", "")).strip()
            if not w:
                continue
            w_start = seg_start + float(item["startSec"])
            w_end = seg_start + float(item["endSec"])
            gap = w_start - prev_end
            would_len = buf_len + (1 if buf_words else 0) + len(w)

            if buf_words and not w.startswith("-") and (gap >= 0.18 or len(buf_words) >= 5 or would_len > 36):
                cues.append(
                    {
                        "start": buf_start,
                        "end": max(buf_start + 0.15, prev_end + 0.06),
                        "text": clean_subtitle_text(" ".join(buf_words)),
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
                        "text": clean_subtitle_text(" ".join(buf_words)),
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
                    "text": clean_subtitle_text(" ".join(buf_words)),
                    "speaker": speaker,
                }
            )
        if cues:
            return cues

    units = _tokenize_with_vocal_weights(raw_text)
    if not units:
        return []

    speech_spans: list[tuple[float, float]] = [
        (float(s[0]), float(s[1])) for s in (seg.get("speechSpans") or [])
    ]

    if not speech_spans:
        visemes = seg.get("visemes") or []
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
    total_weight = max(1, sum(w for _, w, _ in units))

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
    w_cursor = 0
    for ph, weight, is_vocal_tag in units:
        f0 = w_cursor / total_weight
        w_cursor += weight
        f1 = w_cursor / total_weight
        if is_vocal_tag:
            continue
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


def _resolve_canvas_size(scene_props: dict[str, Any]) -> tuple[int, int]:
    res = scene_props.get("resolution")
    if isinstance(res, (list, tuple)) and len(res) == 2:
        w, h = int(res[0]), int(res[1])
        if w >= 360 and h >= 360:
            return w, h
    return WIDTH, HEIGHT


def _cover_resize(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    """Scale and center-crop image proportionally to cover exact (target_w, target_h)."""
    if img.size == (target_w, target_h):
        return img.copy()
    scale = max(target_w / img.width, target_h / img.height)
    nw = max(target_w, int(round(img.width * scale)))
    nh = max(target_h, int(round(img.height * scale)))
    resized = img.resize((nw, nh), Image.Resampling.BILINEAR)
    x0 = max(0, (nw - target_w) // 2)
    y0 = max(0, (nh - target_h) // 2)
    return resized.crop((x0, y0, x0 + target_w, y0 + target_h))


def _draw_subtitle_pill(
    canvas: Image.Image,
    cue: dict[str, Any],
    show_speaker_prefix: bool = False,
) -> None:
    cw, ch = canvas.size
    is_vertical = cw < ch
    text = cue["text"]
    speaker = cue.get("speaker", "abah")
    font = get_font(34 if is_vertical else 30, bold=True)
    draw = ImageDraw.Draw(canvas, "RGBA")

    prefix = ("Abah: " if speaker == "abah" else "Raka: ") if show_speaker_prefix else ""
    full_text = prefix + text
    max_text_w = cw - (110 if is_vertical else 180)
    lines = textwrap.wrap(full_text, width=28 if is_vertical else 44) or [full_text]
    if len(lines) == 1:
        bbox = draw.textbbox((0, 0), lines[0], font=font)
        if bbox[2] - bbox[0] > max_text_w:
            lines = textwrap.wrap(full_text, width=24 if is_vertical else 36) or lines

    line_bboxes = [draw.textbbox((0, 0), ln, font=font) for ln in lines]
    tw = max((b[2] - b[0]) for b in line_bboxes)
    line_h = max((b[3] - b[1]) for b in line_bboxes)
    th = line_h * len(lines) + max(0, len(lines) - 1) * 8

    pad_x, pad_y = 26, 14
    pw = min(cw - 40, tw + pad_x * 2)
    ph = th + pad_y * 2
    x0 = (cw - pw) // 2
    y0 = ch - (210 if is_vertical else 50) - ph

    draw.rounded_rectangle(
        [x0, y0, x0 + pw, y0 + ph],
        radius=16,
        fill=(18, 13, 10, 218),
        outline=(240, 195, 130, 80),
        width=2,
    )

    ty = y0 + pad_y - 2
    for ln, lbb in zip(lines, line_bboxes):
        lw = lbb[2] - lbb[0]
        tx = x0 + (pw - lw) // 2
        draw.text((tx, ty), ln, font=font, fill=(250, 244, 234, 255))
        ty += line_h + 8


def _load_cutout_asset(asset_path: Path | None, target_box: int = 380) -> Image.Image | None:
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
    pad = 22
    w, h = img.size
    out = Image.new("RGBA", (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    alpha = img.getchannel("A")
    shadow = Image.new("RGBA", img.size, (20, 14, 10, 110))
    shadow.putalpha(alpha.point(lambda p: int(p * 0.42)))
    shadow_layer = Image.new("RGBA", out.size, (0, 0, 0, 0))
    shadow_layer.paste(shadow, (pad + 7, pad + 12))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(10))
    out.alpha_composite(shadow_layer)
    out.alpha_composite(img, (pad, pad))
    return out


def _build_scene_audio_wav(
    segments: list[dict[str, Any]],
    beats: list[dict[str, Any]],
    sfx_in_path: Path | None,
    duration_sec: float,
    out_wav: Path,
) -> None:
    """Mix dialogue WAVs + sfx_in + per-beat SFX (-12 dB) into 48kHz stereo scene WAV."""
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

    if sfx_in_path and sfx_in_path.is_file():
        inputs.extend(["-i", str(sfx_in_path)])
        filters.append(
            f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=-12dB[sfx_in]"
        )
        mix_labels.append("[sfx_in]")
        idx += 1

    for b_idx, beat in enumerate(beats):
        bsfx = beat.get("sfxAbsPath")
        if not bsfx or not Path(bsfx).is_file():
            continue
        b_delay_ms = max(0, int(round(float(beat.get("start_sec", 0.0)) * 1000)))
        inputs.extend(["-i", bsfx])
        filters.append(
            f"[{idx}:a]aformat=sample_rates=48000:channel_layouts=stereo,"
            f"volume=-12dB,adelay={b_delay_ms}|{b_delay_ms}[bsfx{b_idx}]"
        )
        mix_labels.append(f"[bsfx{b_idx}]")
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
    width: int = WIDTH,
    height: int = HEIGHT,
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
            f"{width}x{height}",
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
            f"{width}x{height}",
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
            f"{width}x{height}",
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


def _crop_to_camera_box(
    img: Image.Image,
    x0: float,
    y0: float,
    cw: float,
    ch: float,
) -> Image.Image:
    if abs(cw - WIDTH) < 0.5 and abs(ch - HEIGHT) < 0.5 and abs(x0) < 0.5 and abs(y0) < 0.5:
        return img
    cropped = img.crop((x0, y0, x0 + cw, y0 + ch))
    return cropped.resize((WIDTH, HEIGHT), Image.Resampling.BILINEAR)


def _crop_to_camera(img: Image.Image, cx: float, cy: float, zoom: float) -> Image.Image:
    if abs(zoom - 1.0) < 1e-3:
        return img.copy()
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


def _build_camera_preset_cache(
    layout: dict[str, Any],
    bg_full: Image.Image,
    desk_full: Image.Image,
    ep_title: str,
    needed_cams: set[str],
) -> dict[str, dict[str, Any]]:
    cache: dict[str, dict[str, Any]] = {}
    for cam_name in needed_cams:
        cam_cfg = layout["cameras"].get(cam_name, layout["cameras"]["wide"])
        zoom = float(cam_cfg.get("zoom", 1.0))
        cx = float(cam_cfg.get("cx", WIDTH / 2))
        cy = float(cam_cfg.get("cy", HEIGHT / 2))

        bg_cam = _crop_to_camera(bg_full, cx, cy, zoom)
        desk_cam = _crop_to_camera(desk_full, cx, cy, zoom)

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

        cache[cam_name] = {
            "zoom": zoom,
            "bg": bg_cam,
            "desk": desk_cam,
            "chars": char_packs,
        }
    return cache


def render_studio_scene(
    scene_props: dict[str, Any],
    scene_audio_wav: Path,
    out_mp4: Path,
    fps: int,
) -> None:
    out_w, out_h = _resolve_canvas_size(scene_props)
    is_vertical = out_w < out_h
    studio_dir = ASSETS_SHARED_DIR / "studio"
    layout = json.loads((studio_dir / "layout.json").read_text(encoding="utf-8"))

    bg_full = Image.open(studio_dir / "bg.png").convert("RGBA")
    desk_full = Image.open(studio_dir / "desk_fg.png").convert("RGBA")

    segments = scene_props.get("segments", [])
    camera = scene_props.get("camera", "speaker_locked")
    camera_mode = scene_props.get("camera_mode", "speaker_locked")
    ep_title = scene_props.get("episode_title", "")

    duration_sec = float(scene_props["durationSec"])
    total_frames = max(1, int(math.ceil(duration_sec * fps)))

    # Precompute smooth eased (9-frame ~0.375s) studio viewport boxes & wide character sprites once
    cam_boxes = compute_studio_camera_boxes(
        segments,
        total_frames,
        fps,
        layout,
        camera=camera,
        camera_mode=camera_mode,
        transition_frames=9,
    )
    wide_cache = _build_camera_preset_cache(layout, bg_full, desk_full, "", {"wide"})
    wide_preset = wide_cache["wide"]

    subtitle_cues: list[dict[str, Any]] = []
    for seg in segments:
        subtitle_cues.extend(build_subtitle_cues(seg))

    proc = _open_ffmpeg_pipe(scene_audio_wav, out_mp4, fps, duration_sec, width=out_w, height=out_h)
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

            frame_img = wide_preset["bg"].copy()

            for spk in ("abah", "cucu"):
                pack = wide_preset["chars"][spk]
                parts = pack["parts"]
                bx, by = pack["x"], pack["y"]
                is_speaking = active_seg is not None and active_seg.get("speaker") == spk

                rig = compute_character_rig_state(frame_idx, is_speaking, spk)
                breathe_dy = int(round(rig["breathe_dy"]))
                eyes_key = "eyes_closed" if rig["blink_closed"] else "eyes_open"

                viseme = "X"
                if is_speaking and active_seg is not None:
                    viseme = _get_viseme_at(
                        active_seg.get("visemes", []),
                        t_sec - float(active_seg["startSec"]),
                    )
                mouth_key = f"mouth_{viseme}" if f"mouth_{viseme}" in parts else "mouth_X"

                frame_img.alpha_composite(parts["body"], (bx, by + breathe_dy))

                # Composite head + eyes + mouth together, then rotate around neck pivot (50%, 85%)
                head_layer = parts["head"].copy()
                head_layer.alpha_composite(parts[eyes_key], (0, 0))
                head_layer.alpha_composite(parts[mouth_key], (0, 0))

                angle = rig["head_angle_deg"]
                if abs(angle) > 0.05:
                    hw, hh = head_layer.size
                    head_layer = head_layer.rotate(
                        -angle,
                        resample=Image.Resampling.BILINEAR,
                        center=(hw * 0.5, hh * 0.85),
                    )

                frame_img.alpha_composite(head_layer, (bx, by + breathe_dy))

            frame_img.alpha_composite(wide_preset["desk"], (0, 0))

            x0, y0, cw, ch = cam_boxes[frame_idx]
            if is_vertical:
                target_cx = (
                    float(layout["characters"]["abah"]["center_x"])
                    if active_seg and active_seg.get("speaker") == "abah"
                    else float(layout["characters"]["cucu"]["center_x"])
                    if active_seg and active_seg.get("speaker") == "cucu"
                    else WIDTH * 0.5
                )
                zoom_ratio = WIDTH / cw
                port_h = HEIGHT / max(1.0, zoom_ratio * 0.92)
                port_w = port_h * (out_w / out_h)
                px0 = max(0.0, min(WIDTH - port_w, target_cx - port_w / 2.0))
                py0 = max(0.0, min(HEIGHT - port_h, (HEIGHT * 0.52) - port_h / 2.0))
                frame_img = frame_img.crop((px0, py0, px0 + port_w, py0 + port_h)).resize(
                    (out_w, out_h), Image.Resampling.BILINEAR
                )
            else:
                frame_img = _crop_to_camera_box(frame_img, x0, y0, cw, ch)

            if ep_title:
                bdraw = ImageDraw.Draw(frame_img, "RGBA")
                bfont = get_font(22 if is_vertical else 20, bold=True)
                bb = bdraw.textbbox((0, 0), ep_title, font=bfont)
                bw = min(out_w - 84, (bb[2] - bb[0]) + 36)
                bh = (bb[3] - bb[1]) + 20
                bx_pad = 36 if is_vertical else 42
                by_pad = 64 if is_vertical else 32
                bdraw.rounded_rectangle(
                    [bx_pad, by_pad, bx_pad + bw, by_pad + bh],
                    radius=12,
                    fill=(24, 16, 12, 185),
                    outline=(246, 213, 159, 85),
                    width=1,
                )
                bdraw.text((bx_pad + 18, by_pad + 9), ep_title, font=bfont, fill=(246, 213, 159, 255))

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


def _expand_scene_to_beats(
    scene_props: dict[str, Any],
    duration_sec: float,
) -> list[dict[str, Any]]:
    """Resolve Visual v2 scene.beats[], visual_props.beats[], or auto-expand legacy props."""
    vprops = scene_props.get("visual_props", {})
    segments = scene_props.get("segments", [])
    beats_in = scene_props.get("beats") or vprops.get("beats") or []

    if isinstance(beats_in, list) and beats_in:
        seg_by_id = {s["line_id"]: s for s in segments}
        resolved: list[dict[str, Any]] = []
        n = len(beats_in)
        cursor = 0.0
        for idx, b in enumerate(beats_in):
            b_copy = dict(b)
            if b_copy.get("start_sec") is not None and b_copy.get("end_sec") is not None:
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

    # Legacy fallback without fake percentage bars
    headline = vprops.get("headline", "Cerita dari Abah")
    asset_id = vprops.get("asset_id")
    asset_abs = vprops.get("assetAbsPath")
    template = scene_props.get("template", "process_flow")

    if vprops.get("points"):
        points = vprops["points"]
        chunk = max(3.0, duration_sec / len(points))
        beats: list[dict[str, Any]] = []
        for idx, pt in enumerate(points):
            s_t = min(duration_sec - 0.5, idx * chunk)
            e_t = duration_sec if idx == len(points) - 1 else min(duration_sec, (idx + 1) * chunk)
            beats.append(
                {
                    "start_sec": s_t,
                    "end_sec": e_t,
                    "layout": "process_flow",
                    "kicker": f"LANGKAH {idx + 1}",
                    "headline": headline,
                    "points": points,
                    "active_index": idx,
                    "asset_id": asset_id,
                    "assetAbsPath": asset_abs,
                    "motion": "pan_right" if idx % 2 == 0 else "pan_left",
                }
            )
        return beats

    if template == "data_comparison" and vprops.get("bars"):
        return [
            {
                "start_sec": 0.0,
                "end_sec": duration_sec,
                "layout": "data_comparison",
                "kicker": "DATA FAKTUAL",
                "headline": headline,
                "bars": vprops["bars"],
                "asset_id": asset_id,
                "assetAbsPath": asset_abs,
                "motion": "zoom_in",
            }
        ]

    return [
        {
            "start_sec": 0.0,
            "end_sec": duration_sec,
            "layout": "center_callout",
            "kicker": "CERITA ABAH",
            "headline": headline,
            "asset_id": asset_id,
            "assetAbsPath": asset_abs,
            "motion": "zoom_in",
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


def compute_element_scale(base_scale: float, element_count: int) -> float:
    """Boost single focal element by 1.35x so solo motion-graphic objects fill mobile screens cleanly."""
    single_boost = 1.35 if element_count == 1 else 1.0
    return float(base_scale) * single_boost


def _render_beat_elements(
    frame_img: Image.Image,
    beat: dict[str, Any],
    b_elapsed: float,
    b_prog: float,
    cutout_cache: dict[str, Image.Image],
    is_dark: bool,
) -> None:
    cw_canv, ch_canv = frame_img.size
    is_vertical = cw_canv < ch_canv
    elements = beat.get("elements") or []
    accent_col = (217, 134, 67, 255) if is_dark else (181, 82, 51, 255)
    card_fill = (32, 42, 39, 235) if is_dark else (255, 249, 238, 240)
    text_col = (247, 239, 226, 255) if is_dark else (38, 27, 20, 255)
    beat_start_sec = float(beat.get("start_sec", 0.0))

    for idx, el in enumerate(elements):
        key = str(el.get("assetAbsPath") or el.get("asset_id") or "")
        cutout = cutout_cache.get(key)
        if cutout is None:
            continue

        if el.get("appear_at_sec") is not None:
            delay = max(0.0, float(el["appear_at_sec"]) - beat_start_sec)
        else:
            delay = idx * 0.12
        if b_elapsed < delay:
            continue

        el_t = max(0.0, min(1.0, (b_elapsed - delay) / 0.28))
        sp = _snappy_spring(el_t)

        anim = el.get("enter_anim", "drop_spring")
        # Element cutouts are cached at 460px for crispness; normalize against 340px baseline
        base_scale = compute_element_scale(float(el.get("scale", 1.0)), len(elements)) * (340.0 / 460.0)
        dx = 0.0
        dy = 0.0
        sc = base_scale

        if anim == "drop_spring":
            dy = (1.0 - sp) * -90.0
        elif anim == "slide_in_left":
            dx = (1.0 - sp) * -280.0
        elif anim == "slide_in_right":
            dx = (1.0 - sp) * 280.0
        elif anim == "pop_bounce":
            sc *= 0.45 + 0.55 * sp
        elif anim == "drive_bounce":
            dx = math.sin(b_elapsed * 6.5) * 14.0
            dy = abs(math.sin(b_elapsed * 13.0)) * -7.0
        else:  # hold_drift
            sc *= 1.0 + 0.03 * b_prog

        # Continuous micro-drift so no frame is frozen
        dy += math.sin(b_elapsed * 2.2 + idx) * 4.5

        nw = max(32, int(round(cutout.width * sc)))
        nh = max(32, int(round(cutout.height * sc)))
        scaled = cutout.resize((nw, nh), Image.Resampling.BILINEAR)

        if is_vertical:
            raw_x = float(el.get("x", 960))
            if len(elements) == 1:
                cx_base = cw_canv * 0.5
                cy_base = ch_canv * 0.52
            else:
                cx_base = cw_canv * 0.5 + (raw_x - 960.0) * 0.42
                cy_base = ch_canv * 0.50 + (idx - (len(elements) - 1) / 2.0) * 250.0
            cx = int(round(cx_base + dx))
            cy = int(round(cy_base + dy))
            px = max(16, min(cw_canv - nw - 16, cx - nw // 2))
            py = max(320, min(ch_canv - nh - 260, cy - nh // 2))
        else:
            cx = int(round(float(el.get("x", 960)) + dx))
            cy = int(round(float(el.get("y", 540)) + dy))
            px = max(16, min(cw_canv - nw - 16, cx - nw // 2))
            py = max(145, min(ch_canv - nh - 125, cy - nh // 2))
        frame_img.alpha_composite(scaled, (px, py))

        callout = el.get("callout")
        if callout and el_t > 0.2:
            draw = ImageDraw.Draw(frame_img, "RGBA")
            cfont = get_font(23, bold=True)
            cbb = draw.textbbox((0, 0), callout, font=cfont)
            cw = (cbb[2] - cbb[0]) + 30
            ch = (cbb[3] - cbb[1]) + 16
            x_shift = (130 if idx % 2 == 1 else -130) if is_vertical else (190 if idx % 2 == 1 else -190)
            badge_x = max(24, min(cw_canv - cw - 24, cx - cw // 2 + (x_shift if len(elements) > 1 else 0)))
            y_floor = ch_canv - (290 if is_vertical else 165)
            badge_y = min(y_floor, py + nh - 12 if idx % 2 == 0 else max(310 if is_vertical else 185, py - ch - 10))
            draw.line(
                [(cx, py + nh // 2), (badge_x + cw // 2, badge_y + ch // 2)],
                fill=accent_col,
                width=4,
            )
            draw.rounded_rectangle(
                [badge_x, badge_y, badge_x + cw, badge_y + ch],
                radius=14,
                fill=card_fill,
                outline=accent_col,
                width=3,
            )
            draw.text((badge_x + 15, badge_y + 7), callout, font=cfont, fill=text_col)


def _draw_stamp_badge(frame_img: Image.Image, badge: dict[str, Any], t_sec: float) -> None:
    cw_canv, ch_canv = frame_img.size
    is_vertical = cw_canv < ch_canv
    appear_at = float(badge.get("appear_at_sec", 0.0))
    if t_sec < appear_at:
        return
    elapsed = t_sec - appear_at
    sp = _snappy_spring(min(1.0, elapsed / 0.25))
    text = str(badge["text"])

    sfont = get_font(30 if is_vertical else 34, bold=True)
    tmp = Image.new("RGBA", (620, 140), (0, 0, 0, 0))
    tdraw = ImageDraw.Draw(tmp, "RGBA")
    bb = tdraw.textbbox((0, 0), text, font=sfont)
    bw = (bb[2] - bb[0]) + 54
    bh = (bb[3] - bb[1]) + 34
    x0 = (620 - bw) // 2
    y0 = (140 - bh) // 2
    tdraw.rounded_rectangle(
        [x0, y0, x0 + bw, y0 + bh],
        radius=18,
        fill=(255, 246, 232, 245),
        outline=(181, 82, 51, 255),
        width=6,
    )
    tdraw.text((x0 + 27, y0 + 15), text, font=sfont, fill=(181, 82, 51, 255))

    sc = 1.35 - 0.35 * sp
    rw = max(20, int(round(tmp.width * sc)))
    rh = max(20, int(round(tmp.height * sc)))
    rotated = tmp.resize((rw, rh), Image.Resampling.BILINEAR).rotate(6, expand=True, resample=Image.Resampling.BILINEAR)
    bx = max(20, cw_canv - rotated.width - (40 if is_vertical else 70))
    by = 320 if is_vertical else 190
    frame_img.alpha_composite(rotated, (bx, by))


def render_motion_scene(
    scene_props: dict[str, Any],
    scene_audio_wav: Path,
    out_mp4: Path,
    fps: int,
    asset_resolver: Any,
) -> None:
    out_w, out_h = _resolve_canvas_size(scene_props)
    is_vertical = out_w < out_h
    story_dir = ASSETS_SHARED_DIR / "story"
    bg_paper = _cover_resize(Image.open(story_dir / "paper_warm.png").convert("RGBA"), out_w, out_h)
    bg_dark = _cover_resize(Image.open(story_dir / "dark_editorial.png").convert("RGBA"), out_w, out_h)

    duration_sec = float(scene_props["durationSec"])
    total_frames = max(1, int(math.ceil(duration_sec * fps)))

    beats = _expand_scene_to_beats(scene_props, duration_sec)

    # Pre-load & cutout-shadow all beat assets once
    cutout_cache: dict[str, Image.Image] = {}

    def _cache_asset(aid: str | None, abs_p: str | None, box: int = 360) -> None:
        key = str(abs_p or aid or "")
        if not key or key in cutout_cache:
            return
        apath = Path(abs_p) if abs_p else asset_resolver(aid)
        raw_img = _load_cutout_asset(apath, target_box=box)
        if raw_img is not None:
            cutout_cache[key] = _make_paper_cutout(raw_img)

    for b in beats:
        _cache_asset(b.get("asset_id"), b.get("assetAbsPath"), box=430)
        for el in b.get("elements") or []:
            _cache_asset(el.get("asset_id"), el.get("assetAbsPath"), box=460)
        for side in ("contrast_left", "contrast_right"):
            col = b.get(side)
            if isinstance(col, dict):
                _cache_asset(col.get("asset_id"), col.get("assetAbsPath"), box=240)

    segments = scene_props.get("segments", [])
    subtitle_cues: list[dict[str, Any]] = []
    for seg in segments:
        subtitle_cues.extend(build_subtitle_cues(seg))

    default_theme = scene_props.get("bg_theme", "paper_warm")
    proc = _open_ffmpeg_pipe(scene_audio_wav, out_mp4, fps, duration_sec, width=out_w, height=out_h)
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
            # Snappy 6-10 frame transition (~0.28s)
            enter = _snappy_spring(min(1.0, b_elapsed / 0.28))

            theme = beat.get("theme") or default_theme
            is_dark = theme in ("dark", "dark_editorial")
            base_bg = bg_dark if is_dark else bg_paper

            # Continuous micro-motion camera drift (1.00 -> 1.04) across beat
            drift_zoom = 1.0 + 0.04 * b_prog
            dcw = out_w / drift_zoom
            dch = out_h / drift_zoom
            dx0 = (out_w - dcw) * 0.5
            dy0 = (out_h - dch) * 0.5
            frame_img = base_bg.crop((dx0, dy0, dx0 + dcw, dy0 + dch)).resize(
                (out_w, out_h), Image.Resampling.BILINEAR
            )
            draw = ImageDraw.Draw(frame_img, "RGBA")

            title_color = (247, 239, 226, 255) if is_dark else (38, 27, 20, 255)
            muted_color = (207, 214, 210, 255) if is_dark else (72, 54, 40, 255)
            accent_fill = (217, 134, 67, 255) if is_dark else (181, 82, 51, 255)
            accent_text = (27, 20, 16, 255) if is_dark else (255, 248, 239, 255)

            # Snappy transition offsets
            trans = beat.get("transition", "slide_up_snappy")
            hy_shift = int(round((1.0 - enter) * (-32 if trans == "slide_up_snappy" else 0)))
            hx_shift = int(round((1.0 - enter) * (80 if trans == "wipe_left_fast" else 0)))

            kx = 72 if is_vertical else 108
            ky = 84 if is_vertical else 60
            kicker = str(beat.get("kicker") or beat.get("sub_label") or "CERITA ABAH")
            kfont = get_font(22, bold=True)
            kbb = draw.textbbox((0, 0), kicker, font=kfont)
            kw = (kbb[2] - kbb[0]) + 36
            kh = (kbb[3] - kbb[1]) + 18
            draw.rounded_rectangle(
                [kx + hx_shift, ky + hy_shift, kx + hx_shift + kw, ky + hy_shift + kh],
                radius=22,
                fill=accent_fill,
            )
            draw.text((kx + 18 + hx_shift, ky + 7 + hy_shift), kicker, font=kfont, fill=accent_text)

            hfont = get_font(46 if is_vertical else 52, bold=True)
            headline = str(beat.get("headline") or scene_props.get("visual_props", {}).get("headline") or "")
            _draw_wrapped_text(
                draw,
                (kx + hx_shift, ky + 62 + hy_shift),
                headline,
                hfont,
                title_color,
                max_chars=24 if is_vertical else 46,
            )

            layout_kind = beat.get("layout", "center_callout")

            # 1. Modular elements assembly (center_callout / assembly_attach / hero_drive)
            if beat.get("elements"):
                _render_beat_elements(frame_img, beat, b_elapsed, b_prog, cutout_cache, is_dark)
                draw = ImageDraw.Draw(frame_img, "RGBA")

            # 2. Split Contrast (qualitative comparison without fake percentages)
            elif layout_kind == "split_contrast":
                cols = [beat.get("contrast_left"), beat.get("contrast_right")]
                col_w = (out_w - 144) if is_vertical else 810
                for ci, col in enumerate(cols):
                    if not isinstance(col, dict):
                        continue
                    cx0 = 72 if is_vertical else 108 + ci * (col_w + 84)
                    cy0 = (360 + ci * 560) if is_vertical else 246
                    ch = 510 if is_vertical else 620
                    slide_dx = int(round((1.0 - enter) * (-50 if ci == 0 else 50)))
                    border_col = (53, 102, 89, 255) if ci == 0 else (181, 82, 51, 255)
                    box_bg = (36, 46, 43, 232) if is_dark else (255, 249, 238, 240)
                    draw.rounded_rectangle(
                        [cx0 + slide_dx, cy0, cx0 + col_w + slide_dx, cy0 + ch],
                        radius=28,
                        fill=box_bg,
                        outline=border_col,
                        width=4,
                    )
                    c_title_font = get_font(32 if is_vertical else 34, bold=True)
                    draw.text((cx0 + 36 + slide_dx, cy0 + 24), str(col.get("title", "")), font=c_title_font, fill=border_col if not is_dark else title_color)

                    akey = str(col.get("assetAbsPath") or col.get("asset_id") or "")
                    c_img = cutout_cache.get(akey)
                    item_y = cy0 + 84
                    if c_img is not None:
                        sc = (0.88 if is_vertical else 1.0) + 0.04 * b_prog
                        cw_i = max(20, int(round(c_img.width * sc)))
                        ch_i = max(20, int(round(c_img.height * sc)))
                        scaled_c = c_img.resize((cw_i, ch_i), Image.Resampling.BILINEAR)
                        frame_img.alpha_composite(scaled_c, (cx0 + (col_w - cw_i) // 2 + slide_dx, item_y))
                        draw = ImageDraw.Draw(frame_img, "RGBA")
                        item_y += ch_i + 14

                    ifont = get_font(25 if is_vertical else 27, bold=False)
                    for it in col.get("items") or []:
                        item_y = _draw_wrapped_text(
                            draw,
                            (cx0 + 38 + slide_dx, item_y),
                            f"• {it}",
                            ifont,
                            muted_color,
                            max_chars=44,
                            line_gap=8,
                        )
                        item_y += 6

            # 3. Factual Data Comparison / Process Flow / Spotlight Cutout
            else:
                akey = str(beat.get("assetAbsPath") or beat.get("asset_id") or "")
                cutout = cutout_cache.get(akey)
                if cutout is not None:
                    motion = beat.get("motion", "zoom_in")
                    kb_scale = 0.94 + 0.10 * enter + (0.06 * b_prog if motion == "zoom_in" else 0.03 * b_prog)
                    pan_dx = int(round((0.5 - b_prog) * 28)) if motion == "pan_left" else int(round((b_prog - 0.5) * 28)) if motion == "pan_right" else 0
                    float_dy = int(round(math.sin(t_sec * 2.2) * 7))

                    nw = max(40, int(round(cutout.width * kb_scale)))
                    nh = max(40, int(round(cutout.height * kb_scale)))
                    scaled_cut = cutout.resize((nw, nh), Image.Resampling.BILINEAR)

                    if is_vertical:
                        card_x, card_y, card_w, card_h = (out_w - 460) // 2, 340, 460, 420
                    else:
                        card_x, card_y, card_w, card_h = 108, 258, 540, 540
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
                    frame_img.alpha_composite(scaled_cut, (max(20, ax), max(210, ay)))
                    draw = ImageDraw.Draw(frame_img, "RGBA")

                rx = 72 if is_vertical else 710
                rw = (out_w - 144) if is_vertical else (out_w - rx - 108)

                if layout_kind in ("data_comparison", "split_comparison") and beat.get("bars"):
                    bars = beat["bars"]
                    max_pct = max(1.0, max(float(item["pct"]) for item in bars))
                    lfont = get_font(32, bold=True)
                    ry = 820 if is_vertical else 290
                    for idx, bar in enumerate(bars):
                        bar_prog = _ease_out_cubic(max(0.0, min(1.0, (b_elapsed - idx * 0.25) / 0.8)))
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

                elif layout_kind in ("process_flow", "step_sequence") and beat.get("points"):
                    points = beat["points"]
                    active_i = int(beat.get("active_index", 0))
                    tfont = get_font(30, bold=True)
                    dfont = get_font(24, bold=False)
                    ry = 800 if is_vertical else 264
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
                    kw_text = str(beat.get("keyword") or beat.get("sub_label") or "")
                    note_text = str(beat.get("note") or "")
                    kw_font = get_font(46, bold=True)
                    n_font = get_font(30, bold=False)
                    slide_x = int(round((1.0 - enter) * 45))
                    next_y = _draw_wrapped_text(
                        draw,
                        (rx + slide_x, 810 if is_vertical else 290),
                        kw_text,
                        kw_font,
                        (246, 197, 133, 255) if is_dark else (181, 82, 51, 255),
                        max_chars=24 if is_vertical else 28,
                        line_gap=12,
                    )
                    if note_text:
                        card_y = next_y + 24
                        card_fill = (44, 56, 52, 235) if is_dark else (255, 248, 236, 240)
                        draw.rounded_rectangle(
                            [rx + slide_x, card_y, rx + rw + slide_x, card_y + 220],
                            radius=22,
                            fill=card_fill,
                            outline=(240, 179, 110, 170) if is_dark else (181, 82, 51, 180),
                            width=3,
                        )
                        _draw_wrapped_text(
                            draw,
                            (rx + 32 + slide_x, card_y + 32),
                            note_text,
                            n_font,
                            title_color,
                            max_chars=44,
                            line_gap=10,
                        )

            # Anti-spoiler punchline stamp badge
            if isinstance(beat.get("stamp_badge"), dict):
                _draw_stamp_badge(frame_img, beat["stamp_badge"], t_sec)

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
