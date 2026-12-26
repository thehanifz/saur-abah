#!/usr/bin/env python3
"""Multi-pass Audio-Visual & Subtitle Sync Audit Gate (4-Pass 'Ricek Berulang').

Usage:
  .venv/bin/python scripts/audit_av_sync.py --episode-id ep006_duit_sultan_qris
  .venv/bin/python scripts/audit_av_sync.py --episode-id ep006_duit_sultan_qris --strict --json
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
from pathlib import Path
from typing import Any

EPISODES_DIR = Path(__file__).resolve().parent.parent / "episodes"
SHARED_AUDIO_DIR = Path(__file__).resolve().parent.parent / "assets-shared" / "audio"

STOPWORDS_ID = {
    "yang", "dan", "di", "ke", "dari", "ini", "itu", "mah", "teh", "tehnya", "atu",
    "atuh", "jang", "bah", "abah", "sih", "ya", "aja", "lagi", "bisa", "ada",
    "jadi", "biar", "buat", "sama", "kalau", "karena", "atau", "juga", "tapi",
    "udah", "sudah", "enggak", "gak", "nggak", "bukan", "pas", "nih", "tuh",
    "emang", "kan", "dong", "deh", "pisan", "kayak", "seperti", "untuk", "dengan",
    "kita", "kami", "aku", "kamu", "dia", "mereka", "nya", "pun", "si", "ke",
    "zaman", "dulu", "sekarang", "waktu", "saat", "baru", "lebih", "paling", "tiap",
}


def _strip_tags(text: str) -> str:
    cleaned = re.sub(r"\|[^|]*\|", " ", str(text or ""))
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = re.sub(r"\[[^\]]+\]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _norm_token(raw: str) -> str:
    tok = raw.lower().strip()
    tok = re.sub(r"[^a-z0-9]", "", tok)
    if tok in {"kyuris", "curis", "qris"}:
        return "qris"
    if tok in {"pofkes", "povcast", "pofkas"}:
        return "povcast"
    if tok in {"mousyen", "motion"}:
        return "motion"
    return tok


def _tokenize_norm(text: str) -> list[str]:
    clean = _strip_tags(text)
    tokens: list[str] = []
    for part in clean.split():
        n = _norm_token(part)
        if n:
            tokens.append(n)
    return tokens


def _merge_raw_whisper(raw_words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    merged: list[dict[str, Any]] = []
    join_next = False
    for w in raw_words:
        tok = str(w.get("word") or "").strip()
        if not tok:
            continue
        s_t = float(w.get("startSec") or 0.0)
        e_t = float(w.get("endSec") or 0.0)
        if merged and (tok.startswith("-") or re.match(r"^\.[0-9]", tok) or join_next):
            merged[-1]["word"] += tok
            merged[-1]["endSec"] = max(merged[-1]["endSec"], e_t)
        else:
            merged.append({"word": tok, "startSec": s_t, "endSec": e_t})
        join_next = tok.endswith("-")
    return merged


def _tokens_equivalent(d_tok: str, w_tok: str) -> bool:
    if d_tok == w_tok:
        return True
    d_num = d_tok.removeprefix("rp")
    w_num = w_tok.removeprefix("rp")
    if d_num and d_num == w_num:
        return True
    if d_num.isdigit() and w_num.isdigit() and (d_num in w_num or w_num in d_num):
        return True
    if (d_num.endswith("000") and w_tok == "ribu") or (w_num.endswith("000") and d_tok == "ribu"):
        return True
    if min(len(d_tok), len(w_tok)) >= 4 and (d_tok in w_tok or w_tok in d_tok):
        return True
    return difflib.SequenceMatcher(None, d_tok, w_tok).ratio() >= 0.68


def _compute_token_coverage(disp_tokens: list[str], wh_tokens: list[str]) -> float:
    if not disp_tokens or not wh_tokens:
        return 0.0
    matched = 0
    w_cursor = 0
    n_w = len(wh_tokens)
    for dt in disp_tokens:
        # Look ahead cleanly within monotonic window first, fallback wider
        hit_idx = -1
        for k in range(w_cursor, min(n_w, w_cursor + 7)):
            if _tokens_equivalent(dt, wh_tokens[k]):
                hit_idx = k
                break
        if hit_idx >= 0:
            matched += 1
            w_cursor = hit_idx + 1
        elif any(_tokens_equivalent(dt, wt) for wt in wh_tokens):
            matched += 1
    return matched / max(1, len(disp_tokens))


def _is_legacy_episode_pre_ep007(episode_id: str) -> bool:
    m = re.match(r"^ep0*([0-9]+)(?:_|$)", str(episode_id or "").strip(), re.IGNORECASE)
    return bool(m and int(m.group(1)) <= 6)


def _audit_pass1_tts_and_text(
    manifest: dict[str, Any], errors: list[dict[str, Any]]
) -> None:
    """Pass 1: Validate phonetic spelling, forbidden Gen-Z slang, meta-joke labels, character addressing, and tag hygiene."""
    ep_id = str(manifest.get("episode_id") or "")
    enforce_char_guard = not _is_legacy_episode_pre_ep007(ep_id)
    for sc in manifest.get("scenes", []):
        sid = str(sc.get("scene_id") or "")
        for dlg in sc.get("dialogues", []):
            lid = str(dlg.get("line_id") or "")
            speaker = str(dlg.get("speaker") or "").strip().lower()
            tts_text = str(dlg.get("tts_text") or "")
            disp_text = str(dlg.get("display_text") or dlg.get("text") or "")
            combined_text = f"{tts_text} {disp_text}"

            if enforce_char_guard and re.search(
                r"\bjokes?\s+bapak[- ]?bapak\b", combined_text, re.IGNORECASE
            ):
                errors.append({
                    "pass": 1,
                    "code": "META_JOKE_VALIDATION",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": "Semua speaker (terutama Ujang) dilarang menyebut/memvalidasi 'jokes bapak-bapak'; cukup langsung merespons emosi.",
                })

            if enforce_char_guard and speaker in ("abah", "kakek"):
                if re.search(r"\bKa\b", combined_text) or re.search(
                    r"\bRaka\b", combined_text, re.IGNORECASE
                ):
                    errors.append({
                        "pass": 1,
                        "code": "BAD_ABAH_ADDRESSING",
                        "scene_id": sid,
                        "target_id": lid,
                        "message": "Abah wajib memanggil Cucu dengan 'Jang'; dilarang memakai sapaan 'Ka'/'Raka'.",
                    })
                if re.search(r"\bman[eé]h(?:na)?\b", combined_text, re.IGNORECASE):
                    errors.append({
                        "pass": 1,
                        "code": "ABAH_HARSH_PRONOUN",
                        "scene_id": sid,
                        "target_id": lid,
                        "message": "Abah dilarang memakai kata kasar 'maneh' kepada Ujang/Jang.",
                    })

            if re.search(r"\[[^\]]+\]", disp_text) or "|" in disp_text:
                errors.append({
                    "pass": 1,
                    "code": "DISPLAY_TAG_LEAK",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": f"display_text masih mengandung tag emosi/jeda: '{disp_text[:60]}'",
                })

            if re.search(r"\([^)]*[a-zA-Z]{3,}[^)]*\)", tts_text):
                errors.append({
                    "pass": 1,
                    "code": "TTS_PAREN_LABEL",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": f"tts_text mengandung label (...) non-resmi: '{tts_text[:60]}'",
                })

            for slang in ("literally", "jujurly"):
                if re.search(rf"\b{slang}\b", f"{tts_text} {disp_text}", re.IGNORECASE):
                    errors.append({
                        "pass": 1,
                        "code": "FORBIDDEN_SLANG",
                        "scene_id": sid,
                        "target_id": lid,
                        "message": f"Istilah dilarang '{slang}' ditemukan.",
                    })

            if re.search(r"\bqris\b", tts_text, re.IGNORECASE):
                errors.append({
                    "pass": 1,
                    "code": "BAD_PHONETIC_QRIS",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": "Ganti 'QRIS' menjadi 'kyuris' di tts_text agar pelafalan TTS benar.",
                })

            if re.search(r"\b(p-?o-?v\s*-?\s*cast|povcast)\b", tts_text, re.IGNORECASE) or re.search(
                r"\bpofkes\s+motion\b", tts_text, re.IGNORECASE
            ):
                errors.append({
                    "pass": 1,
                    "code": "BAD_PHONETIC_POVCAST",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": "Ganti penulisan brand menjadi 'pofkes mousyen' di tts_text.",
                })


def _audit_pass2_subtitles_and_whisper(
    timings: dict[str, Any],
    word_timings: dict[str, Any],
    errors: list[dict[str, Any]],
) -> None:
    """Pass 2: Validate scene timings sums, min durations, Whisper coverage & clean line boundaries."""
    scenes_map = timings.get("scenes") or {}
    has_wt = bool(word_timings)

    for sid, st in scenes_map.items():
        dur = float(st.get("duration_sec") or 0.0)
        lines = st.get("lines") or []
        sum_lines = sum(float(l.get("duration_sec") or 0.0) for l in lines)
        if lines and abs(sum_lines - dur) > 0.2:
            errors.append({
                "pass": 2,
                "code": "SCENE_DURATION_MISMATCH",
                "scene_id": sid,
                "target_id": sid,
                "message": f"Total durasi baris ({sum_lines:.2f}s) != scene duration ({dur:.2f}s).",
            })

        prev_last_abs_start: float | None = None
        prev_last_abs_end: float | None = None
        prev_last_word: str = ""
        for l in lines:
            lid = str(l.get("line_id") or "")
            l_start = float(l.get("start_sec") or 0.0)
            l_dur = float(l.get("duration_sec") or 0.0)
            disp = str(l.get("display_text") or l.get("text") or l.get("tts_text") or "")
            disp_tokens = _tokenize_norm(disp)

            if l_dur < 1.2 or (len(disp_tokens) >= 5 and l_dur < 2.0):
                errors.append({
                    "pass": 2,
                    "code": "SHORT_DIALOGUE_LINE",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": f"Baris terlalu pendek ({l_dur:.2f}s untuk {len(disp_tokens)} kata).",
                })

            if not has_wt:
                continue

            raw_w = word_timings.get(lid) or l.get("words") or []
            merged = _merge_raw_whisper(raw_w)
            if not merged:
                errors.append({
                    "pass": 2,
                    "code": "MISSING_WORD_TIMINGS",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": "word_timings kosong untuk baris ini.",
                })
                continue

            wh_tokens = [_norm_token(w["word"]) for w in merged if _norm_token(w["word"])]
            cov = _compute_token_coverage(disp_tokens, wh_tokens)
            if cov < 0.72:
                errors.append({
                    "pass": 2,
                    "code": "LOW_WHISPER_COVERAGE",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": f"Cakupan kata Whisper hanya {cov:.0%} (< 72%).",
                })

            first_abs_start = round(l_start + float(merged[0]["startSec"]), 3)
            first_word = _norm_token(merged[0]["word"])
            is_clipped_dup = (
                prev_last_abs_end is not None
                and first_word == prev_last_word
                and prev_last_abs_end >= l_start - 0.05
                and float(merged[0]["startSec"]) <= 0.02
            )
            if prev_last_abs_start is not None and (
                (abs(first_abs_start - prev_last_abs_start) <= 0.025 and first_word == prev_last_word)
                or is_clipped_dup
            ):
                errors.append({
                    "pass": 2,
                    "code": "BOUNDARY_WORD_DUPLICATE",
                    "scene_id": sid,
                    "target_id": lid,
                    "message": f"Kata batas '{merged[0]['word']}' ganda pada {first_abs_start:.2f}s.",
                })
            prev_last_abs_start = round(l_start + float(merged[-1]["startSec"]), 3)
            prev_last_abs_end = round(l_start + float(merged[-1]["endSec"]), 3)
            prev_last_word = _norm_token(merged[-1]["word"])


def _build_scene_spoken_words(
    scene_timing: dict[str, Any], word_timings: dict[str, Any]
) -> list[dict[str, Any]]:
    spoken: list[dict[str, Any]] = []
    for l in scene_timing.get("lines") or []:
        lid = str(l.get("line_id") or "")
        l_start = float(l.get("start_sec") or 0.0)
        speaker = str(l.get("speaker") or "")
        raw_w = word_timings.get(lid) or l.get("words") or []
        for w in _merge_raw_whisper(raw_w):
            n = _norm_token(w["word"])
            if n:
                spoken.append({
                    "tok": n,
                    "t": round(l_start + float(w["startSec"]), 3),
                    "t_end": round(l_start + float(w["endSec"]), 3),
                    "line_id": lid,
                    "speaker": speaker,
                })
    return spoken


def _find_phrase_time_near(
    phrase: str,
    spoken: list[dict[str, Any]],
    win_start: float,
    win_end: float,
) -> float | None:
    kw_tokens = _tokenize_norm(phrase)
    if not kw_tokens or not spoken:
        return None

    hits: list[float] = []
    for i in range(len(spoken)):
        # Match multi-word sequence first
        ok = True
        for k, kt in enumerate(kw_tokens):
            if i + k >= len(spoken) or not _tokens_equivalent(kt, spoken[i + k]["tok"]):
                ok = False
                break
        if ok:
            hits.append(float(spoken[i]["t"]))

    if not hits:
        # Try matching strongest single content token from phrase
        content = [t for t in kw_tokens if len(t) >= 3 and t not in STOPWORDS_ID] or kw_tokens
        for s in spoken:
            if any(_tokens_equivalent(ct, s["tok"]) for ct in content):
                hits.append(float(s["t"]))

    if not hits:
        return None

    in_win = [h for h in hits if win_start - 0.5 <= h <= win_end + 10.0]
    pool = in_win if in_win else hits
    # Return closest hit to win_start inside window (preferring hit >= win_start - 0.5)
    after = [h for h in pool if h >= win_start - 0.5]
    return after[0] if after else pool[-1]


def _extract_beat_fallback_keywords(beat: dict[str, Any]) -> list[str]:
    candidates: list[str] = []
    headline = str(beat.get("headline") or "")
    for tok in _tokenize_norm(headline):
        if len(tok) >= 3 and tok not in STOPWORDS_ID:
            candidates.append(tok)
    for el in beat.get("elements") or []:
        aid = str(el.get("asset_id") or "")
        for part in aid.split("_"):
            n = _norm_token(part)
            if len(n) >= 4 and n not in STOPWORDS_ID and n not in candidates:
                candidates.append(n)
    return candidates


def _has_shared_sfx(sfx_id: str) -> bool:
    clean = str(sfx_id or "").strip()
    if not clean:
        return True
    return any((SHARED_AUDIO_DIR / f"{clean}.{ext}").is_file() for ext in ("wav", "mp3"))


def _audit_pass3_visual_beats_sync(
    manifest: dict[str, Any],
    timings: dict[str, Any],
    word_timings: dict[str, Any],
    max_lead_sec: float,
    max_trigger_lead_sec: float,
    errors: list[dict[str, Any]],
) -> None:
    """Pass 3: Verify SFX asset existence, beat timeline continuity, <=1.5s lead-time, triggers & cutbacks."""
    scenes_timing = timings.get("scenes") or {}
    has_wt = bool(word_timings)

    for sc in manifest.get("scenes", []):
        sid = str(sc.get("scene_id") or "")
        sfx_in = str(sc.get("sfx_in") or "").strip()
        if sfx_in and not _has_shared_sfx(sfx_in):
            errors.append({
                "pass": 3,
                "code": "MISSING_SFX_ASSET",
                "scene_id": sid,
                "target_id": sid,
                "message": f"sfx_in '{sfx_in}' tidak ditemukan di assets-shared/audio/.",
            })
        for idx_s, b_s in enumerate(sc.get("beats") or []):
            bsfx = str(b_s.get("sfx") or "").strip()
            if bsfx and not _has_shared_sfx(bsfx):
                bid_s = str(b_s.get("beat_id") or f"b{idx_s+1:02d}")
                errors.append({
                    "pass": 3,
                    "code": "MISSING_SFX_ASSET",
                    "scene_id": sid,
                    "target_id": bid_s,
                    "message": f"sfx '{bsfx}' tidak ditemukan di assets-shared/audio/.",
                })
        if sc.get("type") != "motion_graphic":
            continue
        st = scenes_timing.get(sid)
        if not st:
            continue
        dur = float(st.get("duration_sec") or 0.0)
        beats = sc.get("beats") or []
        if not beats:
            continue

        # Continuity & editorial_card validation
        first_s = float(beats[0].get("start_sec") or 0.0)
        last_e = float(beats[-1].get("end_sec") or 0.0)
        if first_s > 0.1 or abs(last_e - dur) > 0.25:
            errors.append({
                "pass": 3,
                "code": "BEAT_SPAN_INCOMPLETE",
                "scene_id": sid,
                "target_id": sid,
                "message": f"Beat range [{first_s:.2f}..{last_e:.2f}] tidak menutup scene [{dur:.2f}s].",
            })

        prev_e = 0.0
        spoken = _build_scene_spoken_words(st, word_timings) if has_wt else []
        lines = st.get("lines") or []

        for idx, b in enumerate(beats):
            bid = str(b.get("beat_id") or f"b{idx+1:02d}")
            bs = float(b.get("start_sec") or 0.0)
            be = float(b.get("end_sec") or 0.0)
            bdur = be - bs
            layout = str(b.get("layout") or "")

            if idx > 0 and abs(bs - prev_e) > 0.15:
                errors.append({
                    "pass": 3,
                    "code": "BEAT_TIMELINE_GAP",
                    "scene_id": sid,
                    "target_id": bid,
                    "message": f"Celah/tumpang tindih beat {prev_e:.2f}s -> {bs:.2f}s.",
                })
            prev_e = be

            if bdur < 1.99 or bdur > 5.51:
                errors.append({
                    "pass": 3,
                    "code": "BEAT_DURATION_OUT_OF_RANGE",
                    "scene_id": sid,
                    "target_id": bid,
                    "message": f"Durasi beat {bdur:.2f}s di luar rentang wajib 2.0-5.5s.",
                })

            if layout == "editorial_card" and b.get("render_mode") != "3d" and not b.get("card_points"):
                errors.append({
                    "pass": 3,
                    "code": "EMPTY_EDITORIAL_CARD",
                    "scene_id": sid,
                    "target_id": bid,
                    "message": "Layout editorial_card wajib memiliki card_points[] non-kosong.",
                })

            # Speaker consistency on studio_cutback when cutback_speaker is specified
            if layout == "studio_cutback":
                cb_sp = str(b.get("cutback_speaker") or "").strip().lower()
                if cb_sp in {"abah", "cucu"} and lines:
                    mid_t = min(be - 0.1, bs + 0.5)
                    active_line = next(
                        (l for l in lines if float(l["start_sec"]) <= mid_t <= float(l["end_sec"])),
                        None,
                    )
                    if active_line and str(active_line.get("speaker") or "").lower() != cb_sp:
                        errors.append({
                            "pass": 3,
                            "code": "CUTBACK_SPEAKER_MISMATCH",
                            "scene_id": sid,
                            "target_id": bid,
                            "message": (
                                f"studio_cutback menyorot '{cb_sp}' tapi pembicara aktif "
                                f"pada {mid_t:.2f}s adalah '{active_line.get('speaker')}'."
                            ),
                        })
                continue

            if not spoken:
                continue

            # Primary visual lead-time check (<= max_lead_sec before spoken keyword)
            explicit_kw = b.get("sync_keyword") or b.get("highlight_word")
            if explicit_kw:
                t_spoken = _find_phrase_time_near(str(explicit_kw), spoken, bs, be)
                if t_spoken is None:
                    errors.append({
                        "pass": 3,
                        "code": "UNMATCHED_SYNC_KEYWORD",
                        "scene_id": sid,
                        "target_id": bid,
                        "message": f"Keyword '{explicit_kw}' tidak ditemukan di word_timings scene.",
                    })
                elif t_spoken - bs > max_lead_sec:
                    errors.append({
                        "pass": 3,
                        "code": "EARLY_VISUAL_LEAD",
                        "scene_id": sid,
                        "target_id": bid,
                        "message": (
                            f"Visual terlalu cepat: beat mulai {bs:.2f}s mendahului kata "
                            f"'{explicit_kw}' ({t_spoken:.2f}s) sebesar {t_spoken - bs:.2f}s > {max_lead_sec:.2f}s."
                        ),
                    })
            else:
                fb_kws = _extract_beat_fallback_keywords(b)
                fb_hits = [
                    t
                    for kw in fb_kws
                    for t in [_find_phrase_time_near(kw, spoken, bs, be)]
                    if t is not None and bs - 0.5 <= t <= be + 10.0
                ]
                if fb_hits:
                    earliest = min(fb_hits)
                    if earliest - bs > max_lead_sec:
                        errors.append({
                            "pass": 3,
                            "code": "EARLY_VISUAL_LEAD",
                            "scene_id": sid,
                            "target_id": bid,
                            "message": (
                                f"Visual terlalu cepat: beat mulai {bs:.2f}s mendahului topik "
                                f"({earliest:.2f}s) sebesar {earliest - bs:.2f}s > {max_lead_sec:.2f}s."
                            ),
                        })

            # Sub-trigger locks: highlight_at_sec, stamp_badge.appear_at_sec, action_fx.trigger_sec
            hl_word = b.get("highlight_word")
            hl_at = b.get("highlight_at_sec")
            if hl_word and hl_at is not None:
                hl_at_f = float(hl_at)
                if hl_at_f < bs - 0.01 or hl_at_f > be + 0.01:
                    errors.append({
                        "pass": 3,
                        "code": "TRIGGER_OUT_OF_BEAT",
                        "scene_id": sid,
                        "target_id": bid,
                        "message": f"highlight_at_sec ({hl_at_f:.2f}s) di luar beat [{bs:.2f}..{be:.2f}].",
                    })
                t_hl = _find_phrase_time_near(str(hl_word), spoken, bs, be)
                if t_hl is not None and hl_at_f < t_hl - max_trigger_lead_sec:
                    errors.append({
                        "pass": 3,
                        "code": "EARLY_HIGHLIGHT_TRIGGER",
                        "scene_id": sid,
                        "target_id": bid,
                        "message": (
                            f"highlight_at_sec ({hl_at_f:.2f}s) muncul sebelum kata '{hl_word}' "
                            f"({t_hl:.2f}s) > batas {max_trigger_lead_sec:.2f}s."
                        ),
                    })

            badge = b.get("stamp_badge")
            if isinstance(badge, dict) and badge.get("appear_at_sec") is not None:
                app_s = float(badge["appear_at_sec"])
                if app_s < bs - 0.01 or app_s > be + 0.01:
                    errors.append({
                        "pass": 3,
                        "code": "TRIGGER_OUT_OF_BEAT",
                        "scene_id": sid,
                        "target_id": bid,
                        "message": f"stamp_badge.appear_at_sec ({app_s:.2f}s) di luar beat [{bs:.2f}..{be:.2f}].",
                    })
                badge_kw = badge.get("sync_keyword") or badge.get("text") or ""
                t_badge = _find_phrase_time_near(str(badge_kw), spoken, bs, be)
                if t_badge is not None and app_s < t_badge - max_trigger_lead_sec:
                    errors.append({
                        "pass": 3,
                        "code": "EARLY_STAMP_SPOILER",
                        "scene_id": sid,
                        "target_id": bid,
                        "message": (
                            f"stamp_badge '{badge.get('text')}' muncul ({app_s:.2f}s) "
                            f"sebelum terucap ({t_badge:.2f}s)."
                        ),
                    })

            afx = b.get("action_fx")
            if isinstance(afx, dict) and afx.get("trigger_sec") is not None:
                trig_s = float(afx["trigger_sec"])
                if trig_s < bs - 0.01 or trig_s > be + 0.01:
                    errors.append({
                        "pass": 3,
                        "code": "TRIGGER_OUT_OF_BEAT",
                        "scene_id": sid,
                        "target_id": bid,
                        "message": f"action_fx.trigger_sec ({trig_s:.2f}s) di luar beat [{bs:.2f}..{be:.2f}].",
                    })
                afx_kw = afx.get("sync_keyword") or b.get("sync_keyword") or ""
                if afx_kw:
                    t_afx = _find_phrase_time_near(str(afx_kw), spoken, bs, be)
                    if t_afx is not None and trig_s < t_afx - max_trigger_lead_sec:
                        errors.append({
                            "pass": 3,
                            "code": "EARLY_ACTION_FX",
                            "scene_id": sid,
                            "target_id": bid,
                            "message": (
                                f"action_fx.trigger_sec ({trig_s:.2f}s) mendahului kata '{afx_kw}' "
                                f"({t_afx:.2f}s)."
                            ),
                        })


def audit_episode_av_sync(
    ep_dir: Path,
    max_lead_sec: float = 1.5,
    max_trigger_lead_sec: float = 0.25,
) -> dict[str, Any]:
    """Run all 4 audit passes (Pass 4 summarizes iterative zero-issue gate) on an episode dir."""
    manifest_path = ep_dir / "episode_manifest.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Manifest tidak ditemukan: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    timings_path = ep_dir / "timings.json"
    timings = (
        json.loads(timings_path.read_text(encoding="utf-8"))
        if timings_path.is_file()
        else {}
    )
    wt_path = ep_dir / "word_timings.json"
    word_timings = (
        json.loads(wt_path.read_text(encoding="utf-8")) if wt_path.is_file() else {}
    )

    errors: list[dict[str, Any]] = []
    _audit_pass1_tts_and_text(manifest, errors)
    if timings:
        _audit_pass2_subtitles_and_whisper(timings, word_timings, errors)
        _audit_pass3_visual_beats_sync(
            manifest,
            timings,
            word_timings,
            max_lead_sec=max_lead_sec,
            max_trigger_lead_sec=max_trigger_lead_sec,
            errors=errors,
        )

    pass_counts = {
        "pass1": sum(1 for e in errors if e["pass"] == 1),
        "pass2": sum(1 for e in errors if e["pass"] == 2),
        "pass3": sum(1 for e in errors if e["pass"] == 3),
    }
    return {
        "episode_id": str(manifest.get("episode_id") or ep_dir.name),
        "passed": len(errors) == 0,
        "error_count": len(errors),
        "pass_counts": pass_counts,
        "errors": errors,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="4-Pass A/V & Subtitle Sync Audit Gate")
    parser.add_argument("--episode-id", required=True)
    parser.add_argument("--max-lead-sec", type=float, default=1.5)
    parser.add_argument("--max-trigger-lead-sec", type=float, default=0.25)
    parser.add_argument("--strict", action="store_true", help="Exit 2 on any audit error")
    parser.add_argument("--json", action="store_true", help="Output JSON report")
    args = parser.parse_args()

    ep_dir = EPISODES_DIR / args.episode_id
    report = audit_episode_av_sync(
        ep_dir,
        max_lead_sec=args.max_lead_sec,
        max_trigger_lead_sec=args.max_trigger_lead_sec,
    )

    if args.json:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    else:
        status = "PASS" if report["passed"] else "FAIL"
        print(
            f"[SYNC-AUDIT:{status}] {report['episode_id']} | total={report['error_count']} "
            f"(P1={report['pass_counts']['pass1']}, P2={report['pass_counts']['pass2']}, "
            f"P3={report['pass_counts']['pass3']})"
        )
        for err in report["errors"]:
            print(
                f"  [P{err['pass']}:{err['code']}] {err['scene_id']}/{err['target_id']}: {err['message']}"
            )

    if args.strict and not report["passed"]:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
