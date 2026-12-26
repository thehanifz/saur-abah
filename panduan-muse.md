# Panduan Wajib AI Partner (`POVcast Motion` / `saur-abah`)

Dokumen ringkas ini WAJIB dibaca dan dipatuhi oleh setiap AI partner sebelum menyentuh kode, naskah, aset, maupun mengeksekusi pipeline di `/mnt/nvme/saur-abah`.

---

## 1. 10 Dokumen & Skill Wajib Dibaca Lebih Dulu

1. [DESIGN.md](DESIGN.md) — Sistem desain visual & gerak resmi (*POVcast Motion*: kanvas 24fps, safe area 5%, palet 4 tema, tipografi 1080p, karakter, layout, dan motion tokens).
2. [.agents/skills/editorial-svg-motion/SKILL.md](.agents/skills/editorial-svg-motion/SKILL.md) — Aturan gerak `24fps`, transisi overlap `9f`, 6 layout 2D SVG editorial, larangan `<feTurbulence>`, dan WebGL terbatas pada layout `object_3d`.
3. [system_constraints_hardware_guardrails.md](system_constraints_hardware_guardrails.md) — Batas keras CPU (2 core), RAM (<= 6 GB), dan arsitektur GPU Kaggle Dual-T4 (situasional).
4. [prd_cerita_dari_abah.md](prd_cerita_dari_abah.md) — Arsitektur 5 Stage, rasio sekitar 30–40% Studio Saung : 60–70% Motion Graphic, dan kontrak episode.
5. [pengaturan_generate_naskah_dan_voice.md](pengaturan_generate_naskah_dan_voice.md) — Standar Muse (14–16 scene @ 50–60s, `1 WAV/scene`, `Temperature 1.0`, *Satu suara satu style*, tag `[emosi]`).
6. [character_lock.md](character_lock.md) — Kunci karakter Abah & Ujang/Cucu (celetukan/plesetan tanpa tebak-tebakan, ahli sejarah & peribahasa, pola bantah-ngeluh-nurut, dan 5 lapisan pelengkap Ujang).
7. [skill_voice_director_tts.md](skill_voice_director_tts.md) — Kontrak dialog (`Abah` memanggil `Jang`, `Cucu` memanggil `Bah`/`Abah`, 75–85% Indonesia + 15–25% Sunda, `tts_text` aksen `é` vs `display_text` bersih).
8. [skill_visual_director.md](skill_visual_director.md) — 5 Hukum Visual (`beats[]` 2.0–5.5s, *Noun & Action Coverage* via SVG lokal + motion, `action_fx`, anti-spoiler, variasi layout & cutaway Saung berkala).
9. [.agents/skills/kaggle-burst-operations/SKILL.md](.agents/skills/kaggle-burst-operations/SKILL.md) — Runbook Kaggle Dual-T4 situasional (`QUEUED > 3 menit`, path `.venv/bin/kaggle` tanpa `.resolve()`, invarian `float16`).
10. [.agents/rules/kaggle-queue-reset.md](.agents/rules/kaggle-queue-reset.md) — Aturan reset antrean Kaggle.

---

## 2. Yang WAJIB / Boleh Dilakukan

### A. Pipeline & Hardware
* Selalu jalankan skrip Python/build Web Studio melalui wrapper guardrail:
  `./scripts/safe_run.sh .venv/bin/python scripts/<script>.py ...`
* Gunakan `--engine remotion` untuk Stage 4 agar **Pratinjau Web Studio dan MP4 final 100% identik** (render lewat Web Studio otomatis memakai `REMOTION_GL=egl` bila `/dev/dri/renderD128` tersedia; bila `04_render_scenes.py` dijalankan langsung, default-nya `swangle`, jadi set `REMOTION_GL=egl` sendiri bila ingin memakai iGPU).
* Sebelum Stage 3/4, validasi manifest & sinkronisasi dengan:
  `.venv/bin/python scripts/01_manifest.py --episode-id <ep_id> --strict-visual --strict-sync`
  serta gerbang wajib 4-pass ("Ricek Berulang"):
  `.venv/bin/python scripts/audit_av_sync.py --episode-id <ep_id> --strict` (otomatis menjaga visual lead-time `<= 1.5s` dan fonetik TTS bersih sebelum Web UI & Stage 4).
