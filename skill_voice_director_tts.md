# SKILL: Voice Director & Expressive TTS (`POVcast Motion`)

Dokumen ini adalah panduan kerja wajib bagi `agy` CLI untuk dua tugas utama pada proyek **POVcast Motion** (`saur-abah`):
1. **Voice Director (Stage 1):** Menyusun `episode_manifest.json` dengan dialog Bahasa Indonesia lisan yang natural, lengkap dengan `emotion` dan tag `[...]` per baris (style suara tetap).
2. **TTS Executor (Stage 2):** Menjalankan `scripts/02_audio_base.py` untuk menghasilkan audio WAV 24 kHz mono per scene menggunakan **Gemini 3.8 Flash TTS** (`gemini-3.8-flash-tts`) secara hemat resource di LXC Debian.

---

## 1. Profil Suara Permanen (Locked — Standar Muse)

Jangan ubah pasangan suara dasar ini agar identitas karakter konsisten di seluruh episode (sesuai `pengaturan_generate_naskah_dan_voice.md`):

* **Model:** `gemini-3.8-flash-tts`
* **Temperature:** `1.0` (hasil uji A/B: 0.85 suara Abah kurang berat, 1.0 paling pas)
* **Filler words:** `OFF` (hindari gumaman berbahasa Inggris)
* **Aturan "Satu suara satu style":** Style tiap blok **tetap** dan hanya mendeskripsikan pembicaranya sendiri (jangan menumpuk deskripsi dua karakter dan jangan mencampur emosi ke Style).
* **Speaker `Abah` (Usia 70-an):**
  * **Voice ID:** `Algenib`
  * **Base Style:** `Very old 75-year-old Indonesian grandfather, warm subtle Sundanese-Indonesian Bandung intonation, weathered raspy voice, slightly breathy, slow unhurried storytelling pace. Natural spoken Indonesian, expressive but not theatrical.`
* **Speaker `Cucu` (Usia 20-an):**
  * **Voice ID:** `Puck`
  * **Base Style:** `Energetic casual Indonesian young man in his early 20s, light conversational Bandung-Indonesian cadence, bright and lively podcast co-host rhythm. Natural spoken Indonesian, expressive but not theatrical.`

---

## 2. Aturan Penulisan Naskah Ekspresif (Wajib Dipatuhi `agy`)

1. **Panggilan & Dinamika Komunikasi 2 Arah (WAJIB KONSISTEN — Rujuk `character_lock.md`):**
   * **Kunci Karakter Penuh (`character_lock.md`):** Abah jenaka dan santai (humor/analogi muncul alami, tanpa kuota wajib per scene), bukan penceramah, ahli sejarah era 1960–1990-an, dan ahli peribahasa Indonesia/Sunda; Ujang banyak bicara dan ekspresif, berani membantah, mengeluh, penasaran, rentan FOMO, cenderung mencari jalan pintas, merespons humor secara natural, serta perhatian diam-diam kepada Abah.
   * **Abah memanggil Cucu** dengan panggilan **`Jang`** atau **`Ujang`**. Dilarang memakai `Ka`, `Raka`, atau sapaan kasar `maneh/manéh` dari Abah kepada Ujang.
   * **Cucu memanggil Abah** dengan **`Bah`** atau **`Abah`**.
   * **Komunikasi General 2 Arah (Bukan Satu Arah):** Podcast ini bersifat obrolan setara dua generasi. **Abah** berbagi pengalaman hidup, sejarah, dan kearifan zaman dulu, sedangkan **Cucu (`Jang`)** juga aktif menjadi penjelas ketika topik menyentuh teknologi modern, sistem digital, atau fenomena zaman sekarang yang di luar pemahaman generasi Abah.
   * **Opening Scene 1 (`s01`) & Cold-Open B&W Otomatis:**
     * **Cold-Open Hook B&W Otomatis (`16:9` & `9:16`):** Sebelum `s01`, live preview & renderer otomatis memotong **1–2 baris dialog inti** dari scene `climax`/`story` (`<= 20.0s`, hitam-putih polos + flash `#FAF4EA`, tanpa TTS baru dan tanpa label teks). Dilewati otomatis jika episode hanya 1 scene atau sudah punya `hook_source_scene_id` eksplisit.
     * **Long-Form `16:9`:** `s01` (`scene_role: "intro"`) wajib dibuka tenang, hangat, dan akrab di suasana Saung (sapaan sore, **properti perhatian kecil** Ujang seperti teh jahe hangat, koyo hangat, atau camilan, serta candaan lembut yang tidak kasar/sarkastik) **tanpa langsung masuk keluhan (`[complaining, animated]`) di `d001`**, karena rasa penasaran awal sudah dibawa cold-open B&W. Tutup `s01` dengan jembatan halus menuju cerita utama di `s02`, lalu bangun **callback properti kecil** tersebut di penutup `s10`.
     * **Short `9:16` (`2–3 menit`, `4–6` scene, `±220–300` kata total):** Dilarang basa-basi di `s01` (`scene_role: "hook"`); baris pertama langsung memicu konflik/hook dalam 3 detik pertama.
   * **Gimmick Pose (`gimmick` opsional):** Tiap baris dialog dapat menyertakan `gimmick` (`"rest"`, `"explain"`, `"sip_tea"`, `"wave"`, `"thumbs_up"`) untuk memilih pose ilustrasi karakter di `SaungStudioSvg`.
   * **Menatap Kamera (`look_at_camera: true`, opsional):** Pembicara menatap penonton selama baris itu; pendengar tetap menyamping. Pakai **maksimal 1–2 baris per episode**, untuk kalimat yang memang ditujukan ke penonton (sapaan, pertanyaan ke penonton, atau pesan penutup). Tertawa (`[laughs]`) otomatis kembali menyamping, dan selingan menyeruput teh tidak muncul di baris ini.
