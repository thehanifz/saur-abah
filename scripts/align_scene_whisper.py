#!/usr/bin/env python3
"""Align multi-line dialogue transcripts against whole-scene faster-whisper word timestamps."""

from __future__ import annotations

import difflib
import json
import re
import unicodedata
import wave
from pathlib import Path
from typing import Any

from pipeline_common import EpisodeManifest, clean_subtitle_text, get_display_text, get_tts_text


def _normalize_token(word: str) -> str:
    ascii_str = unicodedata.normalize("NFKD", word).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]", "", ascii_str.lower())


def _tokenize_spoken_text(text: str) -> list[str]:
    cleaned = clean_subtitle_text(text)
    cleaned = cleaned.replace("-", " ")
    out: list[str] = []
    for raw in cleaned.split():
        tok = _normalize_token(raw)
        if tok:
            out.append(tok)
    return out


def probe_wav_duration_sec(wav_path: Path) -> float:
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        if frames <= 0 or rate <= 0:
            raise ValueError(f"File WAV kosong atau korup: {wav_path}")
        return round(frames / float(rate), 4)


def align_scene_lines_from_whisper(
    lines: list[dict[str, Any]],
    whisper_words: list[dict[str, Any]],
    wav_duration_sec: float,
) -> tuple[list[dict[str, Any]], dict[str, list[dict[str, Any]]]]:
    """Map ordered dialogue lines onto whole-scene Whisper word timestamps cleanly."""
    if not lines:
        return [], {}

    exp_tokens: list[str] = []
    line_token_ranges: list[tuple[int, int]] = []
    for line in lines:
        src_txt = str(line.get("tts_text") or line.get("display_text") or line.get("text") or "")
        toks = _tokenize_spoken_text(src_txt)
        start_idx = len(exp_tokens)
        exp_tokens.extend(toks)
        line_token_ranges.append((start_idx, len(exp_tokens)))

    wh_tokens: list[str] = []
    wh_clean_items: list[dict[str, Any]] = []
    for w in whisper_words:
        tok = _normalize_token(str(w.get("word", "")))
        if not tok:
            continue
        wh_tokens.append(tok)
        wh_clean_items.append(
            {
                "word": str(w.get("word", "")).strip(),
                "startSec": float(w.get("startSec", 0.0)),
                "endSec": float(w.get("endSec", float(w.get("startSec", 0.0)) + 0.15)),
            }
        )

    # Pair expected tokens -> Whisper token index using monotonic SequenceMatcher blocks
    exp_to_wh: dict[int, int] = {}
    if exp_tokens and wh_tokens:
        sm = difflib.SequenceMatcher(None, exp_tokens, wh_tokens, autojunk=False)
        for block in sm.get_matching_blocks():
            for offset in range(block.size):
                exp_to_wh[block.a + offset] = block.b + offset

    # Determine raw [speech_start, speech_end] bounds per dialogue line from matched anchors
    n_lines = len(lines)
    raw_spans: list[tuple[float | None, float | None]] = []
    for l_idx, (t_start, t_end) in enumerate(line_token_ranges):
        matched_wh_idxs = [exp_to_wh[ti] for ti in range(t_start, t_end) if ti in exp_to_wh]
        if matched_wh_idxs:
            first_wh = wh_clean_items[matched_wh_idxs[0]]
            last_wh = wh_clean_items[matched_wh_idxs[-1]]
            raw_spans.append((first_wh["startSec"], max(first_wh["endSec"], last_wh["endSec"])))
        else:
            raw_spans.append((None, None))

    # Fill missing anchor spans proportionally & build seamless monotonic [start_sec, end_sec]
    char_weights = [
        max(1, len(clean_subtitle_text(str(l.get("display_text") or l.get("tts_text") or l.get("text") or ""))))
        for l in lines
    ]

    # Precompute cumulative character proportions as anchor fallback
    total_chars = float(sum(char_weights))
    cum_start: list[float] = []
    cum_end: list[float] = []
    c_acc = 0.0
    for cw in char_weights:
        cum_start.append(round((c_acc / total_chars) * wav_duration_sec, 4))
        c_acc += cw
        cum_end.append(round((c_acc / total_chars) * wav_duration_sec, 4))

    est_starts: list[float] = []
    est_ends: list[float] = []
    for idx in range(n_lines):
        sp_s, sp_e = raw_spans[idx]
        est_starts.append(sp_s if sp_s is not None else cum_start[idx])
        est_ends.append(sp_e if sp_e is not None else cum_end[idx])

    # Place clean cut boundaries at pauses between consecutive lines
    boundaries: list[float] = [0.0]
    for idx in range(n_lines - 1):
        prev_end = est_ends[idx]
        next_start = est_starts[idx + 1]
        if raw_spans[idx][1] is not None and raw_spans[idx + 1][0] is not None and next_start >= prev_end:
            cut = 0.5 * (prev_end + next_start)
        elif raw_spans[idx][1] is not None:
            cut = prev_end + 0.12
        elif raw_spans[idx + 1][0] is not None:
            cut = next_start - 0.12
        else:
            cut = cum_end[idx]
        # Keep monotonic spacing
        min_allowed = boundaries[-1] + 0.45
        max_allowed = max(min_allowed, wav_duration_sec - 0.45 * (n_lines - 1 - idx))
        cut = max(min_allowed, min(max_allowed, cut))
        boundaries.append(round(cut, 4))
    boundaries.append(round(wav_duration_sec, 4))

    updated_lines: list[dict[str, Any]] = []
    per_line_words: dict[str, list[dict[str, Any]]] = {}

    for idx, orig in enumerate(lines):
        s_sec = boundaries[idx]
        e_sec = boundaries[idx + 1]
        line_words: list[dict[str, Any]] = []
        for w in wh_clean_items:
            w_mid = 0.5 * (w["startSec"] + w["endSec"])
            if s_sec - 0.05 <= w_mid <= e_sec + 0.05:
                rel_start = round(max(0.0, w["startSec"] - s_sec), 4)
                rel_end = round(max(rel_start + 0.04, min(e_sec - s_sec, w["endSec"] - s_sec)), 4)
                if w["word"]:
                    line_words.append(
                        {
                            "word": w["word"],
                            "startSec": rel_start,
                            "endSec": rel_end,
                        }
                    )

        copied = dict(orig)
        copied["start_sec"] = s_sec
        copied["end_sec"] = e_sec
        copied["duration_sec"] = round(max(0.2, e_sec - s_sec), 4)
        copied["audio_offset_sec"] = s_sec
        copied["play_audio"] = idx == 0
        copied["words"] = line_words
        if orig.get("tts_text"):
            copied["tts_text"] = get_tts_text(orig)
        if orig.get("display_text") or orig.get("text"):
            copied["display_text"] = get_display_text(orig)
        updated_lines.append(copied)
        per_line_words[str(orig["line_id"])] = line_words

    return updated_lines, per_line_words


