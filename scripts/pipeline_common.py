"""Shared schemas, path-safety helpers, status tracking, and hardware guardrails."""

from __future__ import annotations

import ctypes
import json
import os
import platform
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

ROOT_DIR = Path(__file__).resolve().parent.parent
DOTENV_PATH = ROOT_DIR / ".env"
EPISODES_DIR = ROOT_DIR / "episodes"
ASSETS_SHARED_DIR = ROOT_DIR / "assets-shared"
REMOTION_DIR = ROOT_DIR / "remotion-studio"
SAFE_RUN_SH = ROOT_DIR / "scripts" / "safe_run.sh"

SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$")
_TAG_RE = re.compile(r"<[^>]+>|\[[^\]]+\]")
_BROKEN_HYPHEN_RE = re.compile(r"(?<=\w)\s+-(?=\w)|(?<=\w)-\s+(?=\w)")

STUDIO_EMPHASIS_EMOTIONS = frozenset(
    {"complaining", "surprised", "mischievous", "punchline", "closing"}
)


def load_dotenv(env_path: Path = DOTENV_PATH) -> None:
    """Load KEY=VALUE pairs from .env into os.environ without overriding existing vars."""
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if len(val) >= 2 and ((val[0] == val[-1] == '"') or (val[0] == val[-1] == "'")):
            val = val[1:-1]
        if key:
            os.environ.setdefault(key, val)

    # Backward-compat: bila user menyimpan token KGAT_ di KAGGLE_WORKER_TOKEN
    if not os.environ.get("KAGGLE_API_TOKEN"):
        legacy_tok = os.environ.get("KAGGLE_WORKER_TOKEN", "").strip()
        if legacy_tok.startswith("KGAT_"):
            os.environ["KAGGLE_API_TOKEN"] = legacy_tok


load_dotenv()


def clean_subtitle_text(text: str) -> str:
    """Strip Gemini TTS vocal tags (<laugh>, <sigh>, |...|) and repair split hyphen spacing."""
    cleaned = _TAG_RE.sub(" ", text)
    cleaned = cleaned.replace("|", "")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return _BROKEN_HYPHEN_RE.sub("-", cleaned)


def get_tts_text(line: DialogueLine | dict[str, Any]) -> str:
    """Return phonetic TTS text, falling back to text or display_text."""
    if isinstance(line, dict):
        val = line.get("tts_text") or line.get("text") or line.get("display_text") or ""
    else:
        val = line.tts_text or line.text or line.display_text or ""
    return str(val).strip()


def get_display_text(line: DialogueLine | dict[str, Any]) -> str:
    """Return standard screen display text, falling back to text or tts_text."""
    if isinstance(line, dict):
        val = line.get("display_text") or line.get("text") or line.get("tts_text") or ""
    else:
        val = line.display_text or line.text or line.tts_text or ""
    return str(val).strip()


def validate_safe_id(value: str, field_name: str = "id") -> str:
    """Ensure identifiers cannot cause path traversal or shell issues."""
    if not SAFE_ID_RE.match(value):
        raise ValueError(
            f"{field_name} tidak valid ({value!r}); hanya boleh huruf, angka, '-', '_'."
        )
    return value


class AssetSpec(BaseModel):
    asset_id: str
    prompt: str
    remove_bg: bool = True

    @field_validator("asset_id")
    @classmethod
    def _check_asset_id(cls, v: str) -> str:
        return validate_safe_id(v, "asset_id")


