---
name: editorial-svg-motion
description: Panduan gerak, komposisi 2D SVG/CSS, dan anti-monoton untuk scene motion graphic Remotion `saur-abah` (24fps, 16:9 & 9:16, ramah LXC 2-core / RAM <= 6 GB). Gunakan saat menyusun manifest visual, membangun komponen beat di `remotion-studio`, atau merancang aset SVG prosedural; WebGL hanya untuk layout `object_3d`.
---

# Editorial SVG Motion (`saur-abah`)

## 1. Kontrak Teknis & Batasan Keras
- **Sumber Token:** Wajib patuh pada `DESIGN.md` (warna `paper_warm`, `sage_nostalgia`, `sunset_sepia`, `dark_editorial`, tipografi `Liberation Sans` / `DejaVu Sans`, safe area 5%).
- **Frame Rate:** Hitung semua frame pada **24 fps** (`1s = 24f`, transisi standar `9f` = `0.375s`, beat `48f–132f`).
- **Budget LXC (2 core CPU, RAM <= 6 GB, `--concurrency=2`):**
  - **Three.js/WebGL hanya lewat layout `object_3d`** (lihat bagian 4). Di luar itu tetap **DILARANG**: karakter, saung, teks, peta, dan diagram selalu 2D.
  - **DILARANG** memakai CSS `backdrop-filter`, `filter: blur()` besar animasi per frame, SVG `<feTurbulence>`, atau runner eksternal (Bun/Playwright tambahan).
  - Animasi hanya boleh mengandalkan `transform` (`translate`, `scale`, `rotate`), `opacity`, `clipPath`, dan atribut SVG ringan (`strokeDashoffset`, `strokeDasharray`).

## 2. Hukum Rasa Gerak (*Motion Feel*)
1. **Snappy Entrance, Nol Membal Berlebihan:**
   - Default masuk: `spring({ fps, frame, config: { damping: 18, stiffness: 200, mass: 0.9 } })`.
   - Untuk elemen pop/stamp penekanan: `damping: 14, stiffness: 240`.
   - **DILARANG** animasi masuk memakai kurva linear atau `ease-in` lambat.
2. **Stagger Terstruktur:**
   - Elemen bersaudara (headline -> visual utama -> callout/label -> poin pendukung) masuk berurutan dengan jeda **`4f` (`~167ms`)** agar mata penonton dipandu, tidak muncul serentak.
3. **Transisi Antar-Beat (`9f` Overlap, Anti-Hard-Cut):**
   - `BeatTransitionLayer` hanya membungkus layer visual beat—**dilarang** merender ulang `<Audio>` atau subtitle selama window overlap `9f`.
   - Rotasikan transisi di setiap pergantian beat:
     - `paper_wipe` (sapuan kertas diagonal/horizontal + garis tepi tinta)
     - `zoom_through` (beat lama membesar tipis & memudar, beat baru masuk dari kedalaman)
     - `card_flip_slide` (geser lateral cepat + rotasi `±2.5deg`)
     - `iris_ink` (bukaan lingkaran/elips tinta)
     - `curtain_split` (belah tengah, khusus masuk ke `split_contrast`)
4. **Gerak Sekunder & Pivot (*Hinge + Lag*):**
   - Komponen SVG multi-bagian wajib menentukan titik engsel (`transformOrigin` eksplisit di sendi/dasar objek).
   - Bagian pengikut (*follower*) diberi fase tunda (`lag` `3f–5f`) atau osilasi sinus halus (`±1.5deg–3deg`) agar benda terasa hidup, bukan PNG beku.

## 3. Aturan Anti-Teks Polos & Anti-Monoton
- **Dilarang beat hanya teks + 1 PNG di pedestal kotak/lingkaran polos.** Setiap beat `motion_graphic` wajib memadukan minimal 1 elemen bergerak aktif:
  - `highlighter_swipe` pada kata kunci headline (sinkron dengan `highlight_word` / `highlight_at_sec`),
  - `leader_callout` / `blueprint_callout` (garis panah siku SVG menggambar ke label bagian benda),
  - `diagram_flow` (node kotak + panah penghubung SVG tergambar bertahap),
  - `map_route` / `timeline_track` (jalur putus-putus atau rel waktu bergerak), atau
  - `vox_collage` / `cutout` (bayangan kertas bertumpuk + stiker sudut tanpa kotak pedestal kaku).
