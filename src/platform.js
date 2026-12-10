'use strict';
// Diferenças entre Windows e Linux (iniciar com o sistema, textos e caminhos mostrados na UI).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app } = require('electron');

const IS_LINUX = process.platform === 'linux';
const IS_WIN = process.platform === 'win32';

// Comando que reabre o IdleHub escondido na bandeja.
function launchArgs() {
  return app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'];
}

const autostartFile = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'idlehub.desktop');

// No Linux o padrão (freedesktop) é um atalho .desktop em ~/.config/autostart.
function linuxAutostart(on) {
  const file = autostartFile();
  if (!on) {
    fs.rmSync(file, { force: true });
    return;
  }
  const quote = (s) => `"${String(s).replace(/(["\\`$])/g, '\\$1')}"`;
  const exec = [process.execPath, ...launchArgs()].map(quote).join(' ');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    ['[Desktop Entry]', 'Type=Application', 'Name=IdleHub', 'Comment=Suas contas do pokeidle farmando', `Exec=${exec}`, 'Icon=idlehub', 'Terminal=false', 'X-GNOME-Autostart-enabled=true', ''].join('\n'),
  );
}

function setOpenAtLogin(on) {
  try {
    if (IS_LINUX) linuxAutostart(on);
    else app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, args: launchArgs() });
  } catch (err) {
    console.error('autostart:', err.message);
  }
}

// Linux: grava o ícone no tema do usuário para o atalho do menu e o autostart (Icon=idlehub).
function installIcon(image) {
  if (!IS_LINUX) return;
  try {
    const dir = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'icons', 'hicolor', '256x256', 'apps');
    const file = path.join(dir, 'idlehub.png');
    if (fs.existsSync(file)) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, image.toPNG());
  } catch (err) {
    console.error('ícone:', err.message);
  }
}

// O que a interface precisa saber para mostrar os textos certos.
function info() {
  return {
    os: IS_LINUX ? 'linux' : IS_WIN ? 'windows' : process.platform,
    systemName: IS_LINUX ? 'computador' : 'Windows',
    trayWhere: IS_LINUX ? 'na bandeja do sistema' : 'perto do relógio',
    braveExtensions: IS_LINUX
      ? '~/.config/BraveSoftware/Brave-Browser/Default/Extensions/<id>/<versão>'
      : '%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\User Data\\Default\\Extensions\\<id>\\<versão>',
  };
}

module.exports = { setOpenAtLogin, installIcon, info, IS_LINUX, IS_WIN };
