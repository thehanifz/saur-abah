# Kaggle Dual-T4 Worker — Panduan Jalankan di Kaggle Notebook

Worker ini dirancang khusus untuk Kaggle GPU **T4 x2 (Turing SM 7.5, 2×16 GB VRAM)**:
- `cuda:0`: Generasi aset 2D (`SDXL fp16` default, atau `Flux.1-schnell NF4` dengan `IMAGE_BACKEND=flux_nf4`) + `rembg`, dengan `torch.cuda.empty_cache()` tiap 10 aset.
- `cuda:1`: Voice conversion RVC (`is_half=True`).
- **Tanpa** `torch.bfloat16` maupun `flash-attn`.

---

## 1. Persiapan Notebook di Kaggle
1. Pilih **Accelerator: GPU T4 x2** dan aktifkan **Internet On**.
2. Jika memakai RVC custom, pasang dataset model (`.pth` dan `.index` bernama `abah.pth`, `abah.index`, `cucu.pth`, `cucu.index`) di `/kaggle/input/abah-rvc-models/`.
   - Jika dataset RVC belum ada, worker default mengaktifkan `RVC_ALLOW_PASSTHROUGH=1` agar audio dasar tetap lolos tanpa crash.

---

## 2. Jalankan Sel di Kaggle Notebook

### Sel 1 — Install Dependensi & Cloudflare Tunnel (`cloudflared`)
```bash
!pip install -q fastapi uvicorn python-multipart pydantic diffusers transformers accelerate bitsandbytes safetensors rembg[gpu] pillow scipy soundfile rvc-python
!curl -sL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared
```

### Sel 2 — Salin `server.py` & Jalankan FastAPI + Cloudflare Tunnel
```python
import os, subprocess, time, re

os.environ["KAGGLE_WORKER_TOKEN"] = "ganti-dengan-token-rahasia-anda"
os.environ["IMAGE_BACKEND"] = "sdxl"  # atau "flux_nf4"
os.environ["RVC_MODELS_DIR"] = "/kaggle/input/abah-rvc-models"
os.environ["RVC_ALLOW_PASSTHROUGH"] = "1"

# Jalankan uvicorn di background
api_proc = subprocess.Popen(
    ["uvicorn", "server:app", "--host", "127.0.0.1", "--port", "8000"],
    stdout=open("/tmp/uvicorn.log", "w"),
    stderr=subprocess.STDOUT,
)

# Buka Quick Tunnel cloudflared
cf_proc = subprocess.Popen(
    ["cloudflared", "tunnel", "--url", "http://127.0.0.1:8000"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)

for line in cf_proc.stdout:
    m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", line)
    if m:
        print("KAGGLE_TUNNEL_URL =", m.group(0))
        break
```

---

## 3. Jalankan Client dari LXC CasaOS
Di terminal LXC (`/mnt/nvme/saur-abah`):
```bash
export KAGGLE_WORKER_TOKEN="ganti-dengan-token-rahasia-anda"
.venv/bin/python scripts/03_kaggle_burst.py \
  --episode-id ep001_waktu_cepat \
  --kaggle-url https://xxxx.trycloudflare.com
```
Setelah selesai mengunduh dan memverifikasi SHA-256 `bundle.zip`, skrip akan menampilkan reminder agar sesi Kaggle segera dimatikan untuk menghemat kuota GPU.
