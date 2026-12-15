#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR/studio-web"
if [ ! -d dist/web ]; then
  "$ROOT_DIR/scripts/safe_run.sh" pnpm run build
fi
exec "$ROOT_DIR/scripts/safe_run.sh" pnpm run start
