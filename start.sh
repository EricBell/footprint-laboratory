#!/usr/bin/env bash
# Start Footprint Lab on Linux / WSL / macOS: installs dependencies on first run,
# then serves the app at http://localhost:5173.
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 or later is required: https://nodejs.org/" >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  npm install
fi

exec npm start