- **Aturan Rotasi Otomatis:** Hindari 2 beat berurutan dengan `layout` atau `transition` yang sama; 3 beat berurutan ditolak validator `scripts/01_manifest.py --strict-visual` (`studio_cutback` dikecualikan dari hitungan layout). Transisi kembar diganti otomatis oleh `diversify_visual_beats()`, tetapi layout umumnya tidak, jadi variasikan sendiri.

## 4. Mode Visual *Clean-Room* (2D SVG Editorial)
- **Paper Cutout (`frame_style: "cutout"`):** Layer gambar/SVG diberi border kertas `#FAF4EA` (`6–8px`), rotasi mikro (`-2deg..2deg`), dan double-layer shadow offset hangat tanpa blur berat.
- **Blueprint / Diagram (`diagram_flow`, `blueprint_callout`):** Garis konstruksi `2px` dashed + titik simpul (`circle r=4`) + panah tergambar via `strokeDashoffset`.
- **Map & Timeline (`map_route`, `timeline_track`):** Jalur perjalanan atau kronologi tahun digerakkan via progres `strokeDashoffset` + penanda aktif yang *pulse* halus.
- **Benda 3D (`render_mode: "3d"` + `model_3d`):** pilihan per beat, bawaannya 2D. `layout` & `elements[]` 2D tetap diisi agar bisa dikembalikan dengan `render_mode: "2d"`; layout `object_3d` langsung juga berlaku sebagai 3D. `studio_cutback` selalu 2D. Tampilannya satu benda toon 3D berputar di tengah kanvas, dengan pilihan `"koin"` atau `"teko"`. Maksimal **2 beat per scene**, satu model tidak diulang di scene lain, dan hanya bila dialog membahas benda itu. Gaya: 3 tingkat bayangan datar, outline tinta `#261B14`, tanpa bayangan realtime/blur. Gerak wajib dihitung dari frame beat (jangan `useFrame`/jam). Renderer otomatis memakai `--gl=angle-egl` (iGPU) hanya untuk scene/hook yang memuatnya; engine `fast` tidak mendukung. Model baru ditambahkan di `components/three/Object3DCanvas.tsx`, `types.ts`, dan `pipeline_common.py`.
- **Quote Highlight (`quote_highlight`):** Kartu kutipan editorial besar dengan aksen tanda kutip tinta, highlight kata kunci, dan stempel waktu/konteks.

## 5. Rigging & Gimmick Karakter `SaungStudioSvg` & Cold-Open Hook
- **Karakter Ilustrasi Berlapis (`HostIllustration.tsx`, `hostPose.ts`):** saung memakai ilustrasi latar `remotion-studio/public/saung/latar.jpg` (`SaungIllustration.tsx`), sedangkan Abah & Ujang memakai PNG berlapis di `remotion-studio/public/characters/` (badan utuh per pose + kepala + mulut + kedipan). Lengan tidak pernah ditekuk lewat kode; detail di `DESIGN.md`.
- **Cold-Open Hook B&W (`HookTeaserScene.tsx`):** Sebelum `s01`, renderer & live preview otomatis menyisipkan `1–2` cuplikan dialog inti (`climax`/`story`, maks `20.0s` total) dalam hitam-putih polos (`grayscale(1) contrast(1.14) brightness(0.94)`), vignette gelap halus, dan **flash `#FAF4EA`** (`4–5f`) antar-klip maupun saat keluar ke `s01` — ringan di LXC 2-core (tanpa WebGL/`<feTurbulence>`/blur berat, tanpa teks label tambahan).
- **Gimmick & Kamera:** Tiap baris dialog dapat menyertakan `gimmick` (`"rest"`, `"explain"`, `"sip_tea"`, `"wave"`, `"thumbs_up"`) dan `camera_focus` (`"auto"`, `"wide"`, `"closeup_abah"`, `"closeup_cucu"`), serta `look_at_camera: true` (pembicara menatap penonton, maks. 1–2 baris per episode), selaras dengan pembawaan karakter di `character_lock.md` (Abah jenaka lewat celetukan/plesetan & peribahasa, tanpa tebak-tebakan; Ujang ekspresif, membantah-lalu-nurut, dan perhatian diam-diam ke Abah).
- **Mode Vertikal `9:16` (`1080×1920`):** Pada `isVertical`, kamera studio menahan `closeup_abah`/`closeup_cucu` (`1.38x` / `1.25x`) termasuk saat jeda antar-dialog (tidak kembali ke `wide` agar kedua karakter tidak terpotong `slice`). Di `VisualBeatsScene` dan widget vertikal, jaga kontainer konten di `bottom: 440` (`note` `440`) di atas subtitle (`SAFE_AREA.verticalBottom: 260`).
