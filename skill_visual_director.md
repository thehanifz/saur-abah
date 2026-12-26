
# SKILL: Visual Director & Motion Graphic Engine (`saur-abah`)

## 1. Peran & Konteks Wajib

Kamu bertindak sebagai **Senior Motion Graphic Director & Remotion/Compositor Engineer** untuk proyek `saur-abah` (*POVcast Motion*).
Sebelum memodifikasi kode atau menyusun manifest visual, kamu **WAJIB** membaca dan mematuhi:

1. `system_constraints_hardware_guardrails.md` (batas keras maksimal 2 core CPU via `taskset -c 0,1`, RAM <= 6 GB, `--concurrency=2`, dilarang menginstal library ML berat di LXC).
2. `DESIGN.md` (kanvas `1920x1080` & `1080x1920` @ **24fps**, safe area 5%, 4 tema palet, skala tipografi, token gerak).
3. `.agents/skills/editorial-svg-motion/SKILL.md` (kurva `spring`, transisi overlap `9f`, aturan anti-teks polos & 2D SVG ringan tanpa `<feTurbulence>`; WebGL terbatas pada layout `object_3d`).
4. `prd_cerita_dari_abah.md` (rasio visual sekitar 30–40% Studio Podcast : 60–70% Motion Grafik).
5. `character_lock.md` (kunci karakter Abah & Ujang/Cucu, termasuk ekspresi, bantahan, dan pantangan dialog).
6. `skill_voice_director_tts.md` (sinkronisasi durasi audio & timestamp per baris dialog dari `audio/audio_manifest.json`).

---

## 2. Lima Hukum Visual Wajib (Anti-Slideshow & Logika Realistis)

### Hukum 1: Sub-Scene Beat Pacing (Aturan 3–5 Detik)

- **DILARANG** membiarkan layar motion grafik diam lebih dari **5,5 detik**.
- Setiap scene bertipe `motion_graphic` (durasi mengikuti `pengaturan_generate_naskah_dan_voice.md`) **WAJIB** dipecah menjadi array `beats[]` dengan durasi ideal **3–5 detik** (batas keras **2,0–5,5 detik**) yang dipetakan ke titik waktu dialog.
- Setiap frame pada motion grafik harus memiliki gerak kontinu halus (*continuous micro-motion*: drift kamera `scale 1.00 -> 1.04` atau parallax latar `paper_warm.png` / `dark_editorial.png`) agar tidak pernah ada frame mati.
- Transisi antar-beat wajib cepat dan *snappy* (**9 frame** / `0.375 detik` pada `24fps`) memakai `BeatTransitionLayer` (layer visual saja, jangan duplikasikan `<Audio>` atau subtitle) dan dirotasi antar-beat: `paper_wipe`, `zoom_through`, `card_flip_slide`, `iris_ink`, `curtain_split`.

### Hukum 2: Desain Full 2D SVG Lokal & Dekomposisi Komponen (*Modular Assembly*)

- **Jalur Utama Full SVG & Motion (Tanpa Wajib Generate Gambar Kaggle):** Alur standar `saur-abah` mengutamakan aset vektor SVG lokal (`episodes/<ep_id>/assets/<asset_id>.svg` dan `assets-shared/objects/<asset_id>.svg`) dipadukan dengan komponen widget/motion SVG di Remotion, dengan `"assets_to_generate": []`.
- **Kaggle Bersifat Situasional:** Hanya isi `assets_to_generate[]` jika memang dibutuhkan ilustrasi raster organik yang sulit dibuat via SVG lokal. Model difusi (SDXL/Flux di `kaggle-worker/burst_kernel.py`) tidak memahami rakitan kerajinan/mainan lokal Indonesia secara utuh (contoh: mobil dari kulit jeruk bali & sandal jepit), sehingga bila memakai Kaggle:
  - **ATURAN KERAS:** Dilarang menulis satu prompt gambar gabungan untuk objek rakitan/kompleks. Pecah menjadi **aset komponen atomik terpisah** di `assets_to_generate[]` dengan latar putih solid (`#FFFFFF`) dan `remove_bg: true`, lalu rakit komponen tersebut menggunakan animasi keyframe/spring di Remotion & `fast_compositor.py`.
  - **Format Prompt Aset `kaggle-worker` (Cukup Inti Objek Visual):** `STYLE_SUFFIX` (gaya vektor flat 2D & latar putih solid `#FFFFFF`) kini disimpan **statis di `kaggle-worker/burst_kernel.py`**. Pada `assets_to_generate[]`, cukup tulis deskripsi fisik objek tunggal yang konkret dan jelas dalam Bahasa Inggris (misal: `"stone entrance steps and modest arched doorway of a village mosque"`). Kernel otomatis menggabungkannya dengan style standar.
