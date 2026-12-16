#!/usr/bin/env bash
# Abre o IdleHub no Linux. Uso: ./idlehub.sh   (IDLEHUB_X11=1 ./idlehub.sh se o ícone da bandeja não aparecer no Wayland)
set -euo pipefail
DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
ELECTRON="$DIR/node_modules/electron/dist/electron"
if [ ! -x "$ELECTRON" ]; then
  # Primeira vez: confere o Node, baixa o Electron e cria o atalho no menu.
  echo "Primeira vez: preparando o IdleHub (leva alguns minutos)..."
  bash "$DIR/scripts/install-linux.sh"
fi
EXTRA=()
if [ "${IDLEHUB_X11:-0}" = "1" ]; then EXTRA+=(--ozone-platform=x11); fi
exec "$ELECTRON" "$DIR" "${EXTRA[@]}" "$@"
