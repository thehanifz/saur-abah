# Pengaturan Generate Naskah & Voice — POVcast Motion (`saur-abah`)

Dikunci bersama Kevin, 15 Desember 2026 (uji A/B ep004). Berlaku untuk episode berikutnya sampai Kevin mengubahnya.

## Pembagian kerja

- **L (Muse)**: menulis naskah (manifest) + generate voice per scene.
- **CasaOS**: generate aset (Kaggle burst) + render. Render di VM L terlalu lambat.
- Serah terima per episode: `episode_manifest.json` + `audio/sXX.wav` per scene, dikirim langsung ke `episodes/<episode_id>/` di CasaOS.

## Struktur naskah (anti-ribet)

- Long-form (`16:9`): **10–16 scene** (standar penuh **14–16 scene @ 50–60 detik** atau **versi padat 10 scene**, contoh acuan `ep009_tubuh_ayah_tempat_bermain`: `4` `studio_podcast` : `6` `motion_graphic`, ±`750–800` kata, `2–3` baris dialog per scene, idealnya maksimal `2` scene `motion_graphic` berturut-turut, batas keras `3`), jumlah **visual beats mengikuti durasi scene** (ideal 3–5 detik per beat, batas keras 2,0–5,5 detik).
- **Opening `s01` Long-Form (`16:9`) — Hangat & Tanpa Keluhan di `d001`:** Karena cold-open hook B&W otomatis sudah menarik minat dari tengah cerita, `s01` (`scene_role: "intro"`) wajib dibuka tenang & akrab di Saung (sapaan suasana sore, **properti perhatian kecil** Ujang seperti teh jahe/koyo hangat/pisang goreng, candaan lembut yang tidak kasar/sarkastik), **tanpa langsung masuk keluhan (`[complaining, animated]`) di `d001`**. Akhiri `s01` dengan jembatan halus menuju cerita utama di `s02`, dan jaga **callback properti kecil** dari `s01` di penutup `s10`.
- **Pola Cerita 10 Scene (Humor Realita + Refleksi, acuan `ep009`):** `s01` (studio `intro`: hangat + properti + jembatan) → `s02–s03` (motion `story`: realita lucu + logika praktis/bantahan Ujang) → `s04` (studio `story`: paribasa Sunda/peribahasa + salah paham ringan Ujang + makna) → `s05–s06` (motion `story`: saksi mata/nostalgia Abah era 1960–1990-an vs era digital) → `s07` (studio `story`: pembelaan batas realistis Ujang + jalan tengah Abah) → `s08–s09` (motion `climax`: refleksi inti & kesadaran Ujang) → `s10` (studio `closing`: aksi nyata + CTA `POVcast Motion`/`pofkes mousyen` + callback properti `s01`).
- Short (`9:16`, `1080×1920`): **4–6 scene**, total durasi **2–3 menit** (`±220–300` kata, `1` file WAV per scene `s01.wav..s06.wav`), dengan `s01` langsung hook tanpa basa-basi.
- **Cold-Open Hook B&W Otomatis (`16:9` & `9:16`):** `04_render_scenes.py` & live preview otomatis mengambil **1–2 potongan dialog asli** dari scene `climax`/`story` (`<= 20 detik`, B&W polos + flash) sebelum `s01` — **tidak perlu generate WAV tambahan** di Google AI Studio. Isi `hook_line_ids` (1–2 `line_id`, urut tayang) di manifest untuk memilih barisnya sendiri; hindari baris yang membocorkan jawaban.
- **Durasi scene:** standar penuh `50–60` detik, versi padat 10 scene `35–60` detik, Short `25–40` detik. Batas keras semua format `85` detik (Stage 4 menolak lebih dari itu).
- Generate voice sekali per scene (1 scene = 1 file WAV), upload 1:1 per scene, **tanpa potong WAV**; revisi per scene mudah.
- Cadangan bila naskah terpaksa 25–30 scene pendek: generate per batch 4–5 scene (5–6 batch), lalu split otomatis via Whisper/jeda (`scripts/prepare_uploaded_audio.py`).
- Tempo bicara aktual lebih pelan dari estimasi 130 wpm: scene ±115 kata menghasilkan 59–76 detik. Timing beats di manifest wajib disinkronkan ulang ke durasi WAV asli sebelum render (beat terakhir jangan sampai diam belasan detik).