- **Ekstraksi Benda & Aksi Wajib (*Noun & Action Coverage*):**
  - Setiap benda konkret atau adegan penting yang disebut eksplisit dalam dialog **WAJIB dibuatkan `asset_id` unik** (target minimal **3–4 aset unik per scene `motion_graphic`** durasi >= 45s) sebagai file SVG lokal di `assets/<asset_id>.svg` / `assets-shared/objects/<asset_id>.svg` (atau `assets_to_generate[]` bila situasional memakai Kaggle). **DILARANG** mengganti benda spesifik dengan objek lain yang tidak nyambung.
  - Aksi visual langsung (*dilingkari, dicoret, putus, hujan, koin masuk, panah penunjuk*) wajib dianimasikan di `VisualBeatsScene.tsx` lewat `beats[].action_fx` (`draw_circle`, `cross_out`, `signal_cut`, `rain_drops`, `coin_drop`, `highlight_arrow`, `highlighter_swipe`) + `sync_keyword` agar sinkron dengan `word_timings.json`.
  - Untuk objek berbasis angka/teks presisi seperti **Kalender Dinding** (`kalender_dinding_kertas` / `widget: "calendar_dec_2026"`), gunakan komponen vektor SVG presisi Remotion agar tanggalnya tajam terbaca & lingkaran merah jatuh tepat pada tanggalnya.

### Hukum 3: Visualisasi Informasi Nyata (Dilarang Mengarang Persentase)

- **DILARANG** menampilkan diagram persentase atau angka statistik mengarang (seperti `85% vs 25%`) jika naskah hanya membahas nostalgia, perasaan, atau opini kualitatif.
- Pilih template visual berdasarkan jenis informasi pada dialog:
  1. `blueprint_callout`: Merakit komponen langkah demi langkah + garis panah *callout* label bagian benda.
  2. `process_flow`: Alur sebab-akibat atau tahapan kejadian (`Langkah 1 -> Langkah 2 -> Hasil`).
  3. `split_contrast`: Perbandingan visual dua era/konsep (misal: *Dulu: Bahan Alam + Rakit Sendiri* vs *Sekarang: Layar Sentuh + Instan*) menggunakan ikon komponen nyata, bukan bar persentase palsu.
  4. `data_comparison`: **HANYA** boleh dipakai jika naskah secara eksplisit menyebut angka/ukuran faktual (misal: `1.600 km/jam`, `11 hari`, `10.900 meter`).

### Hukum 4: Kunci Anti-Spoiler *Punchline*

- Teks judul besar, stempel komedi (`badge_stamp`), atau *reveal text* di layar **DILARANG** muncul sebelum kata kuncinya diucapkan dalam audio.
- Atur `start_sec` beat punchline tepat pada perkiraan detik kalimat lucu/klimaks Abah dimulai.

### Hukum 5: Anti-Pengulangan Aset, Variasi Latar Kaya & Cutaway Studio Berkala