class DialogueLine(BaseModel):
    line_id: str
    speaker: Literal["abah", "cucu"]
    text: str | None = None
    tts_text: str | None = None
    display_text: str | None = None
    emotion: str = "neutral"
    emotion_style: str | None = None
    camera_focus: Literal["auto", "wide", "closeup_abah", "closeup_cucu"] | None = None
    gimmick: Literal["rest", "explain", "sip_tea", "wave", "thumbs_up"] | None = None
    look_at_camera: bool = False
    pause_after_ms: int = Field(default=350, ge=0, le=5000)

    @model_validator(mode="after")
    def _ensure_dialogue_text(self) -> "DialogueLine":
        tts = (self.tts_text or self.text or self.display_text or "").strip()
        disp = (self.display_text or self.text or self.tts_text or "").strip()
        if not tts or not disp:
            raise ValueError(f"Dialog {self.line_id} wajib memiliki text / tts_text / display_text.")
        if not self.text:
            self.text = disp
        return self

    @field_validator("speaker", mode="before")
    @classmethod
    def _normalize_speaker(cls, v: Any) -> str:
        s = str(v).strip().lower()
        if s in ("abah", "kakek"):
            return "abah"
        if s in ("cucu", "raka", "ujang", "jang"):
            return "cucu"
        return s

    @field_validator("line_id")
    @classmethod
    def _check_line_id(cls, v: str) -> str:
        return validate_safe_id(v, "line_id")


class BeatElement(BaseModel):
    asset_id: str | None = None
    x: float = 960.0
    y: float = 540.0
    scale: float = Field(default=1.0, gt=0.05, le=4.0)
    enter_anim: str = "drop_spring"
    callout: str | None = None
    label: str | None = None
    widget: str | None = None
    sync_keyword: str | None = None
    appear_at_sec: float | None = Field(default=None, ge=0.0)
    pivot: str | None = None
    secondary_motion: str | None = None
    frame_style: str | None = None

    @field_validator("asset_id")
    @classmethod
    def _check_el_asset_id(cls, v: str | None) -> str | None:
        if v is not None:
            return validate_safe_id(v, "asset_id")
        return v


class ActionFxSpec(BaseModel):
    type: Literal[
        "draw_circle",
        "cross_out",
        "signal_cut",
        "rain_drops",
        "coin_drop",
        "highlight_arrow",
        "highlighter_swipe",
    ]
    sync_keyword: str | None = None
    trigger_sec: float | None = Field(default=None, ge=0.0)
    label: str | None = None
    highlight_day: int | None = None


class StampBadge(BaseModel):
    text: str = Field(min_length=1)
    appear_at_sec: float = Field(default=0.0, ge=0.0)


def effective_beat_layout(beat: dict[str, Any]) -> str:
    """Layout yang benar-benar tampil; aturan sama dengan remotion-studio/src/beatMode.ts."""
    layout = str(beat.get("layout") or "center_callout")
    if layout == "studio_cutback":
        return layout
    mode = beat.get("render_mode")
    if mode == "3d":
        return "object_3d"
    if mode == "2d" and layout == "object_3d":
        return "center_callout"
    return layout


class VisualBeat(BaseModel):
    beat_id: str | None = None
    line_id: str | None = None
    start_sec: float | None = Field(default=None, ge=0.0)
    end_sec: float | None = Field(default=None, gt=0.0)
    transition: str = "paper_wipe"
    sfx: str | None = None
    kicker: str | None = None
    headline: str | None = None
    sub_label: str | None = None
    keyword: str | None = None
    highlight_word: str | None = None
    highlight_at_sec: float | None = Field(default=None, ge=0.0)
    frame_style: str | None = None
    note: str | None = None
    card_points: list[str] = Field(default_factory=list)
    layout: str = "center_callout"
    render_mode: Literal["2d", "3d"] | None = None
    model_3d: Literal["koin", "teko"] | None = None
    theme: str | None = None
    pip_speaker: bool = False
    asset_id: str | None = None
    motion: str = "zoom_in"
    sync_keyword: str | None = None
    elements: list[BeatElement] = Field(default_factory=list)
    callouts: list[dict[str, Any]] = Field(default_factory=list)
    flow_nodes: list[dict[str, Any]] = Field(default_factory=list)
    route_stops: list[dict[str, Any]] = Field(default_factory=list)
    milestones: list[dict[str, Any]] = Field(default_factory=list)
    bars: list[dict[str, Any]] = Field(default_factory=list)
    points: list[dict[str, Any]] = Field(default_factory=list)
    contrast_left: dict[str, Any] | None = None
    contrast_right: dict[str, Any] | None = None
    active_index: int = 0
    action_fx: ActionFxSpec | None = None
    stamp_badge: StampBadge | None = None

    @field_validator("sfx")
    @classmethod
    def _check_beat_sfx(cls, v: str | None) -> str | None:
        if v is not None:
            return validate_safe_id(v, "sfx")
        return v

    @field_validator("asset_id")
    @classmethod
    def _check_beat_asset_id(cls, v: str | None) -> str | None:
        if v is not None:
            return validate_safe_id(v, "asset_id")
        return v