2. **Gaya Bahasa Sunda-Indonesia (Ramah Penonton Nasional):**
   * Komposisi wajib: **75–85% Bahasa Indonesia lisan santai**. Abah memakai sekitar **15–25%** kosakata/partikel Sunda akrab; Ujang sekitar **10%** agar tetap terdengar sebagai anak muda Bandung. Gunakan kosakata seperti *mah*, *téh*, *atuh*, *da*, *pisan*, *waé*, *ari*, *geuning*, *sok*, *nya*, dan *euy* secara alami.
   * **Abah** memakai sentuhan Sunda yang lebih hangat (**~15–25%**), sedangkan **Cucu** lebih ringan bergaya anak muda Bandung (**~10%**).
   * Inti penjelasan fakta/sains/cerita tetap menggunakan **Bahasa Indonesia yang mudah dipahami penonton se-Indonesia**.
3. **Emosi Lewat Teks Dialog (`[...]`), Bukan Kolom Style:**
   * Field `tts_text` berisi **tag ekspresi kurung siku** + **transkrip ucapan mentah**.
   * **Pemetaan `emotion` → tag kurung siku:** `warm`→`[warm]`, `curious`→`[curious]`, `complaining`→`[complaining, animated]`, `nostalgic`→`[nostalgic, warm]`, `surprised`→`[surprised]`, `thoughtful`→`[thoughtful]`, `reflective`→`[thoughtful, soft]`, `mischievous`→`[playful, chuckling]`, `laughing`→`[laughing]`, `closing`→`[warm, closing]`.
   * **DILARANG** menulis nama pembicara (`Abah:`) atau instruksi meta (`(sambil tertawa)`) di dalam `tts_text`.