- **Cutaway Studio Berkala (Wajib):** DILARANG menumpuk >3 scene `motion_graphic` berturut-turut tanpa kembali ke `studio_podcast` (saung ilustrasi `SaungStudioSvg`). Idealnya tiap 2–3 scene visual kembali ke obrolan Saung penuh, dan sisipkan `layout: "studio_cutback"` atau `pip_speaker: true` pada momen tanya-jawab/punchline di tengah scene `motion_graphic`.
- **Variasi Latar & Layout Kaya (Anti-Slideshow Polos):**
  - Variasikan `bg_theme` / `beats[].theme` antara `paper_warm`, `sage_nostalgia`, `sunset_sepia`, dan `dark_editorial` (dilengkapi grid editorial, *paper-grain pattern* ringan, siluet horison, bokeh lembut, dan rail progres di `VisualBeatsScene.tsx`).
  - Dilarang memakai `layout: "center_callout"` berulang berturut-turut. Kombinasikan layout berikut:
    - Layout klasik: `editorial_card` (aset + `card_points[]`), `split_contrast` (`contrast_left` vs `contrast_right`), `data_comparison` (khusus angka faktual), `studio_cutback`.
    - **6 Layout Editorial 2D SVG Baru (Zero WebGL, hemat Kaggle):**
      1. `vox_collage`: `PaperCutoutFrame` (`frame_style: "cutout"`) + selotip/bayangan kertas + `highlight_word` stabilo pada headline.
      2. `blueprint_callout`: Objek utama tanpa kotak pedestal + `callouts[]` (*animated SVG elbow leader-line* ke pill label).
      3. `diagram_flow` (atau `process_flow`): `flow_nodes[]` terhubung panah sebab-akibat SVG tergambar bertahap.
      4. `map_route`: Peta editorial SVG + `route_stops[]` + jalur putus-putus merah progresif (tanpa Mapbox/WebGL).
      5. `timeline_track`: Linimasa horizontal (16:9) / vertikal (9:16) dengan `milestones[]` menyala berurutan.
      6. `quote_highlight`: Kartu kutipan editorial besar dengan ikon tanda kutip tinta & stabilo kata kunci.
    - **Benda 3D (opsional per beat, bawaan 2D):** isi `render_mode: "3d"` + `model_3d: "koin"` atau `"teko"`, dan biarkan `layout`/`elements[]` 2D terisi agar bisa dikembalikan ke `"2d"`. Pakai hanya bila kreator mengizinkan 3D dan dialog membahas benda itu. Maksimal **2 beat per scene** dan model yang sama tidak diulang di scene lain; benda lain tetap memakai SVG.
  - Gunakan `highlight_word` + `highlight_at_sec` untuk menyapu stabilo pada kata kunci headline, serta `pivot` + `secondary_motion` (`bob`, `pendulum`, `steam`, `tilt_idle`) pada `elements[]` agar objek terasa hidup.
  - Tulis `headline` yang utuh dan informatif (`2–5` kata bermakna), **dilarang** memotong kalimat acak per-N-kata.
  - Hindari 2 beat berurutan dengan `layout` atau `transition` yang sama; 3 beat berurutan ditolak validator `scripts/01_manifest.py --strict-visual`.

- Jangan memakai aset gambar yang sama persis di lebih dari 1 scene dalam satu episode.
- Sisipkan potongan adegan `studio_podcast` singkat (**3–5 detik**) setiap **45–60 detik** segmen motion grafik untuk menampilkan ekspresi reaksi Cucu atau tawa Abah.

### Gerbang Wajib: Aturan Ketat Audit Sinkronisasi 4-Pass ("Ricek Berulang")

Sebelum pratinjau Web UI diserahkan ke pengguna maupun sebelum Stage 4 (`04_render_scenes.py`), manifest & hasil Whisper WAJIB lolos **`scripts/audit_av_sync.py --episode-id <ep_id> --strict`** hingga **0 error**:

1. **Pass 1 (Naskah & Fonetik TTS):** Pastikan `tts_text` memakai ejaan fonetik resmi (`kyuris`, `pofkes mousyen`), bebas label emosi `(...)`, bebas `[...]` bocor ke `display_text`, dan bebas istilah terlarang (`literally`, `jujurly`).
2. **Pass 2 (Subtitle & Batas Baris Whisper):** Pastikan seluruh baris dialog punya cakupan kata Whisper >= `72%`, tidak ter-split di tengah kata batas baris, dan alignment `displayText` → `word_timings` memakai DP/LCS monotonik (`subtitles.ts` & `pipelineRunner.ts`).
3. **Pass 3 (Lead-Time Visual `<= 1.5s` & Kunci Trigger):**
   - `beat.start_sec` **DILARANG** mendahului ucapan kata kunci topik/asetnya di `word_timings.json` lebih dari **`1.5 detik`** (`t_spoken - beat.start_sec <= 1.5s`). Gunakan `studio_cutback` atau visual klausa pembuka di awal kalimat sebelum masuk objek inti.
   - `highlight_at_sec`, `stamp_badge.appear_at_sec`, dan `action_fx.trigger_sec` wajib dikunci `>= t_spoken - 0.25s` dan berada di dalam rentang beat.
   - `studio_cutback` wajib sinkron dengan `speaker` aktif pada detik awal beat, dan `editorial_card` wajib punya `card_points[]` terisi.
