# PRD: Cerita dari Abah — Hybrid AI Podcast Motion Graphic Pipeline

## 1. Ringkasan Produk
Sistem produksi semi-otomatis untuk membuat video YouTube long-form (12–18 menit, 1080p 30fps, rasio 16:9) dengan konsep podcast animasi 2D bergaya obrolan hangat antara dua karakter tetap:
- **Abah (60-an):** Narasumber tenang, hangat, jenaka, ahli menyederhanakan konsep rumit dengan analogi keseharian.
- **Raka / Cucu (20-an):** Co-host skeptis, kritis, mewakili pertanyaan audiens.

### Rasio Visual Wajib (Anti-Monoton & Aman Monetisasi)
- **30% Adegan Studio Podcast (~4,5 menit):** 3 sudut kamera tetap (`wide`, `closeup_abah`, `closeup_cucu`), animasi mulut 2D via Rhubarb Lip Sync, kedipan mata prosedural, gerak kepala/tangan halus, atmosfer lampu hangat.
- **70% Cutaway Motion Grafik (~10,5 menit):** Visualisasi penjelasan (diagram, peta bergerak, perbandingan skala, teks kinetik, aset ilustrasi 2D *cutout* dengan animasi keyframe). Pergantian elemen visual setiap 5–8 detik; kembali ke studio setiap 1,5–2 menit.

---

## 2. Arsitektur Topologi Hybrid (LXC + Kaggle Burst)
Seluruh orkestrasi dan perakitan berjalan di LXC lokal (CasaOS Debian). Komputasi berat GPU didelegasikan ke Kaggle Notebook Dual-T4 dalam mode *short burst* (15–25 menit per episode) melalui FastAPI + Cloudflare Tunnel (`cloudflared`).

| Komponen | Lokasi | Peran |
| :--- | :--- | :--- |
| Orchestrator & Manifest | LXC Debian (CasaOS) | Kompilasi naskah, manajemen state per-episode, client API |
| Base TTS + Word Timing | LXC Debian (API) | Generate audio Bahasa Indonesia natural + timestamp per kata |
| Asset Gen (SDXL/Flux NF4 + rembg) | Kaggle `cuda:0` (T4 16GB) | Batch generate 40–50 aset ilustrasi 2D PNG transparan |
| Voice Conversion (RVC) | Kaggle `cuda:1` (T4 16GB) | Konversi audio TTS dasar menjadi suara khas Abah & Cucu |
| Lip-Sync Analysis | LXC Debian (CPU) | Ekstraksi viseme A–H via Rhubarb Lip Sync dari audio RVC |
| Motion Graphic Render | LXC Debian (Remotion) | Render modular per-scene (30–60 detik/file) ke MP4 1080p |
| Audio Mastering & Concat | LXC Debian (FFmpeg VA-API) | Mix dialog, room tone, SFX, BGM (-28 dB), encode Intel UHD 630 |

---

## 3. Daftar Tools Wajib di Server LXC (CasaOS)
- **Video & Audio:** `ffmpeg`, `ffprobe`
- **Hardware Accel (iGPU):** `intel-media-va-driver`, `vainfo`, `libva-drm2` (via `/dev/dri/renderD128`)
- **Motion Graphic Engine:** `Node.js 20 LTS`, `pnpm`, `Remotion`, `chromium`
- **Orchestrator & TTS:** `Python 3.11+`, `python3-venv`, `httpx`, `pydantic`, `edge-tts`
- **Lip-Sync 2D:** `rhubarb-lip-sync` (binary Linux x64)
- **Guardrails & Utilitas:** `util-linux` (`taskset`, `nice`, `ionice`), `curl`, `jq`, `unzip`, `git`

---

## 4. Spesifikasi Alur Kerja (5 Tahap Modular)
Pipeline harus idempoten (bisa dilanjutkan dari tahap terakhir jika terputus via `status.json`).

1. **Stage 1 — Manifest & Script (`01_manifest.py`)**
   Menghasilkan `episodes/<ep_id>/episode_manifest.json` berisi dialog berurutan, pembicara, jenis kamera/scene, prompt aset 2D, data motion grafik, dan cue SFX.
2. **Stage 2 — Base Audio & Alignment (`02_audio_base.py`)**
   Menghasilkan audio WAV dasar per baris dialog + file timestamp per kata (`timings.json`) agar durasi setiap scene terkunci sebelum render.
