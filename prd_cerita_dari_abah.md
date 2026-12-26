# PRD: POVcast Motion (`saur-abah`) — Hybrid AI Podcast Motion Graphic Pipeline

## 1. Ringkasan Produk
Sistem produksi semi-otomatis untuk membuat video YouTube long-form (**10–16 scene @ 35–60 detik**, standar penuh 14–16 scene @ 50–60 detik, 1080p **24fps**, rasio 16:9) maupun Short vertikal (**4–6 scene @ 25–40 detik, total 2–3 menit**, `1080×1920` **24fps**, rasio 9:16), mengikuti standar Muse di `pengaturan_generate_naskah_dan_voice.md` dan kunci karakter di `character_lock.md` dengan konsep podcast animasi 2D bergaya obrolan hangat di **Saung** antara dua karakter tetap:
- **Abah (70-an):** Tetua Sunda yang tenang, hangat, jenaka, ahli sejarah (era 1960–1990-an), dan ahli peribahasa Indonesia maupun paribasa Sunda (memakai iket Sunda Makutawangsa & baju koko/pangsi krem `#E8DCC4`), memanggil cucunya **"Jang"**, memakai ~15–25% kosakata/partikel Sunda akrab (*mah, teh, atuh, da, pisan, wae, geuning*), sambil menjaga penjelasan inti tetap dalam Bahasa Indonesia nasional. Sesekali melempar celetukan atau plesetan kata yang muncul alami, tanpa kuota per scene dan tanpa tebak-tebakan (bukan kaku seperti dosen/penceramah). Voice: **Algenib** (Temperature `1.0`, aturan *Satu suara satu style*).
- **Ujang / Cucu (20-an):** Co-host akrab, ekspresif, banyak ngomong & banyak membantah dengan logika anak zaman sekarang sebelum diyakinkan (banyak ngeluh tapi tetap nurut di akhir segmen), memanggil kakeknya **"Bah" / "Abah"**, bergaya anak muda Bandung ringan (~10% partikel Sunda dalam 75–85% Bahasa Indonesia santai). Mematuhi 5 lapisan pelengkap `character_lock.md` (kepo akut, FOMO/*chronically online*, *mindset* jalan pintas, respons emosional natural/salah paham peribahasa tanpa label *"jokes bapak-bapak"*, dan perhatian diam-diam ke Abah), serta aktif menjelaskan teknologi/sistem modern. Voice: **Puck** (Temperature `1.0`, aturan *Satu suara satu style*).

### Dinamika Opening & Rasio Visual Wajib (Anti-Monoton & Aman Monetisasi)
- **Cold-Open Hook B&W Otomatis (`HookTeaserScene`, `16:9` & `9:16`):** Sebelum `s01`, live preview & Stage 4/5 otomatis menyisipkan `scenes/scene_000_hook.mp4` berisi **1–2 potongan dialog asli** dari scene `climax`/`story` (`<= 20.0s` total) dalam tampilan hitam-putih polos + vignette gelap halus + flash `#FAF4EA` (tanpa label teks & tanpa TTS tambahan; di-skip bila episode hanya 1 scene atau sudah punya `hook_source_scene_id` eksplisit).
- **Opening Scene 1 (`s01`) per Format:**
  - **Long-Form `16:9`:** `s01` (`scene_role: "intro"`) wajib dibuka tenang & hangat di Saung (sapaan suasana sore, properti perhatian kecil Ujang, dan candaan lembut tanpa langsung keluhan di `d001`), lalu jembatan halus ke `s02` serta callback properti kecil di `s10` (penasaran awal sudah dibawa cold-open B&W). Acuan pola padat 10 scene: `ep009_tubuh_ayah_tempat_bermain`.
  - **Short `9:16` (`2–3 menit`, `±220–300 kata`):** Dilarang basa-basi di `s01` (`scene_role: "hook"` atau langsung konflik), didahului cold-open B&W otomatis jika tidak ada `hook_source_scene_id` eksplisit.
- **30–40% Adegan Studio Podcast (`SaungStudioSvg` Saung & Karakter Ilustrasi):** Kamera `speaker_locked` (`16:9`: `1.12x` wide / `1.85x` closeup Abah/Cucu; `9:16`: closeup `1.38x` Abah / `1.25x` Ujang tanpa kembali ke `wide` kosong saat jeda), animasi mulut 2D via Rhubarb Lip Sync, kedipan mata prosedural, anggukan kepala, dan pose karakter ilustrasi utuh (`rest`, `explain`, `sip_tea`, `wave`, `thumbs_up`).
- **60–70% Cutaway Motion Grafik (Full 2D SVG Lokal + Remotion):** Visualisasi penjelasan berbasis *Visual Beats* (jumlah beat mengikuti durasi scene, ideal `3–5 detik` per beat, batas keras `2.0–5.5 detik`) berisi aset SVG lokal (`episodes/<ep_id>/assets/*.svg` & `assets-shared/objects/*.svg`), 8 widget editorial SVG Remotion (`HighlighterHeadline`, `PaperCutoutFrame`, `LeaderCalloutDiagram`, `CauseEffectFlow`, `MapRouteWidget`, `TimelineTrackWidget`, `QuoteHighlightCard`, `CalendarDec2026SVG`), `action_fx`, transisi `9f`, dan subtitle DP/LCS anti-spoiler yang tersinkron kata via `faster-whisper` / estimasi audio.

---

## 2. Arsitektur Topologi Hybrid (LXC + Kaggle Situasional)
Seluruh orkestrasi, desain SVG, dan perakitan/render berjalan di LXC lokal (CasaOS Debian). Kaggle Dual-T4 bersifat **situasional**: terutama dipakai untuk `faster-whisper` word alignment (`--whisper-only` → `word_timings.json`), atau untuk generate aset raster jika memang ada objek organik kompleks di `assets_to_generate[]`.

| Komponen | Lokasi | Peran |
| :--- | :--- | :--- |
| Orchestrator & Manifest | LXC Debian (CasaOS) | Kompilasi naskah (`01_manifest.py`), validasi 5 Hukum Visual, audit 4-pass (`audit_av_sync.py`) |
| Voice TTS + Timing Dasar | Google AI Studio / LXC (`02_audio_base.py`) | Generate audio WAV 24kHz mono per scene (`Algenib` & `Puck`, tanpa RVC) + `timings.json` |
| Aset Visual 2D SVG | LXC Debian (`assets/*.svg`) | Desain vektor SVG lokal atomik + widget SVG Remotion (`assets_to_generate: []` default) |
| Kaggle Burst (Situasional) | Kaggle Dual-T4 (`03_kaggle_burst.py`) | `faster-whisper` alignment (`word_timings.json`); opsional SDXL/Flux + `rembg` jika `assets_to_generate[]` diisi |
| Lip-Sync Analysis | LXC Debian (CPU) | Ekstraksi viseme A–H via Rhubarb Lip Sync langsung dari WAV dialog scene |
| Motion Graphic Render | LXC Debian (Remotion 24fps) | Render modular per-scene (maks. `85s`/scene, `--concurrency=2`) ke MP4 1080p |
| Audio Mastering & Concat | LXC Debian (FFmpeg VA-API) | Mix dialog (-16 LUFS), room tone, SFX terkurasi (cooldown 1.2s), BGM (-28 dB), encode Intel UHD 630 |

---

## 3. Daftar Tools Wajib di Server LXC (CasaOS)
- **Video & Audio:** `ffmpeg`, `ffprobe`
- **Hardware Accel (iGPU):** `intel-media-va-driver`, `vainfo`, `libva-drm2` (via `/dev/dri/renderD128`)
- **Motion Graphic Engine:** `Node.js 20 LTS`, `pnpm`, `Remotion`, `chromium`
- **Orchestrator & TTS:** `Python 3.11+`, `python3-venv`, `httpx`, `pydantic`, `google-genai` (Gemini 3.8 Flash TTS)
- **Lip-Sync 2D:** `rhubarb-lip-sync` (binary Linux x64)
- **Guardrails & Utilitas:** `util-linux` (`taskset`, `nice`, `ionice`), `curl`, `jq`, `unzip`, `git`

---

## 4. Spesifikasi Alur Kerja (5 Tahap Modular)
Pipeline harus idempoten (bisa dilanjutkan dari tahap terakhir jika terputus via `status.json`).

1. **Stage 1 — Manifest & Script (`01_manifest.py`)**
   Menghasilkan & memvalidasi `episodes/<ep_id>/episode_manifest.json` (`--strict-visual --strict-sync`) berisi dialog berurutan, pembicara, scene studio/motion, `beats[]`, aset SVG lokal (atau `assets_to_generate[]` opsional), dan cue SFX.
2. **Stage 2 — Voice & Timing Dasar (`02_audio_base.py` / Muse WAV Upload)**
   Menghasilkan atau mengimpor 1 file WAV 24kHz mono per scene (`audio/s01.wav..sXX.wav`) + `audio_manifest.json` + `timings.json` (`needs_rvc: false`).
3. **Stage 3 — Kaggle Burst Sync (`03_kaggle_burst.py`, Situasional)**
   - Bila `assets_to_generate` kosong (`[]`) dan `needs_rvc: false`: otomatis `SKIP` kecuali dijalankan dengan `--whisper-only` / `--force-whisper` untuk menghasilkan `word_timings.json` presisi via `faster-whisper`.
   - Bila `assets_to_generate[]` diisi (situasional): push dataset & jalankan kernel `kaggle-worker/burst_kernel.py` (dengan auto-reset bila `QUEUED > 3 menit` via `kaggle kernels delete -y`), lalu unduh `bundle.zip`.
4. **Stage 4 — Audit Sync, Lip-Sync & Scene Rendering (`audit_av_sync.py` & `04_render_scenes.py`)**
   - Wajib lolos gerbang 4-pass `audit_av_sync.py --strict` (`0 error`, visual lead-time `<= 1.5s`).
   - Jalankan Rhubarb Lip Sync pada WAV tiap segmen studio → output `visemes.json`.
   - Loop setiap scene → panggil Remotion CLI (`--engine remotion`, 24fps) untuk merender `scenes/scene_001.mp4`, `scene_002.mp4`, dst., plus otomatis merender `scenes/scene_000_hook.mp4` (`HookTeaserScene`, `<= 20.0s` B&W polos + flash) bila episode punya `>= 2` scene kandidat dan belum punya `hook_source_scene_id` eksplisit, sambil membersihkan `/tmp/remotion-*` tiap selesai scene.
5. **Stage 5 — Mastering & Final Encode (`05_final_mix.py`)**
   - Gabungkan seluruh MP4 scene via FFmpeg concat demuxer (menaruh `scenes/scene_000_hook.mp4` di baris paling depan `concat.txt` sebelum `s01` bila tersedia).
   - Campurkan layer audio: Dialog (normalisasi -16 LUFS) + Room Tone (-40 dB) + SFX transisi/aksi (-14 dB, cooldown 1.2s) + BGM Akustik/Lo-Fi (-28 dB dengan sidechain/ducking).
   - Encode final menggunakan `h264_vaapi` (fallback: `libx264 -threads 2 -preset veryfast`).

---

## 5. Skema Kontrak Data (`episode_manifest.json`)
```json
{
  "episode_id": "ep007_contoh_topik",
  "title": "Contoh Judul Episode",
  "fps": 24,
  "resolution": [1920, 1080],
  "assets_to_generate": [],
  "scenes": [
    {
      "scene_id": "s01",
      "type": "studio_podcast",
      "camera": "speaker_locked",
      "visual_props": {},
      "dialogues": [
        {
          "line_id": "d001",
          "speaker": "cucu",
          "tts_text": "[curious] Bah, ini aku bawain gorengan hangat sekalian ngecek téh Abah.",
          "display_text": "Bah, ini aku bawain gorengan hangat sekalian ngecek teh Abah.",
          "emotion": "curious",
          "gimmick": "wave",
          "pause_after_ms": 350
        }
      ]
    },
    {
      "scene_id": "s02",
      "type": "motion_graphic",
      "bg_theme": "paper_warm",
      "sfx_in": "whoosh_soft",
      "beats": [
        {
          "beat_id": "b01",
          "start_sec": 0.0,
          "end_sec": 4.2,
          "layout": "vox_collage",
          "transition": "paper_wipe",
          "headline": "Contoh Headline Utuh",
          "highlight_word": "Headline",
          "highlight_at_sec": 1.4,
          "elements": [
            {
              "asset_id": "objek_svg_lokal",
              "x": 960,
              "y": 540,
              "scale": 1.0,
              "frame_style": "cutout",
              "secondary_motion": "tilt_idle"
            }
          ]
        }
      ],
      "dialogues": [
        {
          "line_id": "d002",
          "speaker": "abah",
          "tts_text": "[warm] Nah, éta téh ada hitungannya, Jang...",
          "display_text": "Nah, eta teh ada hitungannya, Jang...",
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
saur-abah/
├── prd_cerita_dari_abah.md   # Dokumen ini
├── system_constraints_hardware_guardrails.md  # Guardrail hardware & aturan wajib agy
├── character_lock.md         # Kunci karakter Abah & Ujang/Cucu
├── scripts/
│   ├── safe_run.sh           # Wrapper wajib taskset (2 core) + nice + RAM check
│   ├── 01_manifest.py
│   ├── 02_audio_base.py
│   ├── 03_kaggle_burst.py
│   ├── 04_render_scenes.py
│   └── 05_final_mix.py
├── remotion-studio/          # Proyek Remotion (template studio + 4 template motion)
├── kaggle-worker/            # Batch script kernel Dual-T4 (di-push otomatis oleh 03_kaggle_burst.py)
├── assets-shared/            # Character sheet Abah & Cucu, SFX library, BGM, Room Tone
└── episodes/                 # Output per episode (isolated workspace)
```

---

## 7. Roadmap Eksekusi Bertahap
- **Fase 1 (Fondasi & Guardrail):** Buat `safe_run.sh`, cek passthrough `/dev/dri/renderD128` (`vainfo`), verifikasi Node 20, Python venv, FFmpeg VA-API, dan binary Rhubarb.
- **Fase 2 (Vertical Slice 60 Detik Lokal):** Bangun 1 template studio + 2 template motion grafik di Remotion, test render 2 scene (total 60 detik) sambil memantau puncak CPU (<= 2 core) dan RAM (<= 6 GB).
- **Fase 3 (Kaggle Dual-T4 Worker):** Bangun server FastAPI di `kaggle-worker/` untuk paralel `cuda:0` (SDXL/Flux NF4 + rembg) & `cuda:1` (RVC) via Cloudflare Tunnel. *(Rencana lama, tidak dipakai di alur standar: tanpa RVC dan tanpa tunnel.)*
- **Fase 4 (Pipeline Penuh):** Integrasi Stage 1–5 otomatis untuk 1 episode penuh 15 menit.