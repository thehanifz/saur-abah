# SKILL: Voice Director & Expressive TTS (`Cerita dari Abah`)

Dokumen ini adalah panduan kerja wajib bagi `agy` CLI untuk dua tugas utama pada proyek **Cerita dari Abah**:
1. **Voice Director (Stage 1):** Menyusun `episode_manifest.json` dengan dialog Bahasa Indonesia lisan yang natural, lengkap dengan arahan `emotion_style` per baris.
2. **TTS Executor (Stage 2):** Menjalankan `scripts/02_audio_base.py` untuk menghasilkan audio WAV 24 kHz mono per scene menggunakan **Gemini 3.8 Flash TTS** (`gemini-3.8-flash-tts`) secara hemat resource di LXC Debian.

---

## 1. Profil Suara Permanen (Locked)

Jangan ubah pasangan suara dasar ini agar identitas karakter konsisten di seluruh episode:

* **Model:** `gemini-3.8-flash-tts`
* **Temperature:** `0.85` (seimbang antara ekspresif dan stabilitas suara tua)
* **Filler words:** `OFF` (hindari gumaman berbahasa Inggris)
* **Speaker `Abah` (Usia 70-an):**
  * **Voice ID:** `Algenib`
  * **Base Style:** `very old 75-year-old Indonesian grandfather, weathered raspy voice, slightly breathy, slow unhurried warm storytelling pace`
* **Speaker `Cucu` (Usia 20-an):**
  * **Voice ID:** `Puck`
  * **Base Style:** `energetic casual Indonesian young man in his early 20s, bright conversational podcast co-host rhythm`

---

## 2. Aturan Penulisan Naskah Ekspresif (Wajib Dipatuhi `agy`)

1. **Pisahkan Teks dari Arahan Gaya:**
   * Field `text` hanya boleh berisi **transkrip ucapan mentah** + tag reaksi vokal.
   * **DILARANG** menulis nama pembicara (`Abah:`) atau arahan emosi (`(sambil tertawa)`) di dalam `text`. Semua arahan nada/emosi wajib masuk ke `emotion_style` atau `emotion`.
2. **Gunakan Bahasa Lisan Indonesia:**
   * Tulis untuk telinga, bukan untuk mata: gunakan *enggak*, *kayak*, *gimana*, *lho*, *kan*, *nih*, *sih*, *hape* (bukan *HP*).
   * Eja angka dan satuan secara fonetik: tulis *"seribu enam ratus kilometer per jam"*, bukan *"1.600 km/jam"*.
3. **Kontrol Ekspresi di Dalam Teks:**
   * Reaksi vokal: `<laugh>`, `<sigh>`, `<gasp>`, `<short pause>`.
   * Sahutan latar serentak (*backchanneling*): gunakan tanda pipa `|...|`, contoh: `Kita BIKIN sendiri dari kulit jeruk Bali, |hah?| rodanya pakai sandal jepit bekas.`
   * Penekanan kata: gunakan huruf **KAPITAL** pada 1–2 kata kunci (`BIKIN`, `JADI`, `CEPAT`).
   * Jeda napas/berpikir: gunakan elipsis (`...`), terutama pada dialog Abah agar ritmenya terasa tenang dan tua.
4. **Pecah Scene (Batas Token & RAM):**
   * Setiap scene idealnya berdurasi **30–60 detik** (maksimal ~150–250 kata, dan mutlak di bawah 1.000 kata) agar aman dari batas output 16.384 token API sekaligus sesuai guardrail RAM render Remotion.
   * Jika emosi pembicara berubah drastis di tengah giliran, pecah menjadi 2 objek `dialogue` berurutan dengan pembicara yang sama tapi `emotion_style` berbeda.

---

## 3. Kontrak Format `episode_manifest.json` (Bagian Dialog)

```json
{
  "episode_id": "ep000_tes_mainan",
  "title": "Mainan Zaman Dulu vs Sekarang",
  "fps": 30,
  "resolution": [1920, 1080],
  "scenes": [
    {
      "scene_id": "s01",
      "type": "studio_podcast",
      "camera": "wide",
      "dialogues": [
        {
          "line_id": "d001",
          "speaker": "cucu",
          "emotion_style": "slightly complaining, animated",
          "text": "Bah, liat deh keponakan aku di depan. Dari tadi pagi duduk doang, jempolnya doang yang gerak-gerak main hape! <sigh> Beda banget ya sama zaman Abah dulu?"
        },
        {
          "line_id": "d002",
          "speaker": "abah",
          "emotion_style": "gently chuckling, amused",
          "text": "<laugh> Wah, beda jauh banget, Ka! Kalau zaman Abah dulu, yang capek itu bukan jempol... tapi kaki sama lutut. Pulang-pulang pasti udah bau matahari!"
        }
      ]
    }
  ]
}
```