4. **Aturan Fonetik `tts_text` vs `display_text`:**
   * **Di field `tts_text`:** Gunakan tanda aksen **`é`** untuk vokal taling (*téh*, *waé*, *éta*, *capé*, *ké*, *béré*), ejaan lisan (*enggak*, *kayak*, *gimana*, *lho*, *hape*), eja angka/satuan secara fonetik (*"seribu enam ratus kilometer per jam"*), serta **wajib ejaan fonetik wajib untuk akronim/brand**: `QRIS` → **`kyuris`**, `POVcast Motion` → **`pofkes mousyen`** (dilarang menulis `QRIS`, `POVcast`, atau `P-O-V cast Motion` di `tts_text`).
   * **Di field `display_text`:** Tulis bersih **tanpa tag `[...]` / `<...>` dan tanpa aksen `é`** (*teh*, *wae*, *eta*, *cape*), ejaan baku layar rapi (`QRIS`, `POVcast Motion`, *Wi-Fi*, tanda hubung rapat tanpa spasi) untuk subtitle dan teks layar.
   * **Larangan Istilah:** Istilah Gen-Z lebay seperti `literally` dan `jujurly` dilarang di `tts_text` maupun `display_text`.
   * **Aturan Humor Abah & Respons Ujang:** Humor Abah boleh berupa analogi lucu, celetukan, atau plesetan yang relevan, **tanpa tebak-tebakan**; jangan memaksakan jumlah candaan per scene. Ujang merespons secara emosional dan natural (`[sighs]`, heran, gemas, tertawa kecil, atau salah paham peribahasa), serta **dilarang menyebut/memvalidasi** label meta seperti `jokes bapak-bapak`.
5. **Kontrol Ekspresi di Dalam Teks:**
   * Reaksi vokal (format standar Muse kurung siku): `[laughs]`, `[sighs]`, `[gasps]`, `[short pause]`.
   * Sahutan latar serentak (*backchanneling*): gunakan tanda pipa `|...|`, contoh: `Kita BIKIN sendiri dari kulit jeruk Bali, |hah?| rodanya pakai sandal jepit bekas.`
   * Penekanan kata: gunakan huruf **KAPITAL** pada 1–2 kata kunci (`BIKIN`, `JADI`, `CEPAT`).
   * Jeda napas/berpikir: gunakan elipsis (`...`), terutama pada dialog Abah agar ritmenya terasa tenang dan tua.
6. **Struktur Scene & Audio (Anti-Ribet):**
   * Long-form target **14–16 scene** @ **50–60 detik/scene** (standar penuh) atau **versi padat 10 scene** (acuan **`ep009_tubuh_ayah_tempat_bermain`**: `4` studio : `6` motion, ±`750–800` kata, `2–3` baris dialog/scene, ±`64–87` kata/scene; `1 scene = 1 file WAV` utuh `audio/s01.wav..sXX.wav` tanpa potong manual, lalu diselaraskan memakai `faster-whisper` Kaggle jika perlu).
   * **Kerangka 10 Scene (Humor Realita + Refleksi, acuan `ep009`):** `s01` (studio `intro`: hangat + properti perhatian kecil + jembatan halus, *no-complaining* di `d001`) → `s02–s03` (motion `story`: penggambaran realita lucu + logika praktis/bantahan Ujang) → `s04` (studio `story`: paribasa Sunda/peribahasa + salah paham ringan Ujang + makna) → `s05–s06` (motion `story`: nostalgia saksi mata Abah era 1960–1990-an vs era digital) → `s07` (studio `story`: pembelaan batas realistis Ujang + jalan tengah Abah) → `s08–s09` (motion `climax`: refleksi inti & kesadaran Ujang) → `s10` (studio `closing`: aksi nyata + CTA `POVcast Motion`/`pofkes mousyen` + callback properti `s01`).
   * Scene studio (`studio_podcast`) dirender otomatis lewat panggung ilustrasi **`SaungStudioSvg`** (penampilan karakter dikunci di `character_lock.md` bagian 4) yang identik antara pratinjau Web Studio dan render final Remotion. Mode `speaker_locked` mengikuti pembicara aktif dengan close-up dan menahan pembicara terdekat saat jeda; `camera_focus` eksplisit tetap dapat mengatur framing.

---

## 3. Kontrak Format `episode_manifest.json` (Bagian Dialog — Acuan Opening Hangat `ep009`)