* Bila membuat perubahan kode/UI/server, jalankan tes lengkap (`pytest tests/`, `pnpm --dir studio-web run typecheck`, `pnpm --dir studio-web test`, `pnpm --dir remotion-studio exec tsc --noEmit`), build lewat `./scripts/safe_run.sh pnpm --dir studio-web run build`, lalu restart **hanya** `pm2 restart saur-abah-studio`.

### B. Naskah & Suara (Standar Muse)
* **Cold-Open Hook B&W Otomatis (`16:9` & `9:16`):** Sebelum `s01`, live preview `studio-web` dan renderer (`04_render_scenes.py` → `scenes/scene_000_hook.mp4`, disisipkan di depan `concat.txt` pada Stage 5) otomatis mengambil **1–2 potongan dialog asli** dari scene `climax`/`story` (`<= 20 detik` total, B&W polos + flash `#FAF4EA`, tanpa label teks & **tanpa perlu generate TTS tambahan**). Untuk memilih sendiri, isi `hook_line_ids` (1–2 `line_id`, urut tayang) di tingkat atas manifest; utamakan cara ini agar jawaban cerita tidak bocor. Otomatis dilewati bila episode hanya 1 scene atau sudah punya scene `hook` eksplisit (`hook_source_scene_id`).
* **Long-Form (`16:9`):** target **10–16 scene** (standar penuh `14–16 scene @ 50–60 detik` atau **versi padat 10 scene**, acuan `ep009_tubuh_ayah_tempat_bermain`: `4` studio : `6` motion, ±`750–800` kata), **1 file WAV utuh per scene** (`audio/s01.wav..sXX.wav`). Setelah cold-open B&W otomatis, `s01` (`scene_role: "intro"`) wajib dibuka tenang & hangat di Saung (sapaan suasana + properti perhatian kecil Ujang + candaan lembut tidak kasar/sarkastik, **tanpa langsung keluhan di `d001`**), diakhiri jembatan halus ke `s02` dan **callback properti kecil** di `s10`.
* **Short (`9:16`, `1080×1920`):** target **2–3 menit** (**4–6 scene**, `±220–300 kata` total, `1` WAV per scene), tetap padat tanpa basa-basi dengan cold-open B&W otomatis di depan `s01`.
* Tanpa potong WAV manual; sinkronkan baris dialog & `words` menggunakan `faster-whisper` Kaggle (`scripts/align_scene_whisper.py`).
* Voice terkunci: `Abah` = `Algenib`, `Cucu/Jang` = `Puck`, model `gemini-3.8-flash-tts`, **Temperature `1.0`**, **Filler words `OFF`**.
* **Satu suara satu style**: kolom Style tiap karakter memakai style tetap saja (jangan menumpuk dua karakter atau mencampur emosi). Emosi & reaksi vokal ditulis di `tts_text` pakai kurung siku (`[warm]`, `[nostalgic, warm]`, `[laughs]`, `[sighs]`, `[gasps]`, `[short pause]`) plus aksen `é` (`téh`, `waé`, `éta`, `capé`), dan **wajib fonetik resmi** (`QRIS` → `kyuris`, `POVcast Motion` → `pofkes mousyen`). `display_text` wajib bersih tanpa tag `[...]` maupun aksen `é`, serta bebas `literally`/`jujurly`.

### C. Visual & Generate Aset
* Scene `studio_podcast` kini memakai panggung ilustrasi **`SaungStudioSvg`** (karakter ilustrasi berlapis Abah & Ujang di `remotion-studio/public/characters/` + 5 gimmick) secara default dengan kamera `speaker_locked` (`16:9`: `1.12x` wide / `1.85x` closeup, menahan pembicara terdekat saat jeda dan `camera_focus` eksplisit dapat override; `9:16`: `1.38x` Abah / `1.25x` Ujang, closeup pembicara aktif/terdekat dengan selingan minum teh pendengar maks. `2.4 detik`, tanpa kembali ke `wide` kosong), serta `studio_cutback` / `pip_speaker: true` yang sinkron. Tetap dilarang menumpuk `> 3` scene `motion_graphic` tanpa kembali ke `studio_podcast` penuh atau `studio_cutback`.
* **Menatap Kamera (`look_at_camera: true`, per baris dialog):** pembicara menatap penonton selama baris itu. Pakai maksimal **1–2 baris per episode**, hanya untuk kalimat yang ditujukan ke penonton (sapaan, pertanyaan ke penonton, pesan penutup). Jangan dipakai di baris yang mengandalkan ekspresi mengeluh/kaget Ujang, karena wajah kamera hanya punya satu ekspresi.
* **Noun & Action Coverage (Full 2D SVG Lokal sebagai Jalur Utama):** Setiap kata benda/adegan konkret yang terucap di dialog wajib punya `asset_id` unik (target 3–4 aset unik per scene motion >=45s, **tanpa mengulang aset lintas scene**) yang dibuat langsung sebagai vektor SVG bersih di `episodes/<ep_id>/assets/<asset_id>.svg` atau aset bersama di `assets-shared/objects/<asset_id>.svg`, dengan `assets_to_generate: []`.
* **Variasi Layout 2D SVG & Transisi `9f` (Tanpa Generate Gambar Kaggle Secara Default):** Utamakan layout editorial Remotion (`vox_collage`, `blueprint_callout`, `diagram_flow`, `map_route`, `timeline_track`, `quote_highlight`, `editorial_card`, `split_contrast`, `studio_cutback`, serta `object_3d` / `render_mode: "3d"` opsional, maks. 2 beat per scene) dengan rotasi transisi `9f` (`paper_wipe`, `zoom_through`, `card_flip_slide`, `iris_ink`, `curtain_split`), `highlight_word` stabilo pada headline, serta `frame_style: "cutout"` & `pivot`/`secondary_motion` (`bob`, `pendulum`, `steam`, `tilt_idle`).
* **Prompt Aset Kaggle (Situasional Saja):** Hanya isi `assets_to_generate[]` jika memang dibutuhkan ilustrasi raster organik yang sulit digambar via SVG lokal. `STYLE_SUFFIX` & latar putih solid `#FFFFFF` sudah tersimpan **statis di [kaggle-worker/burst_kernel.py](kaggle-worker/burst_kernel.py)** — cukup tulis deskripsi fisik objek tunggal berbahasa Inggris secara spesifik. Bila memakai PNG hasil Kaggle, selalu audit rasio alpha & periksa visualnya.
* **Aksi & Grafik Presisi Lokal:** Jangan mengandalkan gambar statis kedap-kedip untuk aksi atau teks padat (mis. kalender). Gunakan `beats[].action_fx` (`draw_circle`, `cross_out`, `signal_cut`, `rain_drops`, `coin_drop`, `highlight_arrow`, `highlighter_swipe`) yang tersinkron `sync_keyword` ke `word_timings.json`, serta `widget: "calendar_dec_2026"` untuk kalender vektor presisi di Remotion.
* **Katalog Sound FX & Cooldown `1.2s`:** Gunakan SFX organik terkurasi di `assets-shared/audio/` (`whoosh_soft`, `paper_flip`, `card_snap`, `brush_ink`, `whoosh_curtain`, `pop_wood`, `sparkle_warm`, `coin_clink`, `scan_beep`, `notif_ping`, `stamp_thud`, `marker_swipe`, `marker_cross`, `marker_circle`, `glitch_cut`). Engine otomatis memetakan `transition`, `highlight_at_sec`, `action_fx.trigger_sec`, dan `stamp_badge.appear_at_sec` dengan jeda anti-berisik `1.2 detik`.

### D. Operasi Kaggle (Situasional)
* **Jalur Utama Tanpa Generate Gambar:** Bila `assets_to_generate` kosong (`[]`) dan `needs_rvc: false`, jalankan `03_kaggle_burst.py --whisper-only` (atau `--force-whisper`) bila butuh `word_timings.json` presisi dari `faster-whisper`. Tanpa `--force-whisper` dan tanpa aset/RVC, Stage 3 otomatis `SKIP` (`gemini_tts_active_no_assets`).
* Untuk generate aset raster saja tanpa memutar ulang Whisper, gunakan flag `--assets-only`.
* Aturan reset anti-macet: `03_kaggle_burst.py` otomatis menghentikan/menghapus seluruh sesi (`kaggle kernels delete -y <kernel>`) dan memulai ulang bila `QUEUED > 3 menit` (`--max-queue-sec 180`).

---

## 3. Yang DILARANG Keras Dilakukan

* **DILARANG** menginstal library AI/ML berat di LXC lokal (`torch`, `diffusers`, `transformers`, `onnxruntime-gpu`, `whisper` lokal).
* **DILARANG** merender video panjang (12–18 menit) dalam satu panggilan Remotion utuh atau membuka `--concurrency > 2`; render wajib per scene (maks. `85s`) dan cache `/tmp/remotion-*` wajib dibersihkan.
* **DILARANG** memakai `torch.bfloat16`, `flash-attn`, atau mengirim argumen tuple `providers` ke `rembg.new_session("u2net")` di `kaggle-worker/burst_kernel.py`.
* **DILARANG** membaca, mencetak ke log/chat, atau meng-commit isi `.env` maupun token API (`GEMINI_API_KEY`, `KAGGLE_API_TOKEN`, `KAGGLE_WORKER_TOKEN`).
* **DILARANG** menyentuh, menghentikan, atau mengubah container Docker maupun proses PM2 lain di luar proyek `saur-abah`.
* **DILARANG** memakai `ApiCancelKernelSessionRequest` untuk membatalkan Kaggle yang macet — wajib pakai `kaggle kernels delete -y <owner>/<slug>`.
* **DILARANG** memotong `headline` beat secara acak per-N-kata, mengarang bar persentase palsu (`[Hukum 3]`), memunculkan `stamp_badge` sebelum punchline (`[Hukum 4]`), atau mengganti benda konkret yang disebut dialog dengan objek tidak nyambung.

---

## 4. Template Prompt Siap Pakai untuk AI Lain

```text
Baca 10 file panduan wajib di repo /mnt/nvme/saur-abah terlebih dahulu:
1. DESIGN.md
2. .agents/skills/editorial-svg-motion/SKILL.md
3. panduan-muse.md
4. system_constraints_hardware_guardrails.md
5. pengaturan_generate_naskah_dan_voice.md
6. character_lock.md
7. skill_voice_director_tts.md
8. skill_visual_director.md
9. .agents/skills/kaggle-burst-operations/SKILL.md
10. .agents/rules/kaggle-queue-reset.md

Patuhi seluruh batasan hardware (safe_run.sh, 2 core, no local ML libs, no feTurbulence, WebGL hanya layout object_3d), kunci karakter (character_lock.md), standar suara Muse (Temperature 1.0, Satu suara satu style, tag [emosi], fonetik kyuris/pofkes mousyen), desain & full motion 2D SVG lokal (transisi 9f, 6 layout 2D baru, highlight_word, assets/*.svg tanpa wajib generate gambar Kaggle), 5 Hukum Visual (noun/action coverage, action_fx, Kaggle situasional & max 3m QUEUED reset), serta gerbang audit 4-pass (`scripts/audit_av_sync.py --strict`, visual lead-time <= 1.5s). Jangan sentuh layanan di luar saur-abah atau bocorkan .env.

Tugas Anda sekarang: <tulis tugas di sini>
```
