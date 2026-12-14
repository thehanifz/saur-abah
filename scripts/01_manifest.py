#!/usr/bin/env python3
"""Stage 1 — Manifest & Script generator (idempotent)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from pipeline_common import (
    EpisodeManifest,
    get_episode_dir,
    update_status,
)


def build_smoke10_manifest(episode_id: str) -> dict:
    return {
        "episode_id": episode_id,
        "title": "Smoke Test 10 Detik — Cerita dari Abah",
        "fps": 30,
        "resolution": [1920, 1080],
        "assets_to_generate": [],
        "scenes": [
            {
                "scene_id": "s01",
                "type": "studio_podcast",
                "camera": "wide",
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
                        "text": "Siap Ka, pelan-pelan yang penting mesinnya tetap adem.",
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
        "fps": 30,
        "resolution": [1920, 1080],
        "assets_to_generate": [
            {
                "asset_id": "clock_melting",
                "prompt": "2d warm editorial vector illustration of melting vintage wall clock, clean solid white background, no text",
                "remove_bg": True,
            },
            {
                "asset_id": "brain_memory",
                "prompt": "2d warm editorial vector illustration of glowing brain storing memory snapshots, clean solid white background, no text",
                "remove_bg": True,
            },
        ],
        "scenes": [
            {
                "scene_id": "s01",
                "type": "studio_podcast",
                "camera": "wide",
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
                        "text": "Nah, itu bukan perasaanmu saja, Ka. Ada hitung-hitungan sederhana di otak kita soal bagaimana kita menakar satu tahun.",
                        "emotion": "warm",
                        "pause_after_ms": 400,
                    },
                ],
            },
            {
                "scene_id": "s02",
                "type": "motion_graphic",
                "template": "scale_comparison",
                "sfx_in": "whoosh_soft",
                "visual_props": {
                    "headline": "Proporsi 1 Tahun dalam Hidup Kita",
                    "asset_id": "clock_melting",
                    "bars": [
                        {"label": "1 Tahun di Usia 5", "pct": 20, "color": "#b55233"},
                        {"label": "1 Tahun di Usia 50", "pct": 2, "color": "#356659"},
                    ],
                    "highlight_note": "Bagi anak 5 tahun, 1 tahun terasa seperlima hidupnya; bagi usia 50, hanya 2 persen.",
                },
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
                "template": "kinetic_diagram",
                "sfx_in": "whoosh_soft",
                "visual_props": {
                    "headline": "Cara Otak Merekam Kenangan Baru",
                    "asset_id": "brain_memory",
                    "points": [
                        {
                            "title": "Pengalaman Baru = Banyak Penanda",
                            "detail": "Saat kecil, hampir setiap minggu penuh hal baru sehingga memori terasa padat dan panjang.",
                        },
                        {
                            "title": "Rutinitas Harian = Mode Hemat",
                            "detail": "Saat dewasa, rutinitas berulang diringkas oleh otak sehingga sebulan terasa lewat begitu saja.",
                        },
                        {
                            "title": "Trik Melambatkan Waktu",
                            "detail": "Pelajari skill baru atau ubah rute perjalanan agar otak kembali mencatat momen dengan detail.",
                        },
                    ],
                },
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

        manifest = EpisodeManifest.model_validate(raw)
        manifest_path.write_text(
            json.dumps(manifest.model_dump(), indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        print(f"[OK] Manifest ditulis ke {manifest_path} ({len(manifest.scenes)} scene)")

    update_status(
        ep_dir,
        "01_manifest",
        {
            "status": "done",
            "preset": args.preset if not args.input else "custom",
            "scene_count": len(manifest.scenes),
        },
    )


if __name__ == "__main__":
    main()
