#!/bin/bash
# GeoScene Classifier - start the backend (macOS).
# Double-click this file in Finder. The first run sets everything up
# (a few minutes). After that it starts in a few seconds.

# Go to the folder this script is in, wherever it was unzipped.
cd "$(dirname "$0")" || exit 1
APP_DIR="$(pwd)"

# Double-clicked scripts may not see Homebrew, so add its usual folders.
export PATH="/opt/homebrew/bin:/usr/local/bin:/Library/Frameworks/Python.framework/Versions/Current/bin:$PATH"

finish() {
  echo
  read -r -p "Press Enter to close this window..." _
  exit "${1:-0}"
}

say_step() { echo; echo "==> $*"; }

# ---------- which Mac is this? ----------
APPLE_SILICON=0
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ]; then APPLE_SILICON=1; fi
if [ "$APPLE_SILICON" = "1" ]; then MAC_KIND="arm64"; else MAC_KIND="x86_64"; fi

# ---------- find a usable Python (3.10 to 3.15) ----------
py_version_ok() {
  # $@ = command to run python. Prints the version if it is 3.10-3.15.
  "$@" -c 'import sys; v=sys.version_info; print("%d.%d" % v[:2]) if (3,10) <= v[:2] <= (3,15) else sys.exit(1)' 2>/dev/null
}

RUN=()          # how to run python: e.g. (python3.12) or (arch -arm64 python3.12)
PY_VER=""
for cand in python3.13 python3.12 python3.14 python3.11 python3.15 python3.10 python3; do
  path="$(command -v "$cand" 2>/dev/null)" || continue
  # /usr/bin/python3 without Xcode tools only opens an install popup; skip it.
  if [ "$path" = "/usr/bin/python3" ] && ! xcode-select -p >/dev/null 2>&1; then continue; fi
  if [ "$APPLE_SILICON" = "1" ]; then
    # Make sure Python runs as native Apple Silicon, not through Rosetta.
    if v="$(py_version_ok arch -arm64 "$path")"; then RUN=(arch -arm64 "$path"); PY_VER="$v"; break; fi
  else
    if v="$(py_version_ok "$path")"; then RUN=("$path"); PY_VER="$v"; break; fi
  fi
done

if [ ${#RUN[@]} -eq 0 ]; then
  echo "Python 3.10 or newer was not found on this Mac."
  echo
  echo "Install it in ONE of these two ways, then double-click this file again:"
  echo "  A) Download Python 3.12 from https://www.python.org/downloads/macos/"
  echo "     and run the installer (choose the 'universal2' installer)."
  echo "  B) If you have Homebrew (https://brew.sh), paste this in Terminal:"
  echo "       brew install python@3.12"
  finish 1
fi
if [ "$APPLE_SILICON" = "0" ] && [ "${PY_VER#3.}" -gt 12 ]; then
  # Intel Macs: the last PyTorch for Intel (2.2.2) supports Python up to 3.12.
  echo "This is an Intel Mac. PyTorch for Intel Macs needs Python 3.10 to 3.12,"
  echo "but only Python $PY_VER was found."
  echo "Install Python 3.12 from https://www.python.org/downloads/macos/"
  echo "(or: brew install python@3.12), then double-click this file again."
  finish 1
fi
echo "Using Python $PY_VER (${RUN[*]}) on an $( [ "$APPLE_SILICON" = 1 ] && echo "Apple Silicon" || echo "Intel" ) Mac."

# ---------- check the model ----------
if [ -z "$MODEL_PATH" ]; then
  if [ -f model/resisc45_model.keras ]; then
    MODEL_PATH="$APP_DIR/model/resisc45_model.keras"
  else
    first="$(ls model/*.keras 2>/dev/null | head -n 1)"
    if [ -n "$first" ]; then MODEL_PATH="$APP_DIR/$first"; fi
  fi
fi
if [ -z "$MODEL_PATH" ] || [ ! -f "$MODEL_PATH" ]; then
  echo
  echo "The model file is missing."
  echo "Copy resisc45_model.keras and resisc45_model.json into this folder:"
  echo "  $APP_DIR/model/"
  echo "then double-click this file again."
  finish 1
fi
export MODEL_PATH
echo "Model: $MODEL_PATH"

# ---------- first run: create .venv and install ----------
VENV_PY=".venv/bin/python"
READY=".venv/.geoscene-ready"
if [ ! -x "$VENV_PY" ] || [ "$(cat "$READY" 2>/dev/null)" != "$MAC_KIND" ]; then
  say_step "First run: setting up (this takes a few minutes, needs internet)"
  rm -rf .venv
  "${RUN[@]}" -m venv .venv || { echo "Could not create .venv"; finish 1; }
  VRUN=("${RUN[@]:0:${#RUN[@]}-1}" "$VENV_PY")   # same arch prefix, venv python
  "${VRUN[@]}" -m pip install --upgrade pip || { echo "pip upgrade failed (check internet)"; finish 1; }
  if [ "$APPLE_SILICON" = "1" ]; then
    "${VRUN[@]}" -m pip install -r backend/requirements.txt || { echo "Install failed (see above)"; finish 1; }
  else
    # Intel Mac: newest PyTorch with Intel builds is 2.2.2, which needs NumPy 1.x.
    grep -v -E '^(torch|numpy)' backend/requirements.txt > .venv/requirements-intel.txt
    "${VRUN[@]}" -m pip install "torch==2.2.2" "numpy<2" -r .venv/requirements-intel.txt \
      || { echo "Install failed (see above)"; finish 1; }
  fi
  echo "$MAC_KIND" > "$READY"
fi
VRUN=("${RUN[@]:0:${#RUN[@]}-1}" "$VENV_PY")

# ---------- start the server ----------
if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:8000 -sTCP:LISTEN >/dev/null 2>&1; then
  echo
  echo "Port 8000 is already in use. The backend may already be running in"
  echo "another Terminal window. Close that window first, then try again."
  finish 1
fi
say_step "Starting the backend on http://127.0.0.1:8000  (keep this window open; Ctrl+C stops it)"
"${VRUN[@]}" -m uvicorn --app-dir backend app:app --port 8000
finish $?
