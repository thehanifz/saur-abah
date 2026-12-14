"""Unit tests for cross-platform auto-detect runtime profile & guardrails."""

from __future__ import annotations

import os
import sys
from pathlib import Path
from unittest import mock

ROOT_DIR = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = ROOT_DIR / "scripts"
sys.path.insert(0, str(SCRIPTS_DIR))

import pipeline_common  # noqa: E402


def _clean_env(overrides: dict[str, str] | None = None) -> dict[str, str]:
    env = {
        k: v
        for k, v in os.environ.items()
        if k
        not in {
            "ABAH_PROFILE",
            "REMOTION_CONCURRENCY",
            "FFMPEG_THREADS",
            "NODE_MAX_OLD_SPACE_MB",
            "MIN_MEM_MB",
            "REMOTION_GL",
        }
    }
    if overrides:
        env.update(overrides)
    return env


def test_casaos_lxc_profile_unchanged() -> None:
    with mock.patch.dict(os.environ, _clean_env(), clear=True):
        prof = pipeline_common.build_runtime_profile(
            system_name="Linux",
            cpu_count=3,
            is_container=True,
            avail_mem_mb=6000,
            total_mem_mb=10240,
        )
    assert prof.mode == "lxc_constrained"
    assert prof.remotion_concurrency == 2
    assert prof.ffmpeg_threads == 2
    assert prof.node_max_old_space_mb == 3072
    assert prof.min_mem_mb == 2048
    assert prof.use_safe_run is True
    assert prof.gl_renderer == "swangle"
    print("[PASS] CasaOS LXC profile tetap terkunci (2 core, 3072 MB, safe_run.sh)")


def test_linux_low_core_non_container_stays_constrained() -> None:
    with mock.patch.dict(os.environ, _clean_env(), clear=True):
        prof = pipeline_common.build_runtime_profile(
            system_name="Linux",
            cpu_count=4,
            is_container=False,
            avail_mem_mb=8000,
            total_mem_mb=16384,
        )
    assert prof.mode == "lxc_constrained"
    assert prof.remotion_concurrency == 2
    assert prof.ffmpeg_threads == 2
    print("[PASS] Linux <= 4 core tetap memakai mode constrained aman")


def test_windows_workstation_maximizes_cpu_with_ram_budget() -> None:
    # Abundant RAM -> full logical CPU concurrency (12)
    with mock.patch.dict(os.environ, _clean_env(), clear=True):
        prof_high = pipeline_common.build_runtime_profile(
            system_name="Windows",
            cpu_count=12,
            is_container=False,
            avail_mem_mb=10000,
            total_mem_mb=16016,
        )
    assert prof_high.mode == "workstation"
    assert prof_high.remotion_concurrency == 12
    assert prof_high.ffmpeg_threads == 12
    assert prof_high.node_max_old_space_mb == 6144
    assert prof_high.use_safe_run is False

    # Tighter RAM (~2.5 GB) -> Remotion concurrency throttled by RAM while FFmpeg stays max CPU
    with mock.patch.dict(os.environ, _clean_env(), clear=True):
        prof_tight = pipeline_common.build_runtime_profile(
            system_name="Windows",
            cpu_count=12,
            is_container=False,
            avail_mem_mb=2500,
            total_mem_mb=16016,
        )
    assert prof_tight.mode == "workstation"
    assert prof_tight.remotion_concurrency == 4  # 2500 // 550 = 4
    assert prof_tight.ffmpeg_threads == 12
    print("[PASS] Windows workstation auto-scales CPU & RAM budget")


def test_manual_env_overrides() -> None:
    with mock.patch.dict(
        os.environ,
        _clean_env(
            {
                "ABAH_PROFILE": "lxc",
                "REMOTION_CONCURRENCY": "2",
                "FFMPEG_THREADS": "2",
            }
        ),
        clear=True,
    ):
        prof = pipeline_common.build_runtime_profile(
            system_name="Windows",
            cpu_count=12,
            is_container=False,
            avail_mem_mb=10000,
            total_mem_mb=16016,
        )
    assert prof.mode == "lxc_constrained"
    assert prof.remotion_concurrency == 2
    assert prof.ffmpeg_threads == 2
    print("[PASS] Override ABAH_PROFILE=lxc berfungsi")


def test_live_host_memory_query() -> None:
    avail_mb, total_mb = pipeline_common.get_memory_stats_mb()
    assert total_mb > 0
    assert avail_mb >= 0
    prof = pipeline_common.get_runtime_profile()
    assert prof.cpu_count >= 1
    print(f"[PASS] Live host query: os={prof.os_name}, mode={prof.mode}, avail={avail_mb}MB/{total_mb}MB, conc={prof.remotion_concurrency}, threads={prof.ffmpeg_threads}")


if __name__ == "__main__":
    test_casaos_lxc_profile_unchanged()
    test_linux_low_core_non_container_stays_constrained()
    test_windows_workstation_maximizes_cpu_with_ram_budget()
    test_manual_env_overrides()
    test_live_host_memory_query()
    print("ALL_RUNTIME_PROFILE_TESTS_PASSED")
