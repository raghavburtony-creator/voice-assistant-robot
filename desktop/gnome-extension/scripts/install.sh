#!/usr/bin/env bash
set -euo pipefail

UUID="otto-desktop@otto.local"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_DIR="$(cd -- "${SCRIPT_DIR}/../extension" && pwd)"
DATA_HOME="${XDG_DATA_HOME:-${HOME}/.local/share}"
DEST_DIR="${DATA_HOME}/gnome-shell/extensions/${UUID}"

if ! command -v gnome-shell >/dev/null 2>&1 || ! command -v gnome-extensions >/dev/null 2>&1; then
  echo "Otto's desktop bridge requires GNOME Shell and gnome-extensions." >&2
  exit 1
fi

SHELL_VERSION="$(gnome-shell --version | grep -oE '[0-9]+(\.[0-9]+)+' | head -n1 || true)"
SHELL_MAJOR="${SHELL_VERSION%%.*}"
if [[ -z "${SHELL_MAJOR}" ]] || (( SHELL_MAJOR < 46 )); then
  echo "GNOME Shell 46 or later is required (detected: ${SHELL_VERSION:-unknown})." >&2
  exit 1
fi

install -d "${DEST_DIR}"
cp -R "${SOURCE_DIR}/." "${DEST_DIR}/"
gnome-extensions enable "${UUID}"

cat <<'NOTE'
Otto Desktop Bridge is installed and enabled for this user.
On GNOME Wayland, log out and back in before testing the D-Bus service.
Inspect it with:
  gdbus introspect --session --dest io.otto.Desktop --object-path /io/otto/Desktop

This extension is the WM-01 bridge only; Otto's voice tools are not connected yet.
NOTE
