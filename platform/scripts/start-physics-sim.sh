#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLATFORM_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ -n "${ZHIXU_PHYSICS_PYTHON:-}" ]]; then
  PYTHON_BIN="$ZHIXU_PHYSICS_PYTHON"
elif [[ -x "$HOME/miniconda3/envs/LAD/bin/python" ]]; then
  PYTHON_BIN="$HOME/miniconda3/envs/LAD/bin/python"
else
  PYTHON_BIN="$(command -v python3)"
fi

echo "Starting SAPIEN + Viser Physics Simulation Service with: $PYTHON_BIN"
exec "$PYTHON_BIN" "$PLATFORM_DIR/physics_sim/viser_server.py" "$@"