```json
{
  "episode_id": "ep009_tubuh_ayah_tempat_bermain",
  "title": "Tubuh Ayah, Tempat Main Paling Seru — POVcast Motion",
  "fps": 24,
  "resolution": [1920, 1080],
  "scenes": [
    {
      "scene_id": "s01",
      "type": "studio_podcast",
      "scene_role": "intro",
      "camera": "speaker_locked",
      "dialogues": [
        {
          "line_id": "d001",
          "speaker": "cucu",
          "emotion": "warm",
          "gimmick": "wave",
          "tts_text": "[warm] Sore, Bah... angin di saung lagi sejuk pisan ya. Nih aku bawain téh jahe hangat sama koyo hangat buat Abah, biar pundaknya enak.",
          "display_text": "Sore, Bah... angin di saung lagi sejuk pisan ya. Nih aku bawain teh jahe hangat sama koyo hangat buat Abah, biar pundaknya enak.",
          "pause_after_ms": 300
        },
        {
          "line_id": "d002",
          "speaker": "abah",
          "emotion": "warm",
          "gimmick": "sip_tea",
          "tts_text": "[warm] Alhamdulillah, nuhun pisan, Jang. Duduk atuh sini... emang paling nikmat sore-sore gini mah duduk tenang sambil nyeruput téh hangat. [playful, chuckling] Rasanya kayak semua capé ikut nguap... eh tapi dari tadi senyum-senyum sendiri, ada apa geuning?",
          "display_text": "Alhamdulillah, nuhun pisan, Jang. Duduk atuh sini... emang paling nikmat sore-sore gini mah duduk tenang sambil nyeruput teh hangat. Rasanya kayak semua cape ikut nguap... eh tapi dari tadi senyum-senyum sendiri, ada apa geuning?",
          "pause_after_ms": 350
        },
        {
          "line_id": "d003",
          "speaker": "cucu",
          "emotion": "warm",
          "gimmick": "explain",
          "tts_text": "[warm] [laughs] Enggak apa-apa, Bah, adem aja rasanya di sini. Jadi inget kemarin sore mampir ke rumah sepupuku... suasana ruang tamunya jauh pisan dari tenang kayak saung ini!",
          "display_text": "Enggak apa-apa, Bah, adem aja rasanya di sini. Jadi inget kemarin sore mampir ke rumah sepupuku... suasana ruang tamunya jauh pisan dari tenang kayak saung ini!",
          "pause_after_ms": 350
        }
      ]
    }
  ]
}
```

---

## 4. Implementasi Aktual Stage 2: `scripts/02_audio_base.py`

Kode lengkap Stage 2 kini dikelola langsung di [scripts/02_audio_base.py](scripts/02_audio_base.py) (tidak diduplikasi di dokumen ini agar tidak terjadi drift versi seperti `fps: 30` di kode lama).

Fitur utama di `scripts/02_audio_base.py`:
- Membaca `episodes/<ep_id>/episode_manifest.json` (`fps: 24` default dari `EpisodeManifest`).
- Mengunci aturan **Satu suara satu style** (`Abah` = `Algenib`, `Cucu` = `Puck`, `Temperature: 1.0`, alias speaker `cucu`/`raka`/`ujang`/`jang`).
- Mengonversi tag `<laugh>`/`<sigh>`/`<gasp>`/`<short pause>` menjadi `[laughs]`/`[sighs]`/`[gasps]`/`[short pause]` dan menjaga agar arah emosi tidak bocor ke ucapan TTS.
- Menyimpan output WAV 24 kHz mono + `audio/audio_manifest.json` + `timings.json` (`needs_rvc: false` untuk Gemini TTS), serta idempoten per scene kecuali diberi `--force` atau `--scene`.

---

## 5. Perintah Eksekusi Standar di LXC (Guardrail 2 Core)

```bash
# Jalankan lewat wrapper guardrail 2 core (safe_run.sh)
./scripts/safe_run.sh .venv/bin/python scripts/02_audio_base.py \
  --episode-id ep008_jebakan_niat_baik_short --dry-run

# Render seluruh scene lewat API Gemini TTS (atau --engine auto)
./scripts/safe_run.sh .venv/bin/python scripts/02_audio_base.py \
  --episode-id ep008_jebakan_niat_baik_short --engine auto

# Render ulang 1 scene spesifik jika intonasi kurang pas
./scripts/safe_run.sh .venv/bin/python scripts/02_audio_base.py \
  --episode-id ep008_jebakan_niat_baik_short --scene s02 --force
```