class SceneSpec(BaseModel):
    scene_id: str
    type: Literal["studio_podcast", "motion_graphic"]
    scene_role: Literal["hook", "intro", "story", "climax", "closing"] = "story"
    hook_source_scene_id: str | None = None
    camera: Literal["wide", "closeup_abah", "closeup_cucu", "speaker_locked"] = "wide"
    camera_mode: Literal["speaker_locked", "fixed"] = "speaker_locked"
    template: str | None = None
    bg_theme: Literal["paper_warm", "dark_editorial", "sage_nostalgia", "sunset_sepia"] = "paper_warm"
    sfx_in: str | None = None
    visual_props: dict[str, Any] = Field(default_factory=dict)
    beats: list[VisualBeat] = Field(default_factory=list)
    dialogues: list[DialogueLine] = Field(min_length=1)

    @field_validator("scene_id")
    @classmethod
    def _check_scene_id(cls, v: str) -> str:
        return validate_safe_id(v, "scene_id")

    @field_validator("hook_source_scene_id")
    @classmethod
    def _check_hook_source_scene_id(cls, v: str | None) -> str | None:
        if v is not None:
            return validate_safe_id(v, "hook_source_scene_id")
        return v

    @field_validator("sfx_in")
    @classmethod
    def _check_sfx_in(cls, v: str | None) -> str | None:
        if v is not None:
            return validate_safe_id(v, "sfx_in")
        return v


class EpisodeManifest(BaseModel):
    episode_id: str
    title: str = Field(min_length=1)
    fps: int = Field(default=24, ge=24, le=60)
    resolution: tuple[int, int] = (1920, 1080)
    voice_profiles: dict[str, dict[str, str]] = Field(default_factory=dict)
    assets_to_generate: list[AssetSpec] = Field(default_factory=list)
    hook_line_ids: list[str] = Field(default_factory=list, max_length=2)
    scenes: list[SceneSpec] = Field(min_length=1)

    @model_validator(mode="after")
    def _check_hook_line_ids(self) -> "EpisodeManifest":
        known = {dl.line_id for scene in self.scenes for dl in scene.dialogues}
        missing = [lid for lid in self.hook_line_ids if lid not in known]
        if missing:
            raise ValueError(f"hook_line_ids tidak ditemukan di dialog: {', '.join(missing)}")
        return self

    @field_validator("episode_id")
    @classmethod
    def _check_episode_id(cls, v: str) -> str:
        return validate_safe_id(v, "episode_id")


def get_episode_dir(episode_id: str) -> Path:
    validate_safe_id(episode_id, "episode_id")
    ep_dir = (EPISODES_DIR / episode_id).resolve()
    if ep_dir.parent != EPISODES_DIR.resolve():
        raise ValueError("Path episode keluar dari direktori episodes/")
    return ep_dir


def load_manifest(episode_id: str) -> tuple[Path, EpisodeManifest]:
    ep_dir = get_episode_dir(episode_id)
    manifest_path = ep_dir / "episode_manifest.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Manifest tidak ditemukan: {manifest_path}")
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    return ep_dir, EpisodeManifest.model_validate(data)


