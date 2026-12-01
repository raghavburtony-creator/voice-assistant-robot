#!/usr/bin/env bash
set -euo pipefail

UUID="otto-desktop@otto.local"
DATA_HOME="${XDG_DATA_HOME:-${HOME}/.local/share}"
DEST_DIR="${DATA_HOME}/gnome-shell/extensions/${UUID}"

if command -v gnome-extensions >/dev/null 2>&1; then
  gnome-extensions disable "${UUID}" >/dev/null 2>&1 || true
fi

rm -rf -- "${DEST_DIR}"
echo "Otto Desktop Bridge removed from ${DEST_DIR}."
