# SYSTEM CONSTRAINTS & HARDWARE GUARDRAILS (WAJIB DIPATUHI AGY)

Server ini adalah LXC Debian (CasaOS) di atas Intel Core i3-8000T dengan layanan produksi lain yang berjalan bersamaan. Pelanggaran aturan di bawah dapat menyebabkan OOM Kill atau melumpuhkan CasaOS.

## 1. Batas Keras CPU (Maksimal 2 dari 3 Core)
- LXC memiliki alokasi 3 vCPU. Pipeline ini **HANYA BOLEH memakai maksimal 2 core** (Core 0 dan Core 1). Core 2 dicadangkan mutlak untuk OS, CasaOS, dan layanan lain.
- **WAJIB** menjalankan setiap proses render (Remotion, FFmpeg, Rhubarb, kompresi) melalui wrapper:
  ```bash
  taskset -c 0,1 nice -n 10 ionice -c 3 <command>
  ```
- Parameter wajib per tool:
  - **Remotion:** Selalu sertakan `--concurrency=2` dan `--gl` eksplisit (default `swangle`; `egl` lewat `REMOTION_GL=egl` bila `/dev/dri/renderD128` tersedia) dan jangan pernah biarkan auto-detect CPU core. Khusus scene/hook berisi `object_3d`, `04_render_scenes.py` otomatis memakai `angle-egl` karena `egl` tidak menyediakan WebGL2.
  - **FFmpeg:** Selalu gunakan hardware encoder `h264_vaapi` via `/dev/dri/renderD128`. Jika terpaksa software encoding (`libx264`), wajib set `-threads 2`.
  - **Python:** Jangan gunakan `multiprocessing` dengan jumlah worker > 2.

## 2. Batas Keras RAM (Maksimal 6 GB dari 10 GB Free)
- Total free RAM adalah ~10 GB. Worker pipeline tidak boleh melewati **6 GB RAM**.
- **DILARANG** merender video 12–18 menit dalam satu panggilan Remotion utuh. Wajib pecah render per scene (batas keras 85 detik per file MP4; target durasi scene ikut `pengaturan_generate_naskah_dan_voice.md`).
- Wajib set environment variable pada proses Node/Remotion:
  ```bash
  export NODE_OPTIONS="--max-old-space-size=3072"
  ```
- Wajib bersihkan folder cache sementara (`/tmp/remotion-*`, `/tmp/chromium-*`) di akhir setiap iterasi scene.
- Sebelum memulai render scene berikutnya, skrip wajib mengecek sisa memori (`/proc/meminfo`). Jika `MemAvailable < 2048 MB`, hentikan proses dengan exit code non-zero secara aman.

## 3. Larangan Library Berat di LXC Lokal
- **DILARANG KERAS** menginstal `torch`, `diffusers`, `transformers`, `onnxruntime-gpu`, `whisper` lokal skala besar, atau model AI generatif di dalam LXC.
- Semua inferensi AI berat (Image Generation, Background Removal berat, RVC) hanya boleh ditulis di folder `kaggle-worker/` untuk dijalankan di Kaggle GPU T4 x2.

## 4. Aturan Khusus Kaggle GPU T4 (Arsitektur Turing SM 7.5)
- Kode di `kaggle-worker/` **DILARANG** memakai `torch.bfloat16` atau `flash-attn` (tidak didukung T4).
- Wajib gunakan `torch.float16` atau kuantisasi 4-bit (`bitsandbytes` NF4).
- Wajib isolasi GPU secara eksplisit: `cuda:0` khusus generasi visual + `rembg`, `cuda:1` khusus inferensi RVC (opsional/warisan; alur standar memakai Gemini TTS tanpa RVC, `needs_rvc: false`).
- Wajib jalankan `torch.cuda.empty_cache()` setelah setiap batch 10 aset agar VRAM 16 GB tidak fragmentasi.

## 5. Standar Operasional `agy`
- Jangan pernah menghentikan atau memodifikasi container CasaOS/Docker lain di luar folder proyek `saur-abah/`.
- Sebelum mengeksekusi pipeline penuh, wajib buat dan lolos uji *smoke test* 10 detik terlebih dahulu untuk memverifikasi beban CPU/RAM.