def load_status(ep_dir: Path) -> dict[str, Any]:
    status_path = ep_dir / "status.json"
    if status_path.is_file():
        return json.loads(status_path.read_text(encoding="utf-8"))
    return {"episode_id": ep_dir.name, "stages": {}}


def update_status(ep_dir: Path, stage_key: str, data: dict[str, Any]) -> None:
    status = load_status(ep_dir)
    status.setdefault("stages", {})[stage_key] = data
    status_path = ep_dir / "status.json"
    tmp_path = ep_dir / "status.json.tmp"
    tmp_path.write_text(json.dumps(status, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp_path.replace(status_path)


def _query_windows_memory_mb() -> tuple[int, int]:
    """Return (available_mb, total_mb) via Win32 GlobalMemoryStatusEx."""

    class _MEMORYSTATUSEX(ctypes.Structure):
        _fields_ = [
            ("dwLength", ctypes.c_ulong),
            ("dwMemoryLoad", ctypes.c_ulong),
            ("ullTotalPhys", ctypes.c_ulonglong),
            ("ullAvailPhys", ctypes.c_ulonglong),
            ("ullTotalPageFile", ctypes.c_ulonglong),
            ("ullAvailPageFile", ctypes.c_ulonglong),
            ("ullTotalVirtual", ctypes.c_ulonglong),
            ("ullAvailVirtual", ctypes.c_ulonglong),
            ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
        ]

    stat = _MEMORYSTATUSEX()
    stat.dwLength = ctypes.sizeof(_MEMORYSTATUSEX)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
        raise RuntimeError("Gagal membaca status memori Windows (GlobalMemoryStatusEx)")
    avail_mb = int(stat.ullAvailPhys // (1024 * 1024))
    total_mb = int(stat.ullTotalPhys // (1024 * 1024))
    return avail_mb, total_mb


def get_memory_stats_mb() -> tuple[int, int]:
    """Return (available_mb, total_mb) cross-platform (Linux /proc/meminfo & Windows)."""
    if os.name == "nt":
        return _query_windows_memory_mb()

    meminfo_path = Path("/proc/meminfo")
    if meminfo_path.is_file():
        meminfo = meminfo_path.read_text(encoding="utf-8")
        avail_match = re.search(r"^MemAvailable:\s+(\d+)\s+kB", meminfo, re.MULTILINE)
        total_match = re.search(r"^MemTotal:\s+(\d+)\s+kB", meminfo, re.MULTILINE)
        if not avail_match:
            raise RuntimeError("Gagal membaca MemAvailable dari /proc/meminfo")
        avail_mb = int(avail_match.group(1)) // 1024
        total_mb = (int(total_match.group(1)) // 1024) if total_match else avail_mb
        return avail_mb, total_mb

    raise RuntimeError(f"Platform tidak didukung untuk pembacaan memori: {platform.system()}")


def check_available_memory_mb(min_mb: int = 2048) -> int:
    """Check available RAM and fail fast if it drops below min_mb."""
    avail_mb, _ = get_memory_stats_mb()
    if avail_mb < min_mb:
        raise MemoryError(
            f"GUARDRAIL ABORT: MemAvailable={avail_mb} MB < batas minimum {min_mb} MB"
        )
    return avail_mb


def detect_is_container_or_lxc() -> bool:
    """Detect whether we are running inside LXC/Docker/container on Linux."""
    if os.name == "nt":
        return False
    if Path("/.dockerenv").exists():
        return True
    systemd_container = Path("/run/systemd/container")
    if systemd_container.is_file():
        try:
            content = systemd_container.read_text(encoding="utf-8", errors="ignore").strip().lower()
            if content:
                return True
        except OSError:
            return True
    for proc_file in (Path("/proc/1/environ"), Path("/proc/1/cgroup")):
        if proc_file.is_file():
            try:
                raw = proc_file.read_text(encoding="utf-8", errors="ignore").lower()
                if any(tok in raw for tok in ("container=lxc", "/lxc/", "docker", "kubepods")):
                    return True
            except OSError:
                pass
    return False


@dataclass(frozen=True)
class RuntimeProfile:
    mode: Literal["lxc_constrained", "workstation"]
    os_name: str
    cpu_count: int
    remotion_concurrency: int
    ffmpeg_threads: int
    node_max_old_space_mb: int
    min_mem_mb: int
    use_safe_run: bool
    gl_renderer: str


def _parse_optional_positive_int(env_key: str) -> int | None:
    raw = os.environ.get(env_key, "").strip()
    if not raw:
        return None
    val = int(raw)
    if val < 1:
        raise ValueError(f"{env_key} harus >= 1, dapat: {raw!r}")
    return val


def build_runtime_profile(
    *,
    system_name: str | None = None,
    cpu_count: int | None = None,
    is_container: bool | None = None,
    avail_mem_mb: int | None = None,
    total_mem_mb: int | None = None,
) -> RuntimeProfile:
    """Compute runtime resource profile (CasaOS LXC stays strictly constrained; workstation scales CPU)."""
    os_sys = (system_name or platform.system()).lower()
    is_windows = os_sys.startswith("win")
    cpus = max(1, cpu_count if cpu_count is not None else (os.cpu_count() or 2))
    container = detect_is_container_or_lxc() if is_container is None else is_container

    if avail_mem_mb is None or total_mem_mb is None:
        try:
            q_avail, q_total = get_memory_stats_mb()
        except Exception:
            q_avail, q_total = 4096, 8192
        avail_mb = q_avail if avail_mem_mb is None else avail_mem_mb
        total_mb = q_total if total_mem_mb is None else total_mem_mb
    else:
        avail_mb = avail_mem_mb
        total_mb = total_mem_mb

    forced_profile = os.environ.get("ABAH_PROFILE", "auto").strip().lower()
    if forced_profile == "lxc":
        mode: Literal["lxc_constrained", "workstation"] = "lxc_constrained"
    elif forced_profile == "workstation":
        mode = "workstation"
    else:
        if is_windows:
            mode = "workstation"
        elif container or cpus <= 4:
            mode = "lxc_constrained"
        else:
            mode = "workstation"

    min_mem_default = 2048
    min_mem_mb = _parse_optional_positive_int("MIN_MEM_MB") or min_mem_default
    gl_renderer = os.environ.get("REMOTION_GL", "swangle").strip() or "swangle"

    if mode == "lxc_constrained":
        remotion_conc = _parse_optional_positive_int("REMOTION_CONCURRENCY") or 2
        ff_threads = _parse_optional_positive_int("FFMPEG_THREADS") or 2
        node_heap = _parse_optional_positive_int("NODE_MAX_OLD_SPACE_MB") or 3072
        use_safe_run = (not is_windows) and SAFE_RUN_SH.is_file()
        return RuntimeProfile(
            mode="lxc_constrained",
            os_name=os_sys,
            cpu_count=cpus,
            remotion_concurrency=remotion_conc,
            ffmpeg_threads=ff_threads,
            node_max_old_space_mb=node_heap,
            min_mem_mb=min_mem_mb,
            use_safe_run=use_safe_run,
            gl_renderer=gl_renderer,
        )

    # Workstation mode: maximize CPU while keeping Remotion safe from RAM thrashing/OOM (~550 MB/worker)
    ram_budget_workers = max(2, avail_mb // 550)
    auto_conc = max(2, min(cpus, ram_budget_workers))
    remotion_conc = _parse_optional_positive_int("REMOTION_CONCURRENCY") or auto_conc
    ff_threads = _parse_optional_positive_int("FFMPEG_THREADS") or cpus
    default_heap = 6144 if total_mb >= 12288 else (4096 if total_mb >= 8192 else 3072)
    node_heap = _parse_optional_positive_int("NODE_MAX_OLD_SPACE_MB") or default_heap

    return RuntimeProfile(
        mode="workstation",
        os_name=os_sys,
        cpu_count=cpus,
        remotion_concurrency=remotion_conc,
        ffmpeg_threads=ff_threads,
        node_max_old_space_mb=node_heap,
        min_mem_mb=min_mem_mb,
        use_safe_run=False,
        gl_renderer=gl_renderer,
    )


def get_runtime_profile() -> RuntimeProfile:
    """Return active runtime profile based on current host hardware/OS."""
    return build_runtime_profile()


def cleanup_render_tmp() -> None:
    """Remove temporary Remotion and Chromium directories after each scene render."""
    tmp_dirs = {Path(tempfile.gettempdir())}
    if os.name != "nt":
        tmp_dirs.add(Path("/tmp"))
    for tmp_root in tmp_dirs:
        if not tmp_root.is_dir():
            continue
        for pattern in ("remotion-*", "chromium-*"):
            for item in tmp_root.glob(pattern):
                try:
                    if item.is_dir():
                        shutil.rmtree(item, ignore_errors=True)
                    else:
                        item.unlink(missing_ok=True)
                except OSError:
                    pass


def _resolve_executable_cmd(cmd: list[str]) -> list[str]:
    if not cmd:
        return cmd
    exe = cmd[0]
    if Path(exe).is_file():
        return cmd
    resolved = shutil.which(exe)
    if resolved:
        return [resolved, *cmd[1:]]
    return cmd


def run_guarded(
    cmd: list[str],
    *,
    cwd: Path | None = None,
    min_mem_mb: int | None = None,
    clean_tmp: bool = False,
) -> subprocess.CompletedProcess[str]:
    """Execute a subprocess using CasaOS safe_run.sh on LXC or native optimized runner on workstation."""
    profile = get_runtime_profile()
    effective_min_mem = profile.min_mem_mb if min_mem_mb is None else min_mem_mb
    check_available_memory_mb(effective_min_mem)

    env = os.environ.copy()
    env["MIN_MEM_MB"] = str(effective_min_mem)
    env["CLEAN_REMOTION_TMP"] = "1" if clean_tmp else "0"
    env.setdefault("NODE_OPTIONS", f"--max-old-space-size={profile.node_max_old_space_mb}")
    env.setdefault("REMOTION_CONCURRENCY", str(profile.remotion_concurrency))

    resolved_cmd = _resolve_executable_cmd(cmd)
    full_cmd = [str(SAFE_RUN_SH), *resolved_cmd] if profile.use_safe_run else resolved_cmd

    try:
        proc = subprocess.run(
            full_cmd,
            cwd=str(cwd) if cwd else None,
            env=env,
            text=True,
            capture_output=True,
        )
    finally:
        if clean_tmp:
            cleanup_render_tmp()

    if proc.returncode != 0:
        raise RuntimeError(
            f"Command gagal (exit={proc.returncode}): {' '.join(cmd)}\n"
            f"STDOUT:\n{proc.stdout[-1500:]}\nSTDERR:\n{proc.stderr[-1500:]}"
        )
    return proc


def find_browser_executable() -> str | None:
    """Locate Chrome/Chromium executable appropriate for the host OS.

    On Windows, return None by default so Remotion uses its compatible
    chrome-headless-shell (modern Chrome removed --headless=old used by Remotion 4.0.x).
    On Linux LXC, keep /usr/bin/chromium.
    """
    env_browser = os.environ.get("REMOTION_BROWSER_EXECUTABLE", "").strip()
    if env_browser:
        return env_browser

    if os.name == "nt":
        return None

    if Path("/usr/bin/chromium").is_file():
        return "/usr/bin/chromium"
    for name in ("chromium", "chromium-browser", "google-chrome"):
        found = shutil.which(name)
        if found:
            return found
    return None


def resolve_remotion_cmd(remotion_dir: Path = REMOTION_DIR) -> list[str]:
    """Resolve Remotion CLI invocation (prefer direct node CLI on Windows to preserve exit codes)."""
    cli_js = remotion_dir / "node_modules" / "@remotion" / "cli" / "remotion-cli.js"
    node_bin = shutil.which("node")
    if os.name == "nt" and node_bin and cli_js.is_file():
        return [node_bin, str(cli_js)]

    pnpm = shutil.which("pnpm")
    if pnpm:
        return [pnpm, "exec", "remotion"]

    if node_bin and cli_js.is_file():
        return [node_bin, str(cli_js)]

    bin_name = "remotion.cmd" if os.name == "nt" else "remotion"
    local_bin = remotion_dir / "node_modules" / ".bin" / bin_name
    if local_bin.is_file():
        return [str(local_bin)]

    npx = shutil.which("npx")
    if npx:
        return [npx, "--no-install", "remotion"]

    raise FileNotFoundError(
        "Remotion CLI tidak ditemukan (pnpm, remotion-studio/node_modules/.bin/remotion, maupun npx tidak ada)."
    )


def resolve_rhubarb_bin() -> str:
    """Locate rhubarb-lip-sync binary from env, PATH, or local tools folder."""
    env_bin = os.environ.get("RHUBARB_BIN", "").strip()
    if env_bin and Path(env_bin).is_file():
        return env_bin

    found = shutil.which("rhubarb")
    if found:
        return found

    exe_name = "rhubarb.exe" if os.name == "nt" else "rhubarb"
    user_tools = Path.home() / "tools" / "rhubarb" / exe_name
    if user_tools.is_file():
        return str(user_tools)

    repo_tools = ROOT_DIR / "tools" / "rhubarb" / exe_name
    if repo_tools.is_file():
        return str(repo_tools)

    raise FileNotFoundError(
        "Binary 'rhubarb' tidak ditemukan di PATH maupun ~/tools/rhubarb/. "
        "Pasang rhubarb-lip-sync terlebih dahulu."
    )


def probe_duration_sec(media_path: Path) -> float:
    """Return exact media duration in seconds using ffprobe."""
    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(media_path),
        ],
        text=True,
        capture_output=True,
        check=True,
    )
    return float(proc.stdout.strip())


def has_vaapi_device() -> bool:
    return os.name != "nt" and Path("/dev/dri/renderD128").exists()


@lru_cache(maxsize=1)
def has_working_qsv_encoder() -> bool:
    """Check if Intel Quick Sync (h264_qsv) is available and initializes cleanly on this host."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return False
    try:
        enc_list = subprocess.run(
            [ffmpeg, "-hide_banner", "-encoders"],
            text=True,
            capture_output=True,
            timeout=10,
        )
        if "h264_qsv" not in enc_list.stdout:
            return False
        # Verify QSV hardware initialization with a 2-frame synthetic encode
        probe = subprocess.run(
            [
                ffmpeg,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "color=c=black:s=256x256:d=0.1:r=30",
                "-c:v",
                "h264_qsv",
                "-f",
                "null",
                "-",
            ],
            text=True,
            capture_output=True,
            timeout=15,
        )
        return probe.returncode == 0
    except Exception:
        return False


def resolve_font_path(bold: bool = False) -> str:
    """Locate a TrueType UI/editorial font across Linux (DejaVu) and Windows."""
    if os.name == "nt":
        fonts_dir = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
        candidates = (
            ["segoeuib.ttf", "arialbd.ttf", "calibrib.ttf", "tahomabd.ttf"]
            if bold
            else ["segoeui.ttf", "arial.ttf", "calibri.ttf", "tahoma.ttf"]
        )
        for fname in candidates:
            cand = fonts_dir / fname
            if cand.is_file():
                return str(cand)
    else:
        candidates = (
            [
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            ]
            if bold
            else [
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            ]
        )
        for path in candidates:
            if Path(path).is_file():
                return path
    raise FileNotFoundError(
        f"Font TrueType ({'bold' if bold else 'regular'}) tidak ditemukan di sistem."
    )
