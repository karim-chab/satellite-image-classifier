#!/bin/bash
# GeoScene Classifier - start the web page (macOS).
# Double-click this file in Finder AFTER start-backend.command is running.

cd "$(dirname "$0")/frontend" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
# Node installed with nvm lives outside the normal PATH; load it if present.
if ! command -v node >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
fi

finish() {
  echo
  read -r -p "Press Enter to close this window..." _
  exit "${1:-0}"
}

need_node() {
  echo "$1"
  echo
  echo "Install Node.js 22 (LTS) in ONE of these two ways, then double-click this file again:"
  echo "  A) Download the macOS installer from https://nodejs.org (the LTS button)."
  echo "  B) If you have Homebrew (https://brew.sh), paste this in Terminal:"
  echo "       brew install node@22 && brew link --overwrite node@22"
  finish 1
}

command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 || need_node "Node.js was not found on this Mac."

# Vite needs Node 20.19+ or 22.12+.
NODE_V="$(node -p 'process.versions.node' 2>/dev/null)"
node -e '
  const [a,b]=process.versions.node.split(".").map(Number);
  process.exit((a===20&&b>=19)||(a===22&&b>=12)||a>=23 ? 0 : 1)' \
  || need_node "Node.js $NODE_V is too old (need 20.19+ or 22.12+)."
echo "Using Node.js $NODE_V ($(node -p process.arch))."

# First run (or node_modules copied from another computer): install packages.
MARK="node_modules/.geoscene-platform"
PLATFORM="$(node -p 'process.platform + "-" + process.arch')"
if [ ! -x node_modules/.bin/vite ] || [ "$(cat "$MARK" 2>/dev/null)" != "$PLATFORM" ]; then
  echo
  echo "==> First run: installing packages (a minute or two, needs internet)"
  rm -rf node_modules
  npm install || { echo "npm install failed (see above)"; finish 1; }
  echo "$PLATFORM" > "$MARK"
fi

echo
echo "==> Starting the web page at http://localhost:5173  (keep this window open; Ctrl+C stops it)"
echo "    Your browser should open by itself."
npm run dev -- --open
finish $?