def realign_episode_from_scene_whisper(
    ep_dir: Path,
    raw_word_timings: dict[str, list[dict[str, Any]]],
    manifest: EpisodeManifest,
) -> dict[str, Any]:
    """Rewrite timings.json & word_timings.json after whole-scene faster-whisper extraction."""
    timings_path = ep_dir / "timings.json"
    timings = json.loads(timings_path.read_text(encoding="utf-8"))
    per_line_word_timings: dict[str, list[dict[str, Any]]] = {
        k: v for k, v in raw_word_timings.items() if not str(k).startswith("__scene_")
    }

    aligned_scenes = 0
    total_duration_sec = 0.0

    for scene in manifest.scenes:
        sid = scene.scene_id
        t_scene = timings.get("scenes", {}).get(sid)
        if not t_scene or not t_scene.get("lines"):
            continue
        lines = t_scene["lines"]
        scene_key = f"__scene_{sid}"
        unique_wavs = {str(l.get("wav_file", "")) for l in lines if l.get("wav_file")}

        if scene_key in raw_word_timings and len(unique_wavs) == 1:
            wav_rel = next(iter(unique_wavs))
            wav_abs = ep_dir / wav_rel
            wav_dur = probe_wav_duration_sec(wav_abs) if wav_abs.is_file() else float(t_scene.get("duration_sec") or 0.0)
            new_lines, scene_line_words = align_scene_lines_from_whisper(
                lines, raw_word_timings[scene_key], wav_dur
            )
            t_scene["lines"] = new_lines
            t_scene["duration_sec"] = round(wav_dur, 4)
            per_line_word_timings.update(scene_line_words)
            aligned_scenes += 1
        elif len(unique_wavs) == 1 and len(lines) > 1:
            # Ensure play_audio is deduplicated even if Whisper wasn't present on that scene
            for i, line in enumerate(lines):
                line["play_audio"] = i == 0

        total_duration_sec += float(t_scene.get("duration_sec") or 0.0)

    timings["timings_estimated"] = False
    timings["total_duration_sec"] = round(total_duration_sec, 4)
    timings_path.write_text(
        json.dumps(timings, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    word_timings_path = ep_dir / "word_timings.json"
    word_timings_path.write_text(
        json.dumps(per_line_word_timings, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return {
        "aligned_scenes": aligned_scenes,
        "total_duration_sec": round(total_duration_sec, 4),
        "word_timings_lines": len(per_line_word_timings),
    }