4. **Pass 4 (Ricek Ulang Iteratif):** Setiap kali mengubah timing beat atau hasil Whisper, jalankan ulang `scripts/audit_av_sync.py --strict` sampai seluruh pass bernilai `0 error`. Stage 4 (`04_render_scenes.py`) otomatis menolak render jika audit gagal.

---

## 3. Aturan Rigging & Kamera Studio (`StudioPodcastScene` & `SaungStudioSvg`)

Scene `studio_podcast` secara default memakai panggung ilustrasi **`SaungStudioSvg`** (latar `remotion-studio/public/saung/latar.jpg` + karakter ilustrasi berlapis dari `remotion-studio/public/characters/` + 5 gimmick `rest`/`explain`/`sip_tea`/`wave`/`thumbs_up`), dengan fallback aset PNG berlapis (`assets-shared/characters/{abah,cucu}/` dan `assets-shared/studio/layout.json`) untuk `fast_compositor.py`. Sebelum `s01`, **`HookTeaserScene`** otomatis menampilkan **1–2 cuplikan dialog inti (`climax`/`story`, `<= 20.0s`)** dalam hitam-putih polos (`grayscale(1) contrast(1.14) brightness(0.94)`), vignette gelap halus, dan **flash `#FAF4EA`** (`4–5f`, tanpa teks label tambahan) baik di `16:9` maupun `9:16`:

1. **Kamera Terkunci ke Pembicara Aktif (*Speaker-Locked Framing*):**
   - **Landscape `16:9` (`1920×1080`):** Potong framing kamera secara dinamis mengikuti pergantian `speaker` pada setiap baris dialog (`24fps`, *hard cut* antar-closeup, ease `9f` dari/ke `wide`):
     - `speaker == "cucu"` -> `camera: "closeup_cucu"` (`1.85x` di `SaungStudioSvg` / `1.18x` di fallback PNG).
     - `speaker == "abah"` -> `camera: "closeup_abah"` (`1.85x` di `SaungStudioSvg` / `1.18x` di fallback PNG).
     - Saat jeda antar-dialog, mode `speaker_locked` **tetap menahan `closeup` pembicara terdekat** (tidak melompat balik ke `wide`); gunakan `camera_focus: "wide"` eksplisit pada baris dialog atau `camera_mode: "fixed"` bila ingin frame `wide` (`1.12x`).
   - **Vertikal `9:16` (`1080×1920`):** `closeup_abah` memakai `zoom 1.38x` dan `closeup_cucu` `1.25x` (agar tangan Ujang tetap masuk bingkai). Saat jeda antar-dialog, kamera tetap menahan closeup pembicara aktif/terdekat (tidak kembali ke `wide` karena `preserveAspectRatio="xMidYMid slice"` akan memotong kedua karakter keluar layar).
   - **Selingan reaksi:** kamera hanya boleh *close-up* ke pendengar sebagai reaksi singkat (**maks. `2.4 detik`**), tidak menutup akhir kalimat/punchline. Selingan menyeruput teh dipilih otomatis (`computeSipReactions()` di `hostPose.ts`) pada baris `>= 5.5 detik`; beri `camera_focus` eksplisit pada baris itu untuk mematikannya.
   - **Menatap kamera:** `look_at_camera: true` pada baris dialog membuat pembicara menatap penonton (sprite `*_kamera`, pergantian ditutup kedipan). Maksimal **1–2 baris per episode**, untuk kalimat yang ditujukan ke penonton. Saat `[laughs]` kepala kembali menyamping, dan selingan menyeruput teh otomatis mati di baris itu. Hindari dua baris berurutan dari pembicara yang sama karena kepala sempat menoleh di antaranya. Field ini mengatur arah kepala; bingkai tetap diatur `camera_focus`.
2. **Animasi Hidup Prosedural (Zero-GPU):**
   - **Kedipan, anggukan & napas:** diatur otomatis di `HostIllustration.tsx` dengan fase berbeda untuk Abah dan Ujang.
   - **Ekspresi & gestur (`hostPose.ts`):** `complaining` → alis mengeluh, `surprised`/`punchline`/`[gasps]` → kaget (Ujang), tag tawa (`<laugh>`/`[laughs]`) → tertawa tepat di posisi tag, `sip_tea`/`nostalgic` → memegang cangkir, `wave` → melambai. Gestur menjelaskan muncul `3` dari tiap `6` detik.
   - **DILARANG** menekuk lengan lewat kode; gestur baru = ilustrasi pose baru.
   - **Tutup Mulut saat Selesai Bicara:** Pastikan viseme kembali ke mulut tertutup (`mulut_tutup`) segera setelah `end_sec` baris dialog berakhir.

