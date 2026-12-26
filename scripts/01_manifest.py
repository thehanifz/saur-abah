#!/usr/bin/env python3
"""Stage 1 — Manifest & Script compiler + 5 Hukum Visual Director validator."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from pipeline_common import (
    EpisodeManifest,
    effective_beat_layout,
    get_episode_dir,
    update_status,
)


TRANSITION_POOL = [
    "paper_wipe",
    "zoom_through",
    "card_flip_slide",
    "iris_ink",
    "curtain_split",
]

MAX_OBJECT_3D_PER_SCENE = 2

THEME_POOL = [
    "paper_warm",
    "sage_nostalgia",
    "sunset_sepia",
    "dark_editorial",
]


def diversify_visual_beats(raw: dict) -> dict:
    """Auto-diversify transitions, cutout framing, and themes to avoid monotonous beats."""
    scenes = raw.get("scenes")
    if not isinstance(scenes, list):
        return raw

    tr_cursor = 0
    for sc in scenes:
        if not isinstance(sc, dict) or sc.get("type") != "motion_graphic":
            continue
        beats = sc.get("beats")
        if not isinstance(beats, list) or not beats:
            continue

        prev_transition = None
        prev_layout = None
        for idx, b in enumerate(beats):
            if not isinstance(b, dict):
                continue
            layout = effective_beat_layout(b)
            if layout == "split_contrast" and not b.get("transition"):
                b["transition"] = "curtain_split"

            cur_tr = str(b.get("transition") or "").strip()
            if not cur_tr or cur_tr == prev_transition:
                cand = TRANSITION_POOL[tr_cursor % len(TRANSITION_POOL)]
                tr_cursor += 1
                if cand == prev_transition:
                    cand = TRANSITION_POOL[tr_cursor % len(TRANSITION_POOL)]
                    tr_cursor += 1
                if layout == "split_contrast" and prev_transition != "curtain_split":
                    cand = "curtain_split"
                b["transition"] = cand
            prev_transition = b["transition"]

            # Avoid two consecutive generic center_callout pedestal beats
            if idx > 0 and layout == "center_callout" and prev_layout == "center_callout":
                if b.get("elements"):
                    b["layout"] = "vox_collage"
                    b.setdefault("frame_style", "cutout")
                elif b.get("note"):
                    b["layout"] = "quote_highlight"
            elif layout == "center_callout" and not b.get("frame_style") and idx % 2 == 1:
                b["frame_style"] = "cutout"

            # Add subtle highlight_word suggestion if headline has >= 3 words and none set
            headline = str(b.get("headline") or "").strip()
            if headline and not b.get("highlight_word") and not b.get("keyword"):
                words = [w.strip(".,!?:;\"'") for w in headline.split() if len(w.strip(".,!?:;\"'")) >= 4]
                if words:
                    b["highlight_word"] = words[-1]

            prev_layout = effective_beat_layout(b)

    return raw


def build_smoke10_manifest(episode_id: str) -> dict:
    return {
        "episode_id": episode_id,
        "title": "Smoke Test 10 Detik — POVcast Motion",
        "fps": 24,
        "resolution": [1920, 1080],
        "assets_to_generate": [],
        "scenes": [
            {
                "scene_id": "s01",
                "type": "studio_podcast",
                "camera": "speaker_locked",
                "camera_mode": "speaker_locked",
                "dialogues": [
                    {
                        "line_id": "d001",
                        "speaker": "cucu",
                        "text": "Bah, kita coba tes studio sepuluh detik dulu ya sebelum render panjang.",
                        "emotion": "curious",
                        "pause_after_ms": 300,
                    },
                    {
                        "line_id": "d002",
                        "speaker": "abah",
                        "text": "Siap Jang, pelan-pelan yang penting mesinnya tetap adem.",
                        "emotion": "warm",
                        "pause_after_ms": 400,
                    },
                ],
            }
        ],
    }


def build_slice60_manifest(episode_id: str) -> dict:
    return {
        "episode_id": episode_id,
        "title": "Kenapa Semakin Tua Waktu Terasa Lebih Cepat?",
        "fps": 24,
        "resolution": [1920, 1080],
        "assets_to_generate": [
            {
                "asset_id": "clock_melting",
                "prompt": "vintage wall clock melting softly",
                "remove_bg": True,
            },
            {
                "asset_id": "brain_memory",
                "prompt": "glowing stylized human brain storing memory polaroid snapshots",
                "remove_bg": True,
            },
        ],
        "scenes": [
            {
                "scene_id": "s01",
                "type": "studio_podcast",
                "camera": "speaker_locked",
                "camera_mode": "speaker_locked",
                "dialogues": [
                    {
                        "line_id": "d001",
                        "speaker": "cucu",
                        "text": "Bah, perasaan baru kemarin awal tahun, tahu-tahu udah mau habis lagi. Kenapa sih makin dewasa waktu rasanya makin ngebut?",
                        "emotion": "curious",
                        "pause_after_ms": 350,
                    },
                    {
                        "line_id": "d002",
                        "speaker": "abah",
                        "text": "Nah, itu bukan perasaanmu saja, Jang. Ada hitung-hitungan sederhana di otak kita soal bagaimana kita menakar satu tahun.",
                        "emotion": "warm",
                        "pause_after_ms": 400,
                    },
                ],
            },
            {
                "scene_id": "s02",
                "type": "motion_graphic",
                "template": "data_comparison",
                "bg_theme": "paper_warm",
                "sfx_in": "whoosh_soft",
                "beats": [
                    {
                        "beat_id": "b01",
                        "start_sec": 0.0,
                        "end_sec": 4.2,
                        "transition": "slide_up_snappy",
                        "sfx": "paper_flip",
                        "headline": "PERBANDINGAN WAKTU HIDUP",
                        "sub_label": "Usia 5 Tahun vs 50 Tahun",
                        "layout": "center_callout",
                        "elements": [
                            {
                                "asset_id": "clock_melting",
                                "x": 960,
                                "y": 540,
                                "scale": 1.0,
                                "enter_anim": "drop_spring",
                                "callout": "1 Tahun Terasa Berbeda",
                            }
                        ],
                    },
                    {
                        "beat_id": "b02",
                        "start_sec": 4.2,
                        "end_sec": 8.8,
                        "transition": "pop_snap",
                        "sfx": "pop_wood",
                        "headline": "PROPORSI 1 TAHUN DALAM INGATAN",
                        "layout": "data_comparison",
                        "asset_id": "clock_melting",
                        "bars": [
                            {"label": "1 Tahun di Usia 5", "pct": 20, "color": "#b55233"},
                            {"label": "1 Tahun di Usia 50", "pct": 2, "color": "#356659"},
                        ],
                    },
                ],
                "dialogues": [
                    {
                        "line_id": "d003",
                        "speaker": "abah",
                        "text": "Waktu kamu umur lima tahun, satu tahun itu porsinya dua puluh persen dari seluruh ingatan hidupmu. Tapi waktu umur lima puluh, satu tahun cuma dua persen saja.",
                        "emotion": "warm",
                        "pause_after_ms": 400,
                    }
                ],
            },
            {
                "scene_id": "s03",
                "type": "motion_graphic",
                "template": "process_flow",
                "bg_theme": "dark_editorial",
                "sfx_in": "whoosh_soft",
                "beats": [
                    {
                        "beat_id": "b01",
                        "start_sec": 0.0,
                        "end_sec": 5.0,
                        "transition": "slide_up_snappy",
                        "sfx": "paper_flip",
                        "headline": "PENGALAMAN BARU = BANYAK PENANDA",
                        "layout": "center_callout",
                        "elements": [
                            {
                                "asset_id": "brain_memory",
                                "x": 960,
                                "y": 540,
                                "scale": 1.0,
                                "enter_anim": "drop_spring",
                                "callout": "Otak Mencatat Detail Baru",
                            }
                        ],
                    },
                    {
                        "beat_id": "b02",
                        "start_sec": 5.0,
                        "end_sec": 10.0,
                        "transition": "pop_snap",
                        "sfx": "pop_wood",
                        "headline": "CARA OTAK MEREKAM KENANGAN",
                        "layout": "process_flow",
                        "asset_id": "brain_memory",
                        "points": [
                            {
                                "title": "Pengalaman Baru",
                                "detail": "Saat kecil penuh hal baru sehingga memori terasa padat.",
                            },
                            {
                                "title": "Rutinitas Harian",
                                "detail": "Rutinitas berulang diringkas otak sehingga terasa cepat.",
                            },
                            {
                                "title": "Coba Hal Baru",
                                "detail": "Pelajari hal baru agar otak kembali mencatat momen.",
                            },
                        ],
                    },
                ],
                "dialogues": [
                    {
                        "line_id": "d004",
                        "speaker": "cucu",
                        "text": "Oh, jadi kalau hari-hari kita isinya rutinitas yang sama terus, otak langsung merangkumnya jadi terasa pendek ya, Bah?",
                        "emotion": "curious",
                        "pause_after_ms": 300,
                    },
                    {
                        "line_id": "d005",
                        "speaker": "abah",
                        "text": "Betul sekali. Makanya cara paling gampang biar tahun depan terasa lebih panjang adalah sering-sering mencoba hal baru yang bermakna.",
                        "emotion": "warm",
                        "pause_after_ms": 450,
                    },
                ],
            },
        ],
    }


def validate_visual_director_rules(manifest: EpisodeManifest) -> list[str]:
    """Audit manifest against the 5 Visual Laws in skill_visual_director.md.

    Returns a list of violation/warning messages (raises ValueError on hard rule violations
    when strict checking is requested by caller).
    """
    issues: list[str] = []

    # Hukum 2: Prompt atomik pada assets_to_generate (STYLE_SUFFIX ditangani statis di Kaggle kernel)
    for asset in manifest.assets_to_generate:
        prompt_clean = asset.prompt.strip()
        if not asset.remove_bg:
            issues.append(f"[Hukum 2] Aset '{asset.asset_id}' wajib remove_bg=True.")
        if len(prompt_clean) < 8:
            issues.append(
                f"[Hukum 2] Prompt aset '{asset.asset_id}' terlalu singkat; jelaskan objek fisiknya secara spesifik."
            )

    # Hukum 1, 3, 4, 5 per scene
    asset_to_scenes: dict[str, set[str]] = {}
    consecutive_motion = 0

    for scene in manifest.scenes:
        if scene.type == "studio_podcast":
            consecutive_motion = 0
            continue

        consecutive_motion += 1
        if consecutive_motion > 3:
            issues.append(
                f"[Hukum 5] Terlalu banyak scene motion_graphic berturut-turut hingga '{scene.scene_id}' (> 3 scene); wajib sisipkan cutaway studio_podcast."
            )
        beats = scene.beats if scene.beats else scene.visual_props.get("beats", [])
        if not beats:
            issues.append(
                f"[Hukum 1] Scene '{scene.scene_id}' (motion_graphic) belum dipecah ke beats[] (aturan 3-5 detik)."
            )
            continue

        scene_unique_assets: set[str] = set()
        has_studio_cutback = False
        object_3d_count = 0
        layout_streak = 0
        prev_beat_layout = None
        transition_streak = 0
        prev_beat_transition = None

        for b_idx, beat in enumerate(beats, start=1):
            b_dict = beat.model_dump() if hasattr(beat, "model_dump") else dict(beat)
            b_id = b_dict.get("beat_id") or f"b{b_idx:02d}"
            cur_layout = effective_beat_layout(b_dict)
            cur_tr = str(b_dict.get("transition") or "paper_wipe")
            if cur_layout == prev_beat_layout and cur_layout != "studio_cutback":
                layout_streak += 1
            else:
                layout_streak = 1
            prev_beat_layout = cur_layout
            if layout_streak >= 3:
                issues.append(
                    f"[Hukum 5] {scene.scene_id}/{b_id} memakai layout '{cur_layout}' 3x berturut-turut; variasikan ke vox_collage/blueprint_callout/diagram_flow/map_route/timeline_track."
                )

            if cur_tr == prev_beat_transition:
                transition_streak += 1
            else:
                transition_streak = 1
            prev_beat_transition = cur_tr
            if transition_streak >= 3:
                issues.append(
                    f"[Hukum 5] {scene.scene_id}/{b_id} memakai transition '{cur_tr}' 3x berturut-turut; rotasikan transisi antar-beat."
                )
            s_t = b_dict.get("start_sec")
            e_t = b_dict.get("end_sec")
            if s_t is not None and e_t is not None:
                dur = float(e_t) - float(s_t)
                if dur > 5.5:
                    issues.append(
                        f"[Hukum 1] {scene.scene_id}/{b_id} berdurasi {dur:.2f}s (> 5.5s maksimal)."
                    )
                if dur < 2.0:
                    issues.append(
                        f"[Hukum 1] {scene.scene_id}/{b_id} terlalu singkat ({dur:.2f}s < 2.0s)."
                    )

            # Three.js hanya untuk benda 3D yang tersedia, maksimal 2 beat per scene
            if cur_layout == "object_3d":
                object_3d_count += 1
                if not b_dict.get("model_3d"):
                    issues.append(
                        f"[3D] {scene.scene_id}/{b_id} bermode 3D tanpa model_3d (koin/teko)."
                    )
                if object_3d_count == MAX_OBJECT_3D_PER_SCENE + 1:
                    issues.append(
                        f"[3D] Scene '{scene.scene_id}' memakai lebih dari {MAX_OBJECT_3D_PER_SCENE} beat 3D."
                    )
            elif b_dict.get("render_mode") == "3d":
                issues.append(
                    f"[3D] {scene.scene_id}/{b_id} memakai render_mode 3d di studio_cutback; saung selalu 2D."
                )

            # Hukum 3: Larangan bar persentase mengarang di template non-data_comparison
            layout = cur_layout
            if b_dict.get("bars") and scene.template != "data_comparison" and layout != "data_comparison":
                issues.append(
                    f"[Hukum 3] {scene.scene_id}/{b_id} memakai bars[] padahal template='{scene.template}' bukan data_comparison."
                )

            # Hukum 4: Anti-spoiler stamp_badge
            badge = b_dict.get("stamp_badge")
            if badge and s_t is not None:
                appear_at = float(badge.get("appear_at_sec", 0.0))
                if appear_at < float(s_t):
                    issues.append(
                        f"[Hukum 4] {scene.scene_id}/{b_id} stamp_badge muncul ({appear_at}s) sebelum beat dimulai ({s_t}s)."
                    )

            # Collect asset usage for Hukum 5 (exempt hook teaser scenes borrowing mid-story assets)
            if b_dict.get("layout") == "studio_cutback":
                has_studio_cutback = True
            if scene.scene_role != "hook":
                if cur_layout == "object_3d":
                    # Aset 2D beat ini hanya tersimpan, tidak tampil.
                    if b_dict.get("model_3d"):
                        aid_3d = f"3d:{b_dict['model_3d']}"
                        asset_to_scenes.setdefault(aid_3d, set()).add(scene.scene_id)
                        scene_unique_assets.add(aid_3d)
                    continue
                if b_dict.get("asset_id"):
                    asset_to_scenes.setdefault(b_dict["asset_id"], set()).add(scene.scene_id)
                    scene_unique_assets.add(b_dict["asset_id"])
                for el in b_dict.get("elements") or []:
                    aid = el.get("asset_id")
                    if aid:
                        asset_to_scenes.setdefault(aid, set()).add(scene.scene_id)
                        scene_unique_assets.add(aid)

        if len(beats) >= 8 and len(scene_unique_assets) < 2 and not has_studio_cutback:
            issues.append(
                f"[Hukum 5] Scene '{scene.scene_id}' memiliki {len(beats)} beat tetapi hanya memakai {len(scene_unique_assets)} aset; tambahkan variasi aset unik agar tidak monoton."
            )
        if has_studio_cutback:
            consecutive_motion = 0

        if scene.scene_role != "hook" and scene.visual_props.get("asset_id"):
            asset_to_scenes.setdefault(scene.visual_props["asset_id"], set()).add(scene.scene_id)

    for aid, scene_ids in asset_to_scenes.items():
        if len(scene_ids) > 1:
            issues.append(
                f"[Hukum 5] Aset '{aid}' dipakai berulang di beberapa scene: {sorted(scene_ids)}."
            )

    return issues


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 1: Generate/validate episode_manifest.json")
    parser.add_argument("--episode-id", required=True, help="ID episode, mis. smoke10 atau ep001_slice60")
    parser.add_argument(
        "--preset",
        choices=["smoke10", "slice60"],
        default="slice60",
        help="Preset naskah lokal untuk vertical slice",
    )
    parser.add_argument("--input", type=Path, help="Opsional: path file manifest JSON custom")
    parser.add_argument("--force", action="store_true", help="Timpa manifest yang sudah ada")
    parser.add_argument(
        "--strict-visual",
        action="store_true",
        help="Gagal dengan exit code non-zero jika ada pelanggaran 5 Hukum Visual",
    )
    parser.add_argument(
        "--strict-sync",
        action="store_true",
        help="Jalankan audit 4-pass sinkronisasi AV/Whisper/TTS dan gagal jika ada error",
    )
    args = parser.parse_args()

    ep_dir = get_episode_dir(args.episode_id)
    ep_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = ep_dir / "episode_manifest.json"

    if manifest_path.exists() and not args.force:
        raw = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest = EpisodeManifest.model_validate(raw)
        print(f"[SKIP] Manifest sudah ada dan valid: {manifest_path}")
    else:
        if args.input:
            raw = json.loads(args.input.read_text(encoding="utf-8"))
            raw["episode_id"] = args.episode_id
        elif args.preset == "smoke10":
            raw = build_smoke10_manifest(args.episode_id)
        else:
            raw = build_slice60_manifest(args.episode_id)

        raw = diversify_visual_beats(raw)
        manifest = EpisodeManifest.model_validate(raw)
        manifest_path.write_text(
            json.dumps(manifest.model_dump(), indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        print(f"[OK] Manifest ditulis ke {manifest_path} ({len(manifest.scenes)} scene)")

    visual_issues = validate_visual_director_rules(manifest)
    for msg in visual_issues:
        print(f"[VISUAL-AUDIT] {msg}")
    if args.strict_visual and visual_issues:
        raise SystemExit(2)

    from audit_av_sync import audit_episode_av_sync

    sync_report = audit_episode_av_sync(ep_dir)
    print(
        f"[SYNC-AUDIT:{'PASS' if sync_report['passed'] else 'FAIL'}] "
        f"{sync_report['episode_id']} errors={sync_report['error_count']}"
    )
    for err in sync_report["errors"]:
        print(
            f"  [P{err['pass']}:{err['code']}] {err['scene_id']}/{err['target_id']}: {err['message']}"
        )
    if args.strict_sync and not sync_report["passed"]:
        raise SystemExit(2)

    update_status(
        ep_dir,
        "01_manifest",
        {
            "status": "done",
            "preset": args.preset if not args.input else "custom",
            "scene_count": len(manifest.scenes),
            "visual_issues": visual_issues,
            "sync_error_count": sync_report["error_count"],
        },
    )


if __name__ == "__main__":
    main()
