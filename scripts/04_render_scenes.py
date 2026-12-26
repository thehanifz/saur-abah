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
    effective_beat_layout,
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
        ASSETS_SHARED_DIR / "objects" / f"{asset_id}.png",
        ASSETS_SHARED_DIR / "objects" / f"{asset_id}.svg",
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


def slice_visemes_for_window(
    mouth_cues: list[dict[str, Any]],
    start_sec: float,
    end_sec: float,
) -> list[dict[str, Any]]:
    """Slice Rhubarb mouthCues to [start_sec, end_sec] and shift timestamps relative to 0.0."""
    dur = max(0.05, end_sec - start_sec)
    sliced: list[dict[str, Any]] = []
    for cue in mouth_cues:
        c_start = float(cue.get("start", 0.0))
        c_end = float(cue.get("end", 0.0))
        if c_end <= start_sec or c_start >= end_sec:
            continue
        rel_s = round(max(0.0, c_start - start_sec), 3)
        rel_e = round(min(dur, c_end - start_sec), 3)
        if rel_e > rel_s:
            sliced.append(
                {
                    "start": rel_s,
                    "end": rel_e,
                    "value": cue.get("value", "X"),
                }
            )
    return sliced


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


def _realign_beats_to_segments(
    beats: list[dict[str, Any]],
    segments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Anchor beat windows onto actual dialogue line timings when manifest grid drifted."""
    if not beats or not segments:
        return [dict(b) for b in beats]

    seg_by_id = {str(s["line_id"]): s for s in segments if s.get("line_id")}
    scene_dur = max(float(s.get("endSec") or 0.0) for s in segments)
    last_beat_end = max(float(b.get("end_sec") or 0.0) for b in beats)

    has_mismatch = scene_dur > 0 and last_beat_end < scene_dur - 2.0
    matched_count = 0
    for b in beats:
        lid = str(b.get("line_id") or "")
        if lid in seg_by_id:
            matched_count += 1
            seg = seg_by_id[lid]
            mid = 0.5 * (float(b.get("start_sec") or 0.0) + float(b.get("end_sec") or 0.0))
            if mid < float(seg["startSec"]) - 0.5 or mid > float(seg["endSec"]) + 0.5:
                has_mismatch = True

    if matched_count == 0 or not has_mismatch:
        return [dict(b) for b in beats]

    out = [dict(b) for b in beats]
    n = len(out)
    i = 0
    while i < n:
        lid = str(out[i].get("line_id") or "")
        j = i + 1
        while j < n and str(out[j].get("line_id") or "") == lid:
            j += 1
        seg = seg_by_id.get(lid)
        if seg is not None:
            g_start = float(seg["startSec"]) if i > 0 else 0.0
            g_end = scene_dur if j == n else float(seg["endSec"])
            span = max(0.5, g_end - g_start)
            cnt = j - i
            step = span / cnt
            for k in range(cnt):
                out[i + k]["start_sec"] = round(g_start + k * step, 3)
                out[i + k]["end_sec"] = round(g_end if k == cnt - 1 else g_start + (k + 1) * step, 3)
        i = j

    # Ensure strictly monotonic contiguous boundaries from 0.0 to scene_dur
    out[0]["start_sec"] = 0.0
    for idx in range(1, n):
        out[idx]["start_sec"] = out[idx - 1]["end_sec"]
        if float(out[idx]["end_sec"]) <= float(out[idx]["start_sec"]):
            out[idx]["end_sec"] = round(float(out[idx]["start_sec"]) + 2.0, 3)
    out[-1]["end_sec"] = round(max(scene_dur, float(out[-1]["start_sec"]) + 0.5), 3)
    return out


def _sync_beats_with_speech(
    beats: list[dict[str, Any]],
    segments: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Align beats to dialogue line spans & ensure sync_keyword assets wait for speech."""
    synced: list[dict[str, Any]] = _realign_beats_to_segments(beats, segments)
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
        fx = beat.get("action_fx")
        if isinstance(fx, dict):
            fxc = dict(fx)
            if fxc.get("trigger_sec") is None:
                if fxc.get("sync_keyword"):
                    fx_kw_t = find_keyword_speech_time(
                        fxc.get("sync_keyword"), segments, beat.get("line_id")
                    )
                    if fx_kw_t is not None and fx_kw_t < b_end - 0.2:
                        fxc["trigger_sec"] = round(max(b_start, fx_kw_t), 3)
                if fxc.get("trigger_sec") is None:
                    fxc["trigger_sec"] = round(b_start + 0.35, 3)
            beat["action_fx"] = fxc
    return synced


TRANSITION_SFX_MAP: dict[str, str] = {
    "paper_wipe": "paper_flip",
    "zoom_through": "whoosh_soft",
    "card_flip_slide": "card_snap",
    "iris_ink": "brush_ink",
    "curtain_split": "whoosh_curtain",
    "slide_up_snappy": "pop_wood",
    "pop_snap": "pop_wood",
    "wipe_left_fast": "paper_flip",
}

ACTION_FX_SFX_MAP: dict[str, str] = {
    "coin_drop": "coin_clink",
    "cross_out": "marker_cross",
    "draw_circle": "marker_circle",
    "signal_cut": "glitch_cut",
    "rain_drops": "brush_ink",
    "highlight_arrow": "marker_swipe",
    "highlighter_swipe": "marker_swipe",
}


def _populate_beat_sfx_events(
    beats: list[dict[str, Any]],
    has_scene_sfx_in: bool,
    *,
    stage_dir: Path | None = None,
) -> list[dict[str, Any]]:
    """Populate priority-filtered sfxEvents[] per beat (1.2s cooldown anti-clutter)."""
    candidates: list[dict[str, Any]] = []

    def _add(beat_idx: int, sfx_id: str | None, at_sec: float, volume: float, prio: int, kind: str) -> None:
        if not sfx_id:
            return
        src = resolve_sfx(str(sfx_id))
        if not src:
            return
        pub_path = None
        if stage_dir is not None:
            sdst = stage_dir / src.name
            if not sdst.exists():
                shutil.copy2(src, sdst)
            pub_path = f"scene_media/{sdst.name}"
        candidates.append({
            "beat_idx": beat_idx,
            "sfx_id": str(sfx_id),
            "sfxAbsPath": str(src),
            "sfxPublicPath": pub_path or "",
            "at_sec": round(max(0.0, float(at_sec)), 3),
            "volume": volume,
            "priority": prio,
            "kind": kind,
        })

    for b_idx, b in enumerate(beats):
        b["sfxEvents"] = []
        b_start = float(b.get("start_sec") or 0.0)
        if b.get("sfx"):
            _add(b_idx, b.get("sfx"), b_start, 0.18, 2, "custom")
        elif b.get("layout") != "studio_cutback" and b_start > 0.25:
            tr_sfx = TRANSITION_SFX_MAP.get(str(b.get("transition") or ""))
            if tr_sfx:
                _add(b_idx, tr_sfx, b_start, 0.14, 1, "transition")
        if b.get("highlight_word") and b.get("highlight_at_sec") is not None:
            _add(b_idx, "marker_swipe", float(b["highlight_at_sec"]), 0.18, 2, "highlight")
        fx = b.get("action_fx")
        if isinstance(fx, dict) and fx.get("trigger_sec") is not None:
            fx_sfx = ACTION_FX_SFX_MAP.get(str(fx.get("type") or ""), "pop_wood")
            _add(b_idx, fx_sfx, float(fx["trigger_sec"]), 0.22, 3, "action")
        badge = b.get("stamp_badge")
        if isinstance(badge, dict) and badge.get("appear_at_sec") is not None:
            _add(b_idx, "stamp_thud", float(badge["appear_at_sec"]), 0.20, 3, "stamp")

    candidates.sort(key=lambda c: (c["at_sec"], -c["priority"]))

    min_gap = 1.2
    accepted: list[dict[str, Any]] = []
    for cand in candidates:
        if has_scene_sfx_in and cand["at_sec"] < min_gap:
            continue
        if accepted and cand["at_sec"] - accepted[-1]["at_sec"] < min_gap:
            prev_prev = accepted[-2] if len(accepted) >= 2 else None
            if cand["priority"] > accepted[-1]["priority"] and (
                prev_prev is None or cand["at_sec"] - prev_prev["at_sec"] >= min_gap
            ):
                accepted[-1] = cand
            continue
        accepted.append(cand)

    for item in accepted:
        ev = {
            "sfx_id": item["sfx_id"],
            "sfxPublicPath": item["sfxPublicPath"],
            "at_sec": item["at_sec"],
            "volume": item["volume"],
            "kind": item["kind"],
        }
        beats[item["beat_idx"]]["sfxEvents"].append(ev)
    return beats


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


DRAMATIC_HOOK_EMOTIONS = {
    "surprised",
    "punchline",
    "complaining",
    "mischievous",
    "laughing",
    "curious",
}
MAX_HOOK_TOTAL_SEC = 20.0
MAX_HOOK_CLIP_SEC = 10.0
MIN_HOOK_CLIP_SEC = 1.5
MAX_HOOK_CLIPS = 2
HOOK_GAP_SEC = 1.0
HOOK_OUTRO_PAD_SEC = 1.0


def compute_hook_total_duration_sec(clips: list[dict[str, Any]]) -> float:
    if not clips:
        return 0.0
    speech = sum(max(0.5, float(c["duration_sec"])) for c in clips)
    gaps = max(0, len(clips) - 1) * HOOK_GAP_SEC
    return round(speech + gaps + HOOK_OUTRO_PAD_SEC, 3)


def _select_manual_hook_clips(
    scenes: list[Any],
    timings: dict[str, Any],
    hook_line_ids: list[str],
    max_total_sec: float,
) -> list[dict[str, Any]]:
    """Ambil baris `hook_line_ids` utuh sesuai urutan manifest; baris yang tak muat dilewati."""
    scenes_timings = timings.get("scenes") or {}
    clips: list[dict[str, Any]] = []
    for line_id in hook_line_ids[:MAX_HOOK_CLIPS]:
        for scene in scenes:
            lines = (scenes_timings.get(scene.scene_id) or {}).get("lines") or []
            line = next((li for li in lines if str(li.get("line_id")) == line_id), None)
            if line is None:
                continue
            start_sec = max(0.0, float(line.get("start_sec") or 0.0))
            clip = {
                "source_scene_id": scene.scene_id,
                "start_sec": round(start_sec, 3),
                "duration_sec": round(float(line.get("end_sec") or 0.0) - start_sec, 3),
                "scene": scene,
            }
            fits = compute_hook_total_duration_sec([*clips, clip]) <= max_total_sec
            if clip["duration_sec"] > 0 and fits:
                clips.append(clip)
            else:
                print(f"[WARN] hook_line_ids: baris {line_id} dilewati (durasi tidak muat).")
            break
        else:
            print(f"[WARN] hook_line_ids: baris {line_id} belum punya timing, dilewati.")
    return clips


def select_auto_hook_clips(
    manifest: Any,
    timings: dict[str, Any],
    *,
    max_total_sec: float = MAX_HOOK_TOTAL_SEC,
    whisper_timings: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Pilih otomatis 1-2 baris dialog UTUH inti cerita untuk cold-open B&W.

    Tidak pernah memotong kalimat di tengah; menyediakan ruang jeda 1.0s antar-klip
    dan 1.0s sebelum s01. Total durasi (termasuk jeda) dijamin <= 20.0s.
    `hook_line_ids` di manifest menggantikan pemilihan otomatis.
    Aturan identik dengan `selectAutoHookClips` di `HookTeaserScene.tsx`.
    """
    scenes = list(getattr(manifest, "scenes", []) or [])
    if len(scenes) < 2:
        return []
    if any(
        getattr(s, "scene_role", None) == "hook" and getattr(s, "hook_source_scene_id", None)
        for s in scenes
    ):
        return []

    hook_line_ids = list(getattr(manifest, "hook_line_ids", None) or [])
    if hook_line_ids:
        return _select_manual_hook_clips(scenes, timings, hook_line_ids, max_total_sec)

    scenes_timings = timings.get("scenes") or {}
    candidates: list[dict[str, Any]] = []
    for scene_idx, scene in enumerate(scenes):
        if scene_idx == 0 or scene.scene_role in ("closing", "intro"):
            continue
        st = scenes_timings.get(scene.scene_id) or {}
        lines = st.get("lines") or []
        by_id = {dl.line_id: dl for dl in scene.dialogues}
        for seg_idx, li in enumerate(lines):
            start_sec = max(0.0, float(li.get("start_sec") or 0.0))
            raw_dur = float(li.get("end_sec") or 0.0) - start_sec
            # Hanya ambil baris dialog UTUH yang muat <= MAX_HOOK_CLIP_SEC (anti-potong kalimat).
            if raw_dur < MIN_HOOK_CLIP_SEC or raw_dur > MAX_HOOK_CLIP_SEC:
                continue
            line_id = str(li.get("line_id") or "")
            dl = by_id.get(line_id)
            emo = str((dl.emotion if dl is not None else li.get("emotion")) or "").strip().lower()
            score = 0.0
            if emo in DRAMATIC_HOOK_EMOTIONS:
                score += 5.0
            if scene.scene_role == "climax":
                score += 2.0
            if scene.type == "motion_graphic":
                score += 1.0
            if raw_dur <= 6.5:
                score += 2.0
            elif raw_dur <= 8.0:
                score += 1.0
            score += min(0.4, seg_idx * 0.02 + scene_idx * 0.05)
            candidates.append(
                {
                    "scene_idx": scene_idx,
                    "scene": scene,
                    "source_scene_id": scene.scene_id,
                    "start_sec": round(start_sec, 3),
                    "duration_sec": round(raw_dur, 3),
                    "score": score,
                }
            )

    if not candidates:
        return []
    candidates.sort(key=lambda c: (-c["score"], c["scene_idx"], c["start_sec"]))

    chosen: list[dict[str, Any]] = []
    speech_budget = max(MIN_HOOK_CLIP_SEC, float(max_total_sec) - HOOK_OUTRO_PAD_SEC)

    def _try_pick(cand: dict[str, Any]) -> None:
        nonlocal speech_budget
        if len(chosen) >= MAX_HOOK_CLIPS:
            return
        needed = cand["duration_sec"] + (HOOK_GAP_SEC if chosen else 0.0)
        if needed > speech_budget:
            return
        chosen.append(cand)
        speech_budget = round(speech_budget - needed, 3)

    for cand in candidates:
        if not chosen:
            _try_pick(cand)
            continue
        if cand["source_scene_id"] != chosen[0]["source_scene_id"]:
            _try_pick(cand)
            if len(chosen) >= MAX_HOOK_CLIPS:
                break
    if len(chosen) == 1:
        for cand in candidates:
            same = (
                cand["source_scene_id"] == chosen[0]["source_scene_id"]
                and abs(cand["start_sec"] - chosen[0]["start_sec"]) < 0.1
            )
            if not same:
                _try_pick(cand)
                if len(chosen) >= MAX_HOOK_CLIPS:
                    break

    # Urutkan kronologis agar konflik muncul sebelum reaksi/klimaks.
    chosen.sort(key=lambda c: (c["scene_idx"], c["start_sec"]))

    return [
        {
            "source_scene_id": c["source_scene_id"],
            "start_sec": c["start_sec"],
            "duration_sec": c["duration_sec"],
            "scene": c["scene"],
        }
        for c in chosen
    ]


def _has_object_3d(props: dict[str, Any]) -> bool:
    """True bila scene (atau salah satu klip cold-open) memuat beat 3D."""
    scenes = [props, *(clip.get("scene") or {} for clip in props.get("hookClips") or [])]
    return any(
        effective_beat_layout(beat) == "object_3d"
        for scene in scenes
        for beat in scene.get("beats") or []
    )


def _gl_renderer_for(props: dict[str, Any], default: str) -> str:
    """Scene 3D butuh WebGL2: `egl` tidak menyediakannya, jadi pakai iGPU via `angle-egl` atau CPU `swangle`."""
    if not _has_object_3d(props):
        return default
    return "angle-egl" if Path("/dev/dri/renderD128").exists() else "swangle"


def _prefix_scene_media_paths(value: Any, prefix: str) -> Any:
    """Rewrite `scene_media/<file>` references to `scene_media/<prefix>/<file>`."""
    if isinstance(value, str):
        if value.startswith("scene_media/") and not value.startswith(f"scene_media/{prefix}/"):
            return f"scene_media/{prefix}/{value[len('scene_media/'):]}"
        return value
    if isinstance(value, list):
        return [_prefix_scene_media_paths(v, prefix) for v in value]
    if isinstance(value, dict):
        return {k: _prefix_scene_media_paths(v, prefix) for k, v in value.items()}
    return value


def _build_segments_props(
    ep_dir: Path,
    scene: Any,
    scene_timing: dict[str, Any],
    manifest_lines_by_id: dict[str, Any],
    whisper_timings: dict[str, Any],
    force: bool,
    *,
    scene_media_dir: Path | None = None,
    include_speech_spans: bool = False,
) -> list[dict[str, Any]]:
    """Build unified segment props for both fast_compositor and Remotion CLI."""
    wav_counts: dict[str, int] = {}
    for li in scene_timing["lines"]:
        wf_k = str(li.get("wav_file", ""))
        wav_counts[wf_k] = wav_counts.get(wf_k, 0) + 1

    shared_scene_visemes: dict[str, list[dict[str, Any]]] = {}
    segments_props: list[dict[str, Any]] = []

    for line_info in scene_timing["lines"]:
        line_id = line_info["line_id"]
        m_line = manifest_lines_by_id.get(line_id)
        play_audio = bool(line_info.get("play_audio", True))
        wav_rel = str(line_info.get("wav_file", ""))
        wav_src = resolve_dialogue_wav(ep_dir, wav_rel, line_id)

        audio_public_path = ""
        if scene_media_dir is not None and play_audio:
            wav_dst = scene_media_dir / f"{line_id}_{wav_src.name}"
            shutil.copy2(wav_src, wav_dst)
            audio_public_path = f"scene_media/{wav_dst.name}"

        raw_scene_beats = (
            [b.model_dump() for b in scene.beats]
            if getattr(scene, "beats", None)
            else list((getattr(scene, "visual_props", None) or {}).get("beats", []))
        )
        has_char_overlay = any(
            isinstance(b, dict) and (b.get("layout") == "studio_cutback" or bool(b.get("pip_speaker")))
            for b in raw_scene_beats
        )
        need_visemes = scene.type == "studio_podcast" or has_char_overlay or include_speech_spans
        if need_visemes and wav_counts.get(wav_rel, 1) > 1:
            if wav_rel not in shared_scene_visemes:
                shared_scene_visemes[wav_rel] = extract_visemes(
                    ep_dir, f"__scene_{scene.scene_id}", wav_src, force
                )
            visemes = slice_visemes_for_window(
                shared_scene_visemes[wav_rel],
                float(line_info["start_sec"]),
                float(line_info["end_sec"]),
            )
            (ep_dir / "visemes" / f"{line_id}.json").write_text(
                json.dumps({"mouthCues": visemes}),
                encoding="utf-8",
            )
        elif need_visemes:
            visemes = extract_visemes(ep_dir, line_id, wav_src, force)
        else:
            visemes = []

        disp_raw = (
            get_display_text(m_line)
            if m_line is not None
            else str(line_info.get("display_text") or line_info.get("text") or "")
        )
        disp_clean = clean_subtitle_text(disp_raw)
        raw_words = whisper_timings.get(line_id) or line_info.get("words", [])
        words = align_display_words_to_timings(disp_clean, raw_words) if raw_words else []

        seg_item: dict[str, Any] = {
            "line_id": line_id,
            "speaker": line_info["speaker"],
            "text": disp_clean,
            "displayText": disp_clean,
            "rawText": line_info.get("tts_text") or line_info["text"],
            "emotion": (m_line.emotion if m_line is not None else line_info.get("emotion", "neutral")),
            "camera_focus": (m_line.camera_focus if m_line is not None else line_info.get("camera_focus")),
            "gimmick": (m_line.gimmick if m_line is not None else line_info.get("gimmick")),
            "look_at_camera": m_line.look_at_camera if m_line is not None else False,
            "startSec": line_info["start_sec"],
            "endSec": line_info["end_sec"],
            "audioOffsetSec": float(line_info.get("audio_offset_sec") or 0.0),
            "playAudio": play_audio,
            "visemes": visemes,
            "words": words,
        }
        if scene_media_dir is not None:
            seg_item["audioPublicPath"] = audio_public_path
        else:
            seg_item["wavAbsPath"] = str(wav_src)
        if include_speech_spans:
            seg_item["speechSpans"] = (
                []
                if words
                else detect_speech_spans(
                    wav_src, float(line_info["end_sec"]) - float(line_info["start_sec"])
                )
            )
        segments_props.append(seg_item)

    return segments_props


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Stage 4: Lip-Sync & per-scene render (Remotion / Fast Compositor)"
    )
    parser.add_argument("--episode-id", required=True)
    parser.add_argument(
        "--engine",
        choices=["fast", "remotion"],
        default="remotion",
        help="Engine render (default: remotion = 100%% identik dengan Web Studio Preview)",
    )
    parser.add_argument("--scene", help="Render ulang 1 scene spesifik (mis. s03)")
    parser.add_argument("--force", action="store_true")
    parser.add_argument(
        "--skip-sync-audit",
        action="store_true",
        help="Lewati gerbang audit sinkronisasi 4-pass sebelum render Stage 4",
    )
    args = parser.parse_args()

    ep_dir, manifest = load_manifest(args.episode_id)
    if args.scene and args.scene != "hook" and args.scene not in {s.scene_id for s in manifest.scenes}:
        raise ValueError(f"Scene '{args.scene}' tidak ditemukan di {args.episode_id}")
    timings_path = ep_dir / "timings.json"
    if not timings_path.is_file():
        raise FileNotFoundError("timings.json belum ada; jalankan 02_audio_base.py dulu.")

    whisper_path = ep_dir / "word_timings.json"
    if not args.skip_sync_audit and whisper_path.is_file():
        from audit_av_sync import audit_episode_av_sync

        sync_report = audit_episode_av_sync(ep_dir)
        if not sync_report["passed"]:
            for err in sync_report["errors"][:15]:
                print(
                    f"[P{err['pass']}:{err['code']}] {err['scene_id']}/{err['target_id']}: {err['message']}"
                )
            raise SystemExit(
                f"SYNC GATE ABORT: {sync_report['error_count']} error sinkronisasi ditemukan. "
                "Jalankan scripts/audit_av_sync.py untuk detail."
            )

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

        if duration_sec > 85.0:
            raise ValueError(
                f"GUARDRAIL ABORT: Durasi scene {scene.scene_id} ({duration_sec:.1f}s) melebihi batas aman 85s."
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
            if _has_object_3d({"beats": raw_beats}):
                raise ValueError(
                    f"Scene {scene.scene_id} memuat beat 3D; render dengan --engine remotion."
                )
            scene_audio_wav = scenes_out_dir / f"scene_{idx:03d}_{scene.scene_id}_audio.wav"
            try:
                segments_props = _build_segments_props(
                    ep_dir,
                    scene,
                    scene_timing,
                    manifest_lines_by_id,
                    whisper_timings,
                    args.force,
                    include_speech_spans=True,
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
                    "fps": manifest.fps,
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
                segments_props = _build_segments_props(
                    ep_dir,
                    scene,
                    scene_timing,
                    manifest_lines_by_id,
                    whisper_timings,
                    args.force,
                    scene_media_dir=scene_media_dir,
                    include_speech_spans=False,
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
                        if not sfx_dst.exists():
                            shutil.copy2(sfx_src, sfx_dst)
                        sfx_public_path = f"scene_media/{sfx_dst.name}"

                resolved_beats = _sync_beats_with_speech(
                    _resolve_beats_assets(raw_beats, ep_dir, stage_dir=scene_media_dir),
                    segments_props,
                )
                resolved_beats = _populate_beat_sfx_events(
                    resolved_beats,
                    bool(sfx_public_path),
                    stage_dir=scene_media_dir,
                )

                props_payload = {
                    "episode_id": manifest.episode_id,
                    "episode_title": manifest.title,
                    "fps": manifest.fps,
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
                        f"--gl={_gl_renderer_for(props_payload, profile.gl_renderer)}",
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

    # Render otomatis cold-open teaser B&W (<= 20s, 1-2 klip inti cerita) sebelum s01.
    should_render_hook = (not args.scene) or (args.scene == "hook")
    if should_render_hook:
        hook_clips_spec = select_auto_hook_clips(
            manifest, timings, whisper_timings=whisper_timings
        )
        hook_mp4 = scenes_out_dir / "scene_000_hook.mp4"
        if hook_clips_spec and (args.force or not hook_mp4.is_file()):
            mem_before = check_available_memory_mb(profile.min_mem_mb)
            t0 = time.monotonic()
            shutil.rmtree(scene_media_dir, ignore_errors=True)
            scene_media_dir.mkdir(parents=True, exist_ok=True)
            try:
                staged_by_scene: dict[str, dict[str, Any]] = {}
                hook_clips_payload: list[dict[str, Any]] = []
                for clip in hook_clips_spec:
                    src_id = clip["source_scene_id"]
                    if src_id not in staged_by_scene:
                        src_scene = clip["scene"]
                        src_timing = timings["scenes"][src_id]
                        src_dur = float(src_timing["duration_sec"])
                        sub_prefix = f"hook_{src_id}"
                        sub_media_dir = scene_media_dir / sub_prefix
                        sub_media_dir.mkdir(parents=True, exist_ok=True)

                        src_lines_by_id = {dl.line_id: dl for dl in src_scene.dialogues}
                        src_raw_beats = (
                            [b.model_dump() for b in src_scene.beats]
                            if src_scene.beats
                            else list(src_scene.visual_props.get("beats", []))
                        )
                        src_segs = _build_segments_props(
                            ep_dir,
                            src_scene,
                            src_timing,
                            src_lines_by_id,
                            whisper_timings,
                            args.force,
                            scene_media_dir=sub_media_dir,
                            include_speech_spans=False,
                        )
                        src_vprops = dict(src_scene.visual_props)
                        if src_vprops.get("asset_id"):
                            asset_src = resolve_visual_asset(ep_dir, src_vprops["asset_id"])
                            if asset_src:
                                asset_dst = sub_media_dir / asset_src.name
                                if not asset_dst.exists():
                                    shutil.copy2(asset_src, asset_dst)
                                src_vprops["assetPublicPath"] = f"scene_media/{sub_prefix}/{asset_dst.name}"

                        src_sfx_pub = None
                        if src_scene.sfx_in:
                            sfx_src = resolve_sfx(src_scene.sfx_in)
                            if sfx_src:
                                sfx_dst = sub_media_dir / sfx_src.name
                                if not sfx_dst.exists():
                                    shutil.copy2(sfx_src, sfx_dst)
                                src_sfx_pub = f"scene_media/{sub_prefix}/{sfx_dst.name}"

                        src_beats = _sync_beats_with_speech(
                            _resolve_beats_assets(src_raw_beats, ep_dir, stage_dir=sub_media_dir),
                            src_segs,
                        )
                        src_beats = _populate_beat_sfx_events(
                            src_beats,
                            bool(src_sfx_pub),
                            stage_dir=sub_media_dir,
                        )

                        staged_by_scene[src_id] = _prefix_scene_media_paths(
                            {
                                "episode_id": manifest.episode_id,
                                "episode_title": manifest.title,
                                "fps": manifest.fps,
                                "resolution": list(manifest.resolution),
                                "scene_id": src_scene.scene_id,
                                "type": src_scene.type,
                                "scene_role": src_scene.scene_role,
                                "camera": src_scene.camera,
                                "camera_mode": src_scene.camera_mode,
                                "bg_theme": src_scene.bg_theme,
                                "template": src_scene.template,
                                "durationSec": src_dur,
                                "sfxInPublicPath": src_sfx_pub,
                                "visual_props": src_vprops,
                                "beats": src_beats,
                                "segments": src_segs,
                            },
                            sub_prefix,
                        )

                    hook_clips_payload.append(
                        {
                            "sourceSceneId": src_id,
                            "startSec": clip["start_sec"],
                            "durationSec": clip["duration_sec"],
                            "scene": staged_by_scene[src_id],
                        }
                    )

                hook_total_dur = min(
                    MAX_HOOK_TOTAL_SEC,
                    compute_hook_total_duration_sec(hook_clips_spec),
                )
                hook_props_payload = {
                    "episode_id": manifest.episode_id,
                    "episode_title": manifest.title,
                    "fps": manifest.fps,
                    "resolution": list(manifest.resolution),
                    "scene_id": "hook",
                    "type": "motion_graphic",
                    "scene_role": "hook",
                    "isHookTeaser": True,
                    "hookClips": hook_clips_payload,
                    "camera": "wide",
                    "durationSec": hook_total_dur,
                    "visual_props": {},
                    "segments": [],
                }
                hook_props_path = scenes_out_dir / "scene_000_hook_props.json"
                hook_props_path.write_text(
                    json.dumps(hook_props_payload, indent=2, ensure_ascii=False),
                    encoding="utf-8",
                )

                print(
                    f"[RENDER:remotion] hook (B&W cold-open, {len(hook_clips_payload)} klip, "
                    f"{hook_total_dur:.2f}s, MemAvail={mem_before} MB)..."
                )
                run_guarded(
                    [
                        "pnpm",
                        "exec",
                        "remotion",
                        "render",
                        "src/index.ts",
                        "EpisodeScene",
                        str(hook_mp4),
                        f"--props={hook_props_path}",
                        f"--concurrency={profile.remotion_concurrency}",
                        f"--gl={_gl_renderer_for(hook_props_payload, profile.gl_renderer)}",
                        "--browser-executable=/usr/bin/chromium",
                    ],
                    cwd=REMOTION_DIR,
                    min_mem_mb=profile.min_mem_mb,
                    clean_tmp=True,
                )
                elapsed = round(time.monotonic() - t0, 2)
                mem_after = check_available_memory_mb(max(512, profile.min_mem_mb // 2))
                print(f"[OK]          {hook_mp4.name} selesai dalam {elapsed}s (MemAvail sesudah={mem_after} MB)")
                rendered_scenes.insert(
                    0,
                    {
                        "scene_id": "hook",
                        "file": hook_mp4.name,
                        "engine": "remotion",
                        "duration_sec": hook_total_dur,
                        "render_elapsed_sec": elapsed,
                        "mem_avail_before_mb": mem_before,
                        "mem_avail_after_mb": mem_after,
                    },
                )
            finally:
                shutil.rmtree(scene_media_dir, ignore_errors=True)
                cleanup_render_tmp()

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
