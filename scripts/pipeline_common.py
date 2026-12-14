"""Shared schemas, path-safety helpers, status tracking, and hardware guardrails."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

ROOT_DIR = Path(__file__).resolve().parent.parent
DOTENV_PATH = ROOT_DIR / ".env"
EPISODES_DIR = ROOT_DIR / "episodes"
ASSETS_SHARED_DIR = ROOT_DIR / "assets-shared"
REMOTION_DIR = ROOT_DIR / "remotion-studio"
SAFE_RUN_SH = ROOT_DIR / "scripts" / "safe_run.sh"

SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$")
_TAG_RE = re.compile(r"<[^>]+>")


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


load_dotenv()


def clean_subtitle_text(text: str) -> str:
    """Strip Gemini TTS vocal tags (<laugh>, <sigh>, |...|) for clean on-screen subtitles."""
    cleaned = _TAG_RE.sub(" ", text)
    cleaned = cleaned.replace("|", "")
    return re.sub(r"\s+", " ", cleaned).strip()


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
    text: str = Field(min_length=1)
    emotion: str = "neutral"
    emotion_style: str | None = None
    pause_after_ms: int = Field(default=350, ge=0, le=5000)

    @field_validator("speaker", mode="before")
    @classmethod
    def _normalize_speaker(cls, v: Any) -> str:
        s = str(v).strip().lower()
        if s in ("abah", "kakek"):
            return "abah"
        if s in ("cucu", "raka"):
            return "cucu"
        return s

    @field_validator("line_id")
    @classmethod
    def _check_line_id(cls, v: str) -> str:
        return validate_safe_id(v, "line_id")


class SceneSpec(BaseModel):
    scene_id: str
    type: Literal["studio_podcast", "motion_graphic"]
    camera: Literal["wide", "closeup_abah", "closeup_cucu"] = "wide"
    template: str | None = None
    sfx_in: str | None = None
    visual_props: dict[str, Any] = Field(default_factory=dict)
    dialogues: list[DialogueLine] = Field(min_length=1)

    @field_validator("scene_id")
    @classmethod
    def _check_scene_id(cls, v: str) -> str:
        return validate_safe_id(v, "scene_id")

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
    scenes: list[SceneSpec] = Field(min_length=1)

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


def check_available_memory_mb(min_mb: int = 2048) -> int:
    """Read /proc/meminfo and fail fast if MemAvailable drops below min_mb."""
    meminfo = Path("/proc/meminfo").read_text(encoding="utf-8")
    match = re.search(r"^MemAvailable:\s+(\d+)\s+kB", meminfo, re.MULTILINE)
    if not match:
        raise RuntimeError("Gagal membaca MemAvailable dari /proc/meminfo")
    avail_mb = int(match.group(1)) // 1024
    if avail_mb < min_mb:
        raise MemoryError(
            f"GUARDRAIL ABORT: MemAvailable={avail_mb} MB < batas minimum {min_mb} MB"
        )
    return avail_mb


def cleanup_render_tmp() -> None:
    """Remove temporary Remotion and Chromium directories after each scene render."""
    tmp_root = Path("/tmp")
    for pattern in ("remotion-*", "chromium-*"):
        for item in tmp_root.glob(pattern):
            try:
                if item.is_dir():
                    shutil.rmtree(item, ignore_errors=True)
                else:
                    item.unlink(missing_ok=True)
            except OSError:
                pass


def run_guarded(
    cmd: list[str],
    *,
    cwd: Path | None = None,
    min_mem_mb: int = 2048,
    clean_tmp: bool = False,
) -> subprocess.CompletedProcess[str]:
    """Execute a subprocess through scripts/safe_run.sh with hardware guardrails."""
    check_available_memory_mb(min_mem_mb)
    env = os.environ.copy()
    env["MIN_MEM_MB"] = str(min_mem_mb)
    env["CLEAN_REMOTION_TMP"] = "1" if clean_tmp else "0"
    env.setdefault("NODE_OPTIONS", "--max-old-space-size=3072")

    full_cmd = [str(SAFE_RUN_SH), *cmd]
    proc = subprocess.run(
        full_cmd,
        cwd=str(cwd) if cwd else None,
        env=env,
        text=True,
        capture_output=True,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"Command gagal (exit={proc.returncode}): {' '.join(cmd)}\n"
            f"STDOUT:\n{proc.stdout[-1500:]}\nSTDERR:\n{proc.stderr[-1500:]}"
        )
    return proc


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
    return Path("/dev/dri/renderD128").exists()
