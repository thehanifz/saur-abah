#!/usr/bin/env bash
set -euo pipefail

# Guardrail wrapper wajib untuk seluruh eksekusi berat di LXC CasaOS:
# - Batas keras maksimal 2 CPU core dari alokasi LXC (1 core terakhir dicadangkan untuk OS/CasaOS)
# - Prioritas CPU & I/O rendah (nice 10, ionice idle class 3)
# - Batas heap Node.js <= 3072 MB
# - Cek MemAvailable >= MIN_MEM_MB (default 2048 MB) sebelum mulai

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <command> [args...]" >&2
  exit 2
fi

MIN_MEM_MB="${MIN_MEM_MB:-2048}"

if ! [[ "$MIN_MEM_MB" =~ ^[0-9]+$ ]]; then
  echo "ERROR: MIN_MEM_MB harus berupa bilangan bulat positif, dapat: $MIN_MEM_MB" >&2
  exit 2
fi

mem_avail_kb=$(awk '/^MemAvailable:/ {print $2; exit}' /proc/meminfo)
if [ -z "${mem_avail_kb:-}" ]; then
  echo "ERROR: Gagal membaca MemAvailable dari /proc/meminfo" >&2
  exit 1
fi

mem_avail_mb=$((mem_avail_kb / 1024))
if [ "$mem_avail_mb" -lt "$MIN_MEM_MB" ]; then
  echo "GUARDRAIL ABORT: MemAvailable=${mem_avail_mb} MB < batas minimum ${MIN_MEM_MB} MB." >&2
  exit 12
fi

# Ekspansi daftar CPU aktif (mis. "0,2-3" -> "0,2") agar tetap 2 core meski Proxmox me-remap CPU saat reboot.
resolve_two_cores() {
  local raw=""
  if [ -r /sys/fs/cgroup/cpuset.cpus.effective ]; then
    raw=$(cat /sys/fs/cgroup/cpuset.cpus.effective)
  fi
  if [ -z "$raw" ]; then
    raw=$(awk '/^Cpus_allowed_list:/ {print $2; exit}' /proc/self/status)
  fi
  awk -v list="$raw" 'BEGIN {
    n = split(list, parts, ",");
    count = 0;
    for (i = 1; i <= n; i++) {
      if (index(parts[i], "-") > 0) {
        split(parts[i], rng, "-");
        for (c = int(rng[1]); c <= int(rng[2]); c++) {
          cpus[++count] = c;
        }
      } else if (parts[i] != "") {
        cpus[++count] = int(parts[i]);
      }
    }
    if (count >= 3) {
      printf "%d,%d", cpus[1], cpus[2];
    } else if (count == 2) {
      printf "%d,%d", cpus[1], cpus[2];
    } else if (count == 1) {
      printf "%d", cpus[1];
    } else {
      printf "0,1";
    }
  }'
}

PIN_CORES="${PIN_CORES:-$(resolve_two_cores)}"

export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=3072}"
# /usr/local/bin (rhubarb) tidak ada di PATH proses PM2, jadi ditambahkan eksplisit.
export PATH="/root/.nvm/versions/node/v24.12.0/bin:/root/.npm-global/bin:$PATH:/usr/local/bin"

cleanup_tmp() {
  if [ "${CLEAN_REMOTION_TMP:-0}" = "1" ]; then
    rm -rf /tmp/remotion-* /tmp/chromium-* 2>/dev/null || true
  fi
}

if [ "${CLEAN_REMOTION_TMP:-0}" != "1" ]; then
  exec taskset -c "$PIN_CORES" nice -n 10 ionice -c 3 "$@"
fi

# exec akan membuang trap EXIT, jadi mode bersih-bersih menjalankan command sebagai child:
# teruskan sinyal stop ke child, tunggu sampai selesai, lalu pertahankan exit code-nya.
trap cleanup_tmp EXIT
taskset -c "$PIN_CORES" nice -n 10 ionice -c 3 "$@" <&0 &
child_pid=$!
trap 'kill -TERM "$child_pid" 2>/dev/null || true' INT TERM HUP

status=0
wait "$child_pid" || status=$?
while kill -0 "$child_pid" 2>/dev/null; do
  status=0
  wait "$child_pid" || status=$?
done
exit "$status"
