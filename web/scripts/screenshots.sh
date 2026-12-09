#!/usr/bin/env bash
# README screenshots with headless Chrome (no Playwright download needed).
#   BASE=http://localhost:3005 web/scripts/screenshots.sh     # a `next start` build: no dev overlay
#   BASE=https://<your-app>.vercel.app web/scripts/screenshots.sh
# Writes docs/screenshots/*.png at 1440x900. Desktop Chrome clamps its minimum window width,
# so mobile layouts are checked with device emulation in a browser, not here.
set -euo pipefail
BASE="${BASE:-http://localhost:3005}"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/docs/screenshots"
PROFILE="$(mktemp -d)"
trap 'rm -rf "$PROFILE"' EXIT
mkdir -p "$OUT"

shot() { # name path [width height]
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$PROFILE" \
    --window-size="${3:-1440},${4:-900}" --virtual-time-budget=15000 \
    --force-prefers-reduced-motion --screenshot="$OUT/$1.png" "$BASE$2$( [[ "$2" == *\?* ]] && echo "&" || echo "?")static" >/dev/null 2>&1
  echo "  $1.png  <- $2"
}

shot landing      "/"
shot overview     "/workspace?client=lumen"
shot copilot      "/workspace/copilot?client=lumen"
shot alerts       "/workspace/alerts?client=lumen"
shot advisor      "/workspace/advisor?client=lumen"
shot reports      "/workspace/reports?client=lumen"
shot data-quality "/workspace/data-quality?client=lumen"
shot evals        "/workspace/evals?client=lumen"
shot settings     "/workspace/settings?client=lumen"
