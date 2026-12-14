#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="/root/.nvm/versions/node/v24.12.0/bin:$ROOT_DIR/.venv/bin:$PATH"

echo "=== Cek Environment LXC saur-abah ==="
echo "Root dir     : $ROOT_DIR"
echo "CPU cores    : $(nproc)"
echo "MemAvailable : $(awk '/^MemAvailable:/ {printf "%.0f MB\n", $2/1024}' /proc/meminfo)"

for cmd in ffmpeg ffprobe node pnpm python3 rhubarb taskset nice ionice curl jq unzip git chromium; do
  if path=$(command -v "$cmd" 2>/dev/null); then
    echo "[OK]   $cmd -> $path"
  else
    echo "[MISS] $cmd"
  fi
done

echo ""
echo "=== Cek Python venv ($ROOT_DIR/.venv) ==="
if [ -x "$ROOT_DIR/.venv/bin/python" ]; then
  "$ROOT_DIR/.venv/bin/python" -c "import httpx, pydantic, edge_tts; print('[OK]   venv imports: httpx, pydantic, edge_tts')"
else
  echo "[MISS] .venv belum dibuat"
fi

echo ""
echo "=== Cek iGPU VA-API (/dev/dri/renderD128) ==="
if [ -e /dev/dri/renderD128 ]; then
  echo "[OK]   /dev/dri/renderD128 tersedia"
  if command -v vainfo >/dev/null 2>&1; then
    vainfo --display drm --device /dev/dri/renderD128 2>&1 | head -n 15 || true
  fi
else
  echo "[WARN] /dev/dri/renderD128 tidak ditemukan -> mode encode fallback ke libx264 -threads 2 -preset veryfast"
  echo "       Lihat docs/proxmox_lxc_igpu_passthrough.md untuk mengaktifkan passthrough di Proxmox."
fi

echo ""
echo "=== Cek Wrapper Guardrail ==="
"$ROOT_DIR/scripts/safe_run.sh" bash -c 'echo "[OK]   safe_run.sh aktif | Cpus_allowed_list=$(grep Cpus_allowed_list /proc/self/status | awk "{print \$2}") | NODE_OPTIONS=$NODE_OPTIONS"'
