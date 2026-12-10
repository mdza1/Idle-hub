'use strict';
// Cria node_modules/electron/dist/IdleHub.exe: cópia do electron.exe com o ícone do IdleHub e o nome IdleHub.
// Assim, rodando pelo IdleHub.cmd, a barra de tarefas e os avisos do Windows mostram o IdleHub (não o Electron).
// Fica na mesma pasta do electron.exe porque precisa das DLLs dele. Refaz sozinho se o Electron for atualizado.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'node_modules', 'electron', 'dist');
const src = path.join(dist, 'electron.exe');
const out = path.join(dist, 'IdleHub.exe');
const ico = path.join(root, 'build', 'icon.ico');
const rcedit = path.join(root, 'node_modules', 'electron-winstaller', 'vendor', 'rcedit.exe');

const stamp = (f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0);
if (process.platform !== 'win32') process.exit(0);
// O instalador copia esta pasta inteira: antes de gerar, tira a cópia (o instalador já tem o seu IdleHub.exe).
if (process.argv.includes('--remove')) {
  fs.rmSync(out, { force: true });
  process.exit(0);
}
if (stamp(out) > Math.max(stamp(src), stamp(ico)) && !process.argv.includes('--force')) process.exit(0);
if (!fs.existsSync(rcedit)) {
  console.error('rcedit não encontrado; usando electron.exe');
  process.exit(1);
}
const tmp = `${out}.tmp`;
fs.copyFileSync(src, tmp);
const version = require(path.join(root, 'package.json')).version;
execFileSync(rcedit, [
  tmp,
  '--set-icon', ico,
  '--set-version-string', 'FileDescription', 'IdleHub',
  '--set-version-string', 'ProductName', 'IdleHub',
  '--set-version-string', 'InternalName', 'IdleHub',
  '--set-version-string', 'OriginalFilename', 'IdleHub.exe',
  '--set-file-version', version,
  '--set-product-version', version,
]);
fs.renameSync(tmp, out);
console.log('IdleHub.exe pronto');