3. **Stage 3 — Kaggle Burst Sync (`03_kaggle_burst.py`)**
   Mengirim payload batch (`prompts` + `base_wavs`) ke endpoint Cloudflare Tunnel Kaggle:
   - `POST /batch/submit` → mengembalikan `job_id`
   - `GET /batch/status/{job_id}` → polling progres `cuda:0` dan `cuda:1`
   - `GET /batch/download/{job_id}` → unduh `bundle.zip` (PNG transparan + WAV hasil RVC), verifikasi checksum, lalu beri notifikasi agar user mematikan sesi Kaggle.
4. **Stage 4 — Lip-Sync & Scene Rendering (`04_render_scenes.py`)**
   - Jalankan Rhubarb Lip Sync pada setiap WAV RVC untuk segmen studio → output `visemes.json`.
   - Loop setiap scene (durasi maks 60 detik) → panggil Remotion CLI untuk merender `scenes/scene_001.mp4`, `scene_002.mp4`, dst.
   - Hapus cache sementara Chromium/Remotion segera setelah tiap scene selesai.
5. **Stage 5 — Mastering & Final Encode (`05_final_mix.py`)**
   - Gabungkan seluruh MP4 scene via FFmpeg concat demuxer.
   - Campurkan layer audio: Dialog (normalisasi -16 LUFS) + Room Tone (-40 dB) + SFX transisi (-14 dB) + BGM Akustik/Lo-Fi (-28 dB dengan sidechain/ducking).
   - Encode final menggunakan `h264_vaapi` (fallback: `libx264 -threads 2 -preset veryfast`).

---

## 5. Skema Kontrak Data (`episode_manifest.json`)
```json
{
  "episode_id": "ep001_waktu_cepat",
  "title": "Kenapa Semakin Tua Waktu Terasa Lebih Cepat?",
  "fps": 30,
  "resolution": [1920, 1080],
  "assets_to_generate": [
    {
      "asset_id": "clock_melting",
      "prompt": "2d warm editorial vector illustration of melting vintage wall clock, clean solid white background, no text",
      "remove_bg": true
    }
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
          "text": "Bah, perasaan baru kemarin awal tahun, tahu-tahu udah mau habis lagi.",
          "emotion": "curious",
          "pause_after_ms": 350
        }
      ]
    },
    {
      "scene_id": "s02",
      "type": "motion_graphic",
      "template": "scale_comparison",
      "sfx_in": "whoosh_soft",
      "visual_props": {
        "headline": "Usia 5 Tahun vs 50 Tahun",
        "asset_id": "clock_melting",
        "bars": [
          { "label": "1 Tahun di Usia 5", "pct": 20 },
          { "label": "1 Tahun di Usia 50", "pct": 2 }
        ]
      },
      "dialogues": [
        {
          "line_id": "d002",
          "speaker": "abah",
          "text": "Nah, itu ada hitungannya di otak kita, Ka...",
          "emotion": "warm",
          "pause_after_ms": 400
        }
      ]
    }
  ]
}
```

---

## 6. Struktur Direktori Proyek
```text
abah-studio/
├── PRD.md                    # Dokumen ini
├── CONSTRAINTS.md            # Guardrail hardware & aturan wajib agy
├── scripts/
│   ├── safe_run.sh           # Wrapper wajib taskset (2 core) + nice + RAM check
│   ├── 01_manifest.py
│   ├── 02_audio_base.py
│   ├── 03_kaggle_burst.py
│   ├── 04_render_scenes.py
│   └── 05_final_mix.py
├── remotion-studio/          # Proyek Remotion (template studio + 4 template motion)
├── kaggle-worker/            # Script FastAPI Dual-T4 untuk disalin ke Kaggle Notebook
├── assets-shared/            # Character sheet Abah & Cucu, SFX library, BGM, Room Tone
└── episodes/                 # Output per episode (isolated workspace)
```

---

## 7. Roadmap Eksekusi Bertahap
- **Fase 1 (Fondasi & Guardrail):** Buat `safe_run.sh`, cek passthrough `/dev/dri/renderD128` (`vainfo`), verifikasi Node 20, Python venv, FFmpeg VA-API, dan binary Rhubarb.
- **Fase 2 (Vertical Slice 60 Detik Lokal):** Bangun 1 template studio + 2 template motion grafik di Remotion, test render 2 scene (total 60 detik) sambil memantau puncak CPU (<= 2 core) dan RAM (<= 6 GB).
- **Fase 3 (Kaggle Dual-T4 Worker):** Bangun server FastAPI di `kaggle-worker/` untuk paralel `cuda:0` (SDXL/Flux NF4 + rembg) & `cuda:1` (RVC) via Cloudflare Tunnel.
- **Fase 4 (Pipeline Penuh):** Integrasi Stage 1–5 otomatis untuk 1 episode penuh 15 menit.