## Voice: Google AI Studio (tanpa API)

- Model `gemini-3.8-flash-tts`, halaman Generate Speech, akun Google proyek. **Sesi jangan sampai logout.** Tanpa API key, tanpa ubah pengaturan akun.
- **Suara terkunci: Abah = Algenib, Cucu/Jang = Puck. Temperature 1.0** (hasil A/B: 0.85 suara Abah kurang berat, 0.6 kurang enak, 1.0 cocok). Temperature bersifat global di Model settings.
- **Satu suara satu style**: style tiap blok hanya mendeskripsikan pembicaranya sendiri. Menumpuk style dua karakter di semua blok menimbulkan konflik — dilarang.
- Style tetap, tidak diubah lagi antar-scene:
  - Puck (Cucu): "Energetic casual Indonesian young man in his early 20s, light conversational Bandung-Indonesian cadence, bright and lively podcast co-host rhythm. Natural spoken Indonesian, expressive but not theatrical."
  - Algenib (Abah): "Very old 75-year-old Indonesian grandfather, warm subtle Sundanese-Indonesian Bandung intonation, weathered raspy voice, slightly breathy, slow unhurried storytelling pace. Natural spoken Indonesian, expressive but not theatrical."
- **Emosi lewat teks dialog**, bukan style: tag ekspresi kurung siku di awal baris, mis. `[nostalgic, warm]`, `[curious]`, `[playful, chuckling]`, `[thoughtful, soft]`, `[laughs]`, `[warm, closing]`. Pemetaan dari field `emotion` manifest: warm→`[warm]`, curious→`[curious]`, complaining→`[complaining, animated]`, nostalgic→`[nostalgic, warm]`, surprised→`[surprised]`, thoughtful→`[thoughtful]`, reflective→`[thoughtful, soft]`, mischievous→`[playful, chuckling]`, laughing→`[laughing]`, closing→`[warm, closing]`. Tag inline `<laugh>`/`<sigh>`/`<gasp>`/`<short pause>` diubah jadi `[laughs]`/`[sighs]`/`[gasps]`/`[short pause]`.

## Metode efisien antar-scene (saran Kevin)

- Jangan bangun ulang blok tiap scene. Style dua karakter tetap; per scene cukup ganti teks dialog.
- Bila pembicara pertama naskah beda dari blok pertama saat ini: **hapus blok pertama** agar urutan berbalik. Blok kurang → tambah, blok lebih → hapus.
- Blok baru di UI mulai dengan Style kosong: isi sekali dengan style tetap karakternya.
- UI hanya punya slot Speaker 1/Speaker 2 bergantian per blok. Baris berurutan dengan suara sama: pakai blok dummy selang-seling, isi slot yang cocok, hapus dummy sebelum Run. Jangan gabung baris.

## Output voice

- WAV 24 kHz mono `pcm_s16le`, satu file per scene: `audio/s01.wav` … `audio/s14.wav`.
- `audio_manifest.json` menyertai: durasi per scene + total, sumber/model/temperature/suara.
- `timings.json` untuk Stage 3 dibuat dari durasi scene asli + batas baris estimasi proporsional teks (ditandai `timings_estimated: true`, belum whisper), `needs_rvc: false`.

## Perubahan kode oleh L (15 Des 2026)

- `scripts/03_kaggle_burst.py`: tambah definisi argumen `--assets-only` (satu baris). Sebelumnya `args.assets_only` dipakai di baris 355 tapi argumennya tidak pernah didefinisikan, sehingga Stage 3 crash sebelum jalan.