---

## 4. Skrip Referensi: `scripts/02_audio_base.py`

Simpan kode berikut ke `scripts/02_audio_base.py`. Jika SDK `google-genai` pada environment LXC membutuhkan penyesuaian minor pada struktur response, cukup sesuaikan fungsi `synthesize_scene_with_retry()` dan `extract_audio_bytes()` tanpa mengubah logika loop per scene, format WAV 24 kHz mono, dan pembuatan `audio_manifest.json`.

```python
#!/usr/bin/env python3
"""
Stage 2: Base Audio Generator (Gemini 3.8 Flash TTS)
- Membaca episodes/<ep_id>/episode_manifest.json
- Memecah request per scene (aman dari batas output ~10 menit / 16.384 token)
- Menggabungkan base_style permanen karakter + emotion/emotion_style per baris
- Menyimpan output WAV 24kHz mono per scene + audio_manifest.json (durasi & frame)
- Idempoten: otomatis skip scene yang sudah jadi kecuali --force atau --scene
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
import subprocess
import sys
import time
import wave
from pathlib import Path
from typing import Any

from google import genai

DEFAULT_MODEL = "gemini-3.8-flash-tts"
DEFAULT_TEMPERATURE = 0.85
TARGET_SAMPLE_RATE = 24000
TARGET_CHANNELS = 1
TARGET_SAMPLE_WIDTH = 2  # 16-bit PCM

DEFAULT_VOICE_PROFILES: dict[str, dict[str, str]] = {
    "Abah": {
        "voice": "Algenib",
        "base_style": (
            "very old 75-year-old Indonesian grandfather, weathered raspy voice, "
            "slightly breathy, slow unhurried warm storytelling pace"
        ),
    },
    "Cucu": {
        "voice": "Puck",
        "base_style": (
            "energetic casual Indonesian young man in his early 20s, "
            "bright conversational podcast co-host rhythm"
        ),
    },
}

EMOTION_PRESETS: dict[str, str] = {
    "warm": "warm, affectionate, gentle smile in voice",
    "curious": "curious, playful, genuinely intrigued",
    "complaining": "slightly complaining, expressive, animated",
    "nostalgic": "nostalgic, proud, fond memories",
    "surprised": "genuinely surprised, amused, leaning in",
    "thoughtful": "calm, thoughtful, gentle wisdom",
    "reflective": "reflective, softer tone, agreeing",
    "mischievous": "warm, mischievous, building up to a joke, soft chuckle",
    "laughing": "laughing warmly, relaxed and cheerful",
    "closing": "warm, affectionate, playful closing",
}


def normalize_speaker(raw_speaker: str) -> str:
    """Samakan format nama speaker dari manifest ('abah'/'Abah' -> 'Abah')."""
    key = raw_speaker.strip().lower()
    if key in ("abah", "kakek"):
        return "Abah"
    if key in ("cucu", "raka"):
        return "Cucu"
    return raw_speaker.strip().title()


def build_line_style(
    speaker: str,
    line: dict[str, Any],
    profiles: dict[str, dict[str, str]],
) -> str:
    """Gabungkan base_style permanen karakter dengan emosi spesifik baris dialog."""
    base_style = profiles[speaker]["base_style"]
    custom_style = (line.get("emotion_style") or "").strip()
    short_emotion = (line.get("emotion") or "").strip().lower()

    if custom_style:
        return f"{base_style}, {custom_style}"
    if short_emotion:
        mapped = EMOTION_PRESETS.get(short_emotion, short_emotion)
        return f"{base_style}, {mapped}"
    return base_style


def build_scene_payload(
    scene: dict[str, Any],
    profiles: dict[str, dict[str, str]],
) -> list[dict[str, Any]]:
    """Rakit array content untuk Gemini 3.8 Flash TTS (teks murni + speech_metadata)."""
    content_blocks: list[dict[str, Any]] = []

    for line in scene.get("dialogues", []):
        text = (line.get("text") or "").strip()
        if not text:
            continue

        speaker = normalize_speaker(line["speaker"])
        if speaker not in profiles:
            raise ValueError(
                f"Speaker '{speaker}' tidak ada di voice_profiles "
                f"(tersedia: {list(profiles.keys())})"
            )

        full_style = build_line_style(speaker, line, profiles)
        content_blocks.append(
            {
                "type": "text",
                "text": text,
                "annotations": [
                    {
                        "type": "speech_metadata",
                        "speaker": speaker,
                        "style": full_style,
                    }
                ],
            }
        )

    return content_blocks


def extract_audio_bytes(interaction: Any) -> bytes:
    """Ekstrak payload audio (base64 atau raw bytes) dari response SDK google-genai."""
    output_audio = getattr(interaction, "output_audio", None)
    if output_audio is not None and getattr(output_audio, "data", None) is not None:
        data = output_audio.data
        return base64.b64decode(data) if isinstance(data, str) else bytes(data)

    for item in getattr(interaction, "outputs", []) or []:
        if getattr(item, "type", None) == "audio" and getattr(item, "data", None):
            data = item.data
            return base64.b64decode(data) if isinstance(data, str) else bytes(data)

    raise RuntimeError("Response API tidak mengandung output audio yang valid.")


def ensure_wav_24k_mono(raw_bytes: bytes, output_path: Path) -> dict[str, Any]:
    """Pastikan file tersimpan sebagai WAV 24kHz 16-bit mono."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    is_riff = raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE"

    if not is_riff:
        with wave.open(str(output_path), "wb") as wf:
            wf.setnchannels(TARGET_CHANNELS)
            wf.setsampwidth(TARGET_SAMPLE_WIDTH)
            wf.setframerate(TARGET_SAMPLE_RATE)
            wf.writeframes(raw_bytes)
    else:
        with wave.open(io.BytesIO(raw_bytes), "rb") as wf:
            sr = wf.getframerate()
            ch = wf.getnchannels()
            sw = wf.getsampwidth()

        if sr == TARGET_SAMPLE_RATE and ch == TARGET_CHANNELS and sw == TARGET_SAMPLE_WIDTH:
            output_path.write_bytes(raw_bytes)
        else:
            tmp_path = output_path.with_suffix(".tmp.wav")
            tmp_path.write_bytes(raw_bytes)
            try:
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-threads",
                        "2",
                        "-i",
                        str(tmp_path),
                        "-ar",
                        str(TARGET_SAMPLE_RATE),
                        "-ac",
                        str(TARGET_CHANNELS),
                        "-sample_fmt",
                        "s16",
                        str(output_path),
                    ],
                    check=True,
                )
            finally:
                tmp_path.unlink(missing_ok=True)

    return inspect_wav(output_path)


def inspect_wav(wav_path: Path) -> dict[str, Any]:
    """Baca metadata durasi, sample rate, dan checksum WAV."""
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.getnframes()
        rate = wf.getframerate()
        channels = wf.getnchannels()
        duration_sec = round(frames / float(rate), 3)

    sha256 = hashlib.sha256(wav_path.read_bytes()).hexdigest()[:16]
    return {
        "sample_rate": rate,
        "channels": channels,
        "duration_sec": duration_sec,
        "sha256": sha256,
    }


def synthesize_scene_with_retry(
    client: genai.Client,
    model: str,
    temperature: float,
    content_blocks: list[dict[str, Any]],
    profiles: dict[str, dict[str, str]],
    max_retries: int = 4,
) -> bytes:
    """Panggil Gemini 3.8 Flash TTS dengan exponential backoff untuk limit free-tier."""
    speakers_cfg = [
        {"speaker": name, "voice": cfg["voice"]}
        for name, cfg in profiles.items()
    ]

    for attempt in range(1, max_retries + 1):
        try:
            interaction = client.interactions.create(
                model=model,
                input=[{"type": "user_input", "content": content_blocks}],
                response_format={"type": "audio"},
                generation_config={
                    "temperature": temperature,
                    "speech_config": {"speakers": speakers_cfg},
                },
            )
            return extract_audio_bytes(interaction)
        except Exception as exc:
            err_str = str(exc)
            is_retryable = any(
                code in err_str.lower()
                for code in ("429", "resource_exhausted", "500", "503", "timeout", "unavailable")
            )
            if not is_retryable or attempt == max_retries:
                raise
            wait_sec = min(60, 5 * (2 ** (attempt - 1)))
            print(
                f"  [RETRY {attempt}/{max_retries}] API sibuk/limit ({err_str[:80]}). "
                f"Menunggu {wait_sec} detik...",
                flush=True,
            )
            time.sleep(wait_sec)

    raise RuntimeError("Gagal memanggil TTS API setelah seluruh percobaan retry.")


def update_status(episode_dir: Path, stage_info: dict[str, Any]) -> None:
    """Catat progres Stage 2 ke status.json agar pipeline tetap idempoten."""
    status_path = episode_dir / "status.json"
    status_data: dict[str, Any] = {}
    if status_path.exists():
        status_data = json.loads(status_path.read_text(encoding="utf-8"))

    status_data["stage_2_audio_base"] = stage_info
    status_path.write_text(
        json.dumps(status_data, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Stage 2: Generate audio WAV 24kHz per scene via Gemini 3.8 Flash TTS."
    )
    parser.add_argument("--episode", required=True, help="Path folder episode")
    parser.add_argument("--scene", help="Render ulang 1 scene spesifik saja (contoh: s02)")
    parser.add_argument("--force", action="store_true", help="Timpa file WAV yang sudah ada")
    parser.add_argument("--model", default=DEFAULT_MODEL, help=f"Model TTS (default: {DEFAULT_MODEL})")
    parser.add_argument("--temperature", type=float, default=DEFAULT_TEMPERATURE)
    parser.add_argument("--delay", type=float, default=4.0, help="Jeda antar-request (detik)")
    parser.add_argument("--dry-run", action="store_true", help="Validasi manifest tanpa panggil API")
    args = parser.parse_args()

    episode_dir = Path(args.episode).resolve()
    manifest_path = episode_dir / "episode_manifest.json"
    if not manifest_path.exists():
        print(f"[ERROR] File manifest tidak ditemukan: {manifest_path}", file=sys.stderr)
        return 1

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    fps = int(manifest.get("fps", 30))

    profiles = {k: dict(v) for k, v in DEFAULT_VOICE_PROFILES.items()}
    for spk, cfg in (manifest.get("voice_profiles") or {}).items():
        norm_spk = normalize_speaker(spk)
        profiles.setdefault(norm_spk, {})
        profiles[norm_spk].update(cfg)

    scenes = manifest.get("scenes", [])
    if not scenes:
        print("[ERROR] Tidak ada daftar 'scenes' di episode_manifest.json", file=sys.stderr)
        return 1

    audio_dir = episode_dir / "audio" / "raw"
    audio_dir.mkdir(parents=True, exist_ok=True)
    audio_manifest_path = episode_dir / "audio" / "audio_manifest.json"

    existing_index: dict[str, dict[str, Any]] = {}
    if audio_manifest_path.exists():
        old_data = json.loads(audio_manifest_path.read_text(encoding="utf-8"))
        for item in old_data.get("scenes", []):
            existing_index[item["scene_id"]] = item

    if not args.dry_run:
        if not os.environ.get("GEMINI_API_KEY"):
            print("[ERROR] GEMINI_API_KEY belum diset.", file=sys.stderr)
            return 1
        client = genai.Client(http_options={"api_version": "v1beta"})
    else:
        client = None

    total_scenes = len(scenes)
    generated_count = 0
    skipped_count = 0

    print(f"=== Stage 2 Audio Base: {manifest.get('episode_id', episode_dir.name)} ===")

    for idx, scene in enumerate(scenes, start=1):
        scene_id = scene["scene_id"]
        if args.scene and scene_id != args.scene:
            continue

        content_blocks = build_scene_payload(scene, profiles)
        if not content_blocks:
            print(f"[{idx}/{total_scenes}] {scene_id}: tidak ada dialog, dilewati.")
            continue

        word_count = sum(len(b["text"].split()) for b in content_blocks)
        if word_count > 1000:
            print(f"  [WARN] {scene_id} memiliki {word_count} kata (disarankan < 1000 kata).")

        out_wav = audio_dir / f"{scene_id}.wav"

        if args.dry_run:
            print(f"\n[DRY-RUN] {scene_id} ({len(content_blocks)} baris, ~{word_count} kata):")
            for block in content_blocks:
                meta = block["annotations"][0]
                print(f"  - {meta['speaker']} | style: {meta['style']}")
                print(f"    text : {block['text']}")
            continue

        if out_wav.exists() and out_wav.stat().st_size > 1024 and not args.force and not args.scene:
            meta = inspect_wav(out_wav)
            existing_index[scene_id] = {
                "scene_id": scene_id,
                "type": scene.get("type", "studio_podcast"),
                "wav_path": str(out_wav.relative_to(episode_dir)),
                "duration_sec": meta["duration_sec"],
                "duration_frames": int(round(meta["duration_sec"] * fps)),
                "sample_rate": meta["sample_rate"],
                "channels": meta["channels"],
                "sha256": meta["sha256"],
            }
            skipped_count += 1
            print(f"[{idx}/{total_scenes}] {scene_id}: SKIP (sudah ada, {meta['duration_sec']}s)")
            continue

        print(f"[{idx}/{total_scenes}] {scene_id}: sintesis {len(content_blocks)} baris...", flush=True)
        t0 = time.monotonic()
        raw_audio = synthesize_scene_with_retry(
            client=client,
            model=args.model,
            temperature=args.temperature,
            content_blocks=content_blocks,
            profiles=profiles,
        )
        meta = ensure_wav_24k_mono(raw_audio, out_wav)
        elapsed = round(time.monotonic() - t0, 2)

        existing_index[scene_id] = {
            "scene_id": scene_id,
            "type": scene.get("type", "studio_podcast"),
            "wav_path": str(out_wav.relative_to(episode_dir)),
            "duration_sec": meta["duration_sec"],
            "duration_frames": int(round(meta["duration_sec"] * fps)),
            "sample_rate": meta["sample_rate"],
            "channels": meta["channels"],
            "sha256": meta["sha256"],
        }
        generated_count += 1
        print(
            f"  -> OK ({elapsed}s) | durasi: {meta['duration_sec']}s "
            f"({existing_index[scene_id]['duration_frames']} frames @ {fps}fps)"
        )

        if idx < total_scenes and not args.scene and args.delay > 0:
            time.sleep(args.delay)

    if args.dry_run:
        print("\n[DRY-RUN SELESAI] Manifest valid.")
        return 0

    ordered_scenes = [
        existing_index[s["scene_id"]]
        for s in scenes
        if s["scene_id"] in existing_index
    ]
    total_duration = round(sum(s["duration_sec"] for s in ordered_scenes), 3)

    audio_manifest = {
        "episode_id": manifest.get("episode_id", episode_dir.name),
        "model": args.model,
        "temperature": args.temperature,
        "fps": fps,
        "sample_rate": TARGET_SAMPLE_RATE,
        "channels": TARGET_CHANNELS,
        "total_duration_sec": total_duration,
        "total_frames": sum(s["duration_frames"] for s in ordered_scenes),
        "scenes": ordered_scenes,
    }
    audio_manifest_path.write_text(
        json.dumps(audio_manifest, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    update_status(
        episode_dir,
        {
            "completed": len(ordered_scenes) == len([s for s in scenes if s.get("dialogues")]),
            "generated_this_run": generated_count,
            "skipped_this_run": skipped_count,
            "total_duration_sec": total_duration,
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        },
    )

    print(
        f"\n[SELESAI] Generated: {generated_count} | Skipped: {skipped_count} | "
        f"Total audio: {total_duration}s ({round(total_duration / 60, 2)} menit)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

---

## 5. Perintah Eksekusi Standar di LXC (Guardrail 2 Core)

```bash
# Setup venv ringan (sekali saja, tanpa library ML berat)
python3 -m venv .venv && source .venv/bin/activate
pip install -U google-genai

# Set API Key
export GEMINI_API_KEY="AIzaSy..."

# 1. Dry-run untuk cek gabungan base_style + emotion_style
python3 scripts/02_audio_base.py --episode episodes/ep000_tes_mainan --dry-run

# 2. Render seluruh scene (kunci maksimal 2 core)
taskset -c 0,1 nice -n 10 python3 scripts/02_audio_base.py \
  --episode episodes/ep000_tes_mainan

# 3. Render ulang 1 scene spesifik jika intonasi kurang pas
taskset -c 0,1 nice -n 10 python3 scripts/02_audio_base.py \
  --episode episodes/ep000_tes_mainan --scene s02
```