# Panduan Aktivasi Intel UHD 630 iGPU Passthrough (`/dev/dri/renderD128`) di Proxmox & LXC CasaOS

Dokumen ini menjelaskan langkah mengaktifkan hardware acceleration Intel VA-API (`h264_vaapi`) dari host Proxmox VE ke dalam container LXC Debian (CasaOS) untuk pipeline `saur-abah`.

> **Catatan:** Selama `/dev/dri/renderD128` belum muncul di dalam LXC, pipeline `05_final_mix.py` otomatis memakai fallback aman CPU `libx264 -threads 2 -preset veryfast` di bawah `taskset -c 0,1`.

---

## Langkah 1 — Verifikasi di Host Proxmox VE (SSH ke Host, bukan LXC)

1. Pastikan driver i915 aktif dan render node tersedia di host Proxmox:
   ```bash
   ls -la /dev/dri
   ```
   Output normalnya menampilkan `card0` (atau `card1`) dan `renderD128`:
   ```text
   crw-rw---- 1 root video  226,   0 ... card0
   crw-rw---- 1 root render 226, 128 ... renderD128
   ```
2. Catat angka **GID** grup `video` dan `render` di host (nanti dipakai jika LXC unprivileged):
   ```bash
   getent group video render
   ```
3. Cek ID container LXC CasaOS Anda:
   ```bash
   pct list
   ```
   Misalkan CTID LXC Anda adalah `100` (ganti `<CTID>` dengan ID sebenarnya).

---

## Langkah 2 — Konfigurasi Passthrough di `/etc/pve/lxc/<CTID>.conf`

Cek apakah LXC bersifat **unprivileged** (`unprivileged: 1`) atau **privileged**:
```bash
cat /etc/pve/lxc/<CTID>.conf
```

### Opsi A: LXC Privileged (`unprivileged: 0` atau tidak ada baris `unprivileged: 1`)
Tambahkan baris berikut ke `/etc/pve/lxc/<CTID>.conf`:
```ini
lxc.cgroup2.devices.allow: c 226:0 rwm
lxc.cgroup2.devices.allow: c 226:128 rwm
lxc.mount.entry: /dev/dri dev/dri none bind,optional,create=dir
```

### Opsi B: LXC Unprivileged (`unprivileged: 1`) — Direkomendasikan di Proxmox Modern
Di Proxmox VE 8+, cara paling bersih adalah memakai `dev0` / `dev1` langsung (atau `lxc.mount.entry` + `idmap`):

**Cara paling ringkas (Proxmox VE 8+):**
```ini
dev0: /dev/dri/card0,gid=44
dev1: /dev/dri/renderD128,gid=104
```
*(Sesuaikan `gid=44` dengan GID `video` di dalam LXC dan `gid=104` dengan GID `render` di dalam LXC — cek di LXC dengan `getent group video render`).*

**Atau cara manual `lxc.cgroup2` + `idmap` (jika `dev0`/`dev1` tidak dipakai):**
```ini
lxc.cgroup2.devices.allow: c 226:0 rwm
lxc.cgroup2.devices.allow: c 226:128 rwm
lxc.mount.entry: /dev/dri/renderD128 dev/dri/renderD128 none bind,optional,create=file
lxc.mount.entry: /dev/dri/card0 dev/dri/card0 none bind,optional,create=file
```
Pastikan user di LXC yang menjalankan render (mis. `root` atau user lain) masuk ke grup `render` dan `video`, atau UID/GID termap sesuai `getent group video render` di host vs container.

---

## Langkah 3 — Restart LXC dari Host Proxmox

```bash
pct reboot <CTID>
```

---

## Langkah 4 — Verifikasi di Dalam LXC CasaOS

Masuk kembali ke terminal LXC dan jalankan:

1. Cek device passthrough:
   ```bash
   ls -la /dev/dri/
   ```
   Harus muncul `/dev/dri/renderD128`.

2. Install paket driver Intel VA-API di dalam LXC (Debian):
   ```bash
   apt-get update && apt-get install -y intel-media-va-driver-non-free vainfo libva-drm2
   ```
   *(Jika repo `non-free` belum aktif, `intel-media-va-driver` dari `main` juga bisa digunakan, namun `non-free` memberi dukungan Intel Quick Sync / encode lengkap untuk Coffee Lake UHD 630).*

3. Uji `vainfo`:
   ```bash
   vainfo --display drm --device /dev/dri/renderD128
   ```
   Pastikan muncul `VAEntrypointEncSlice` untuk profil `VAProfileH264Main` / `VAProfileH264High`.

4. Uji encode FFmpeg VA-API 2 detik (mematuhi guardrail 2 core):
   ```bash
   taskset -c 0,1 nice -n 10 ffmpeg -y -vaapi_device /dev/dri/renderD128 \
     -f lavfi -i testsrc=duration=2:size=1920x1080:rate=30 \
     -vf 'format=nv12,hwupload' -c:v h264_vaapi -qp 20 /tmp/test_vaapi.mp4 && rm -f /tmp/test_vaapi.mp4
   ```

Jika tes di atas sukses, jalankan kembali `./scripts/check_env.sh` di `/mnt/nvme/saur-abah` — `05_final_mix.py` akan otomatis mendeteksi `/dev/dri/renderD128` dan beralih dari `libx264` ke `h264_vaapi`.