---

## 4. Kontrak Skema `episode_manifest.json` (Versi Visual v2)

Setiap scene motion grafik wajib mengikuti struktur `beats[]` berikut agar terbaca oleh `remotion-studio` maupun `scripts/fast_compositor.py`:

```json
{
  "scene_id": "s02",
  "type": "motion_graphic",
  "template": "blueprint_callout",
  "bg_theme": "paper_warm",
  "sfx_in": "whoosh_soft",
  "beats": [
    {
      "beat_id": "b01",
      "start_sec": 0.0,
      "end_sec": 4.2,
      "transition": "paper_wipe",
      "sfx": "paper_flip",
      "headline": "Mobil-mobilan Zaman Dulu",
      "sub_label": "Bukan Beli di Toko",
      "layout": "vox_collage",
      "elements": [
        {
          "asset_id": "bodi_jeruk_bali",
          "x": 960,
          "y": 540,
          "scale": 1.0,
          "enter_anim": "drop_spring",
          "callout": "Bodi: Kulit Jeruk Bali"
        }
      ]
    },
    {
      "beat_id": "b02",
      "start_sec": 4.2,
      "end_sec": 8.6,
      "transition": "zoom_through",
      "sfx": "pop_wood",
      "headline": "Rakit Sendiri dari Bahan Bekas",
      "layout": "blueprint_callout",
      "elements": [
        {
          "asset_id": "bodi_jeruk_bali",
          "x": 960,
          "y": 520,
          "scale": 1.0,
          "enter_anim": "hold_drift"
        },
        {
          "asset_id": "lidi_bambu",
          "x": 960,
          "y": 600,
          "scale": 0.95,
          "enter_anim": "slide_in_left",
          "callout": "As Roda: Lidi Bambu"
        },
        {
          "asset_id": "roda_sandal_jepit",
          "x": 820,
          "y": 635,
          "scale": 0.9,
          "enter_anim": "pop_bounce",
          "callout": "Roda: Sandal Jepit Bekas"
        }
      ]
    },
    {
      "beat_id": "b03",
      "start_sec": 8.6,
      "end_sec": 13.0,
      "transition": "card_flip_slide",
      "sfx": "sparkle_warm",
      "headline": "Hasil Karya Tangan Sendiri",
      "layout": "quote_highlight",
      "elements": [
        {
          "asset_id": "bodi_jeruk_bali",
          "x": 960,
          "y": 520,
          "scale": 1.05,
          "enter_anim": "drive_bounce"
        }
      ],
      "stamp_badge": {
        "text": "100% IMAJINASI",
        "appear_at_sec": 9.8
      }
    }
  ]
}
```

---

## 5. Katalog Sound FX (`assets-shared/audio/`) & Aturan Anti-Clutter

* **Bank SFX (CC0 / MIT, 48kHz normalized):**
  * **Transisi & Kertas:** `whoosh_soft`, `paper_flip`, `card_snap`, `brush_ink`, `whoosh_curtain`, `pop_wood`, `sparkle_warm`.
  * **Aksi & Tematik:** `coin_clink`, `scan_beep`, `notif_ping`, `stamp_thud`, `marker_swipe`, `marker_cross`, `marker_circle`, `glitch_cut`.
* **Auto-Mapping Sub-Event (`pipelineRunner.ts` & `04_render_scenes.py`):**
  * `beat.transition` otomatis memicu SFX transisi pelan (`volume ~0.14`) bila `beat.sfx` kosong (`start_sec > 0.25s`).
  * `highlight_at_sec` memicu `marker_swipe` (`~0.18`), `stamp_badge.appear_at_sec` memicu `stamp_thud` (`~0.20`), dan `action_fx.trigger_sec` memicu SFX tematik (`coin_drop -> coin_clink`, `cross_out -> marker_cross`, `draw_circle -> marker_circle`, `signal_cut -> glitch_cut`, `highlight_arrow -> marker_swipe`) (`~0.22`).
* **Cooldown Anti-Berisik (`1.2 detik`):** Engine otomatis menjaga jarak antar-SFX minimal `1.2s` dan mengutamakan SFX aksi/stempel berprioritas tinggi bila berdekatan dengan transisi.
