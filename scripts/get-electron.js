'use strict';
// Plano B para baixar o Electron quando o "npm install" não consegue.
// O instalador do pacote electron usa um módulo nativo que precisa do "Visual C++ Redistributable"
// da Microsoft; em PCs sem ele, o npm termina sem erro mas não baixa nada. Aqui a gente baixa o
// mesmo .zip oficial (GitHub do Electron), confere o SHA-256 com a lista que vem no próprio pacote
// e extrai com o tar do sistema. Uso: node scripts/get-electron.js (o IdleHub.cmd chama sozinho).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const pkgDir = path.join(__dirname, '..', 'node_modules', 'electron');
const dist = path.join(pkgDir, 'dist');
const exe = process.platform === 'win32' ? 'electron.exe' : process.platform === 'darwin' ? 'Electron.app/Contents/MacOS/Electron' : 'electron';

if (fs.existsSync(path.join(dist, exe))) process.exit(0);
if (!fs.existsSync(path.join(pkgDir, 'package.json'))) {
  console.error('Rode "npm install" primeiro.');
  process.exit(1);
}
const { version } = require(path.join(pkgDir, 'package.json'));
const file = `electron-v${version}-${process.platform}-${process.arch}.zip`;
const url = `https://github.com/electron/electron/releases/download/v${version}/${file}`;
const checksums = JSON.parse(fs.readFileSync(path.join(pkgDir, 'checksums.json'), 'utf8'));
const expected = checksums[file];
if (!expected) {
  console.error(`Não há Electron ${version} para ${process.platform}-${process.arch}.`);
  process.exit(1);
}

function download(u, dest, hops = 0) {
  return new Promise((resolve, reject) => {
    https
      .get(u, { headers: { 'User-Agent': 'idlehub-setup' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) {
          res.resume();
          return resolve(download(new URL(res.headers.location, u).toString(), dest, hops + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`download falhou (HTTP ${res.statusCode})`));
        }
        const total = Number(res.headers['content-length']) || 0;
        let got = 0;
        let shown = -1;
        res.on('data', (c) => {
          got += c.length;
          const pct = total ? Math.floor((got / total) * 10) * 10 : -1;
          if (pct !== shown && pct >= 0) {
            shown = pct;
            process.stdout.write(`  ${pct}%`);
          }
        });
        const out = fs.createWriteStream(dest);
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve()));
        out.on('error', reject);
      })
      .on('error', reject);
  });
}

(async () => {
  const tmp = path.join(os.tmpdir(), `idlehub-${file}`);
  console.log(`Baixando o Electron ${version} (plano B)...`);
  await download(url, tmp);
  console.log('');
  const hash = crypto.createHash('sha256').update(fs.readFileSync(tmp)).digest('hex');
  if (hash !== expected) {
    fs.rmSync(tmp, { force: true });
    throw new Error('o arquivo baixado não confere (SHA-256 diferente). Tente de novo.');
  }
  fs.mkdirSync(dist, { recursive: true });
  // Windows 10+ tem o tar (bsdtar), que abre .zip. No Linux/macOS usa o unzip.
  if (process.platform === 'win32') execFileSync('tar', ['-xf', tmp, '-C', dist], { stdio: 'inherit' });
  else execFileSync('unzip', ['-oq', tmp, '-d', dist], { stdio: 'inherit' });
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(path.join(pkgDir, 'path.txt'), exe); // o pacote electron lê este arquivo para achar o programa
  console.log('Electron pronto.');
})().catch((err) => {
  console.error(`Não consegui baixar o Electron: ${err.message}`);
  process.exit(1);
});
