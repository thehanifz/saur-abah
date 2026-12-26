# Kaggle Dual-T4 Burst Worker (Dataset + Batch Script Kernel)

Diadaptasi dari pola `/mnt/nvme/asmr-tools`: **tidak memakai browser manual dan tidak memakai Cloudflare Tunnel**.

## Cara Kerja
1. Isi `KAGGLE_API_TOKEN=KGAT_...` dan `KAGGLE_USERNAME=thehanifz` di `.env`.
2. Jalankan di LXC:
   ```bash
   .venv/bin/python scripts/03_kaggle_burst.py --episode-id ep009_tubuh_ayah_tempat_bermain
   ```
3. Skrip otomatis:
   - Upload `batch_meta.json` + WAV audio ke Private Dataset Kaggle (`thehanifz/saur-abah-burst-input`).
   - Push & eksekusi Batch Script Kernel (`thehanifz/saur-abah-burst-worker`, `enable_gpu: true`):
     - `GPU 0` (`CUDA_VISIBLE_DEVICES=0`): `SDXL fp16` (atau `Flux NF4`) + `rembg`, `torch.cuda.empty_cache()` tiap 10 aset.
     - `GPU 1` (`CUDA_VISIBLE_DEVICES=1`): `faster-whisper` (`float16`) untuk word-level timestamps akurat (+ RVC opsional bila Stage 2 fallback ke Edge TTS).
   - Kernel otomatis mati setelah selesai menulis `bundle.zip` + `summary.json` (hemat kuota mingguan).
   - LXC memantau status kernel, mengunduh hasil via `kaggle kernels output`, memverifikasi SHA-256, lalu mengekstrak `assets/*.png`, `word_timings.json`, (dan `audio_rvc/*.wav`) ke `episodes/<ep_id>/`.

## Aturan Operasional Permanen (Anti-Stuck `QUEUED`)
* Jika kernel Kaggle tertahan di status **`QUEUED` lebih dari 3 menit** (`--max-queue-sec 180`), **hentikan & bersihkan semua sesi aktif/queued terlebih dahulu** sebelum memulai ulang dari awal:
  ```bash
  .venv/bin/python -c "import sys; sys.path.insert(0,'scripts'); import pipeline_common; from kaggle.api.kaggle_api_extended import KaggleApi; ..."
  # atau hapus kernel yang tersangkut lalu push ulang:
  kaggle kernels delete -y thehanifz/saur-abah-burst-worker
  ```
* `scripts/03_kaggle_burst.py` juga menangani deteksi antrean lama untuk melakukan reset sesi bersih sebelum mulai ulang.
