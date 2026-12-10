#!/usr/bin/env bash
# Instala o IdleHub no Linux: dependências, atalho no menu de aplicativos e checagem da sandbox do Chromium.
set -euo pipefail
DIR="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
cd "$DIR"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }

say "1/4 Conferindo o Node.js"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js não encontrado. Instale o Node 22 ou mais novo (ex.: sudo apt install nodejs npm, ou https://nodejs.org)." >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "Seu Node é o $(node -v). Precisa do 22 ou mais novo." >&2
  exit 1
fi
echo "Node $(node -v) ok."

say "2/4 Instalando as dependências (baixa o Electron para Linux, ~100 MB)"
# Pasta copiada do Windows? O Electron de lá não roda aqui: apaga e baixa o de Linux.
if [ -f "$DIR/node_modules/electron/dist/electron.exe" ]; then
  echo "Encontrei o Electron do Windows; trocando pelo de Linux."
  rm -rf "$DIR/node_modules"
fi
npm install --no-fund --no-audit
ELECTRON="$DIR/node_modules/electron/dist/electron"
[ -x "$ELECTRON" ] || node scripts/get-electron.js # plano B se o npm não baixar o Electron
[ -x "$ELECTRON" ] || { echo "O Electron não foi baixado. Rode de novo: npm install" >&2; exit 1; }
chmod +x "$DIR/idlehub.sh"

say "3/4 Conferindo a sandbox do Chromium"
SANDBOX="$DIR/node_modules/electron/dist/chrome-sandbox"
RESTRICT="$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)"
USERNS="$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null || echo 1)"
OWNER="$(stat -c '%U' "$SANDBOX" 2>/dev/null || echo '?')"
MODE="$(stat -c '%a' "$SANDBOX" 2>/dev/null || echo '?')"
if { [ "$RESTRICT" = "1" ] || [ "$USERNS" = "0" ]; } && { [ "$OWNER" != "root" ] || [ "$MODE" != "4755" ]; }; then
  cat <<EOF
Seu sistema bloqueia a sandbox padrão do Chromium (comum no Ubuntu 23.10+).
Para o IdleHub abrir com a proteção ligada, rode UMA vez:

  sudo chown root:root "$SANDBOX"
  sudo chmod 4755 "$SANDBOX"

(Repita depois de cada 'npm install' que atualizar o Electron.)
EOF
else
  echo "Sandbox ok."
fi

say "4/4 Criando o atalho no menu de aplicativos"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$APPS"
cat > "$APPS/idlehub.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=IdleHub
Comment=Suas contas do pokeidle farmando
Exec="$DIR/idlehub.sh"
Icon=idlehub
Terminal=false
Categories=Game;
EOF
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS" >/dev/null 2>&1 || true
echo "Atalho criado. O ícone aparece depois da primeira vez que o IdleHub abrir."

say "Pronto! Abra pelo menu (IdleHub) ou com: $DIR/idlehub.sh"
case "${XDG_CURRENT_DESKTOP:-}" in
  *GNOME*) echo "GNOME: para ver o ícone na bandeja, instale a extensão 'AppIndicator and KStatusNotifierItem Support'." ;;
esac
