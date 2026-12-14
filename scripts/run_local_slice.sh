#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PY="$ROOT_DIR/.venv/bin/python"

EPISODE_ID="${1:-smoke10}"
PRESET="${2:-smoke10}"

echo "=== Pipeline Lokal: episode_id=$EPISODE_ID preset=$PRESET ==="
"$PY" "$ROOT_DIR/scripts/init_shared_assets.py"
"$PY" "$ROOT_DIR/scripts/01_manifest.py" --episode-id "$EPISODE_ID" --preset "$PRESET"
"$PY" "$ROOT_DIR/scripts/02_audio_base.py" --episode-id "$EPISODE_ID"
"$PY" "$ROOT_DIR/scripts/04_render_scenes.py" --episode-id "$EPISODE_ID"
"$PY" "$ROOT_DIR/scripts/05_final_mix.py" --episode-id "$EPISODE_ID"
