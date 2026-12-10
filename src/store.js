'use strict';
// Leitura e gravação de arquivos JSON na pasta de dados do app (userData).
const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const fileOf = (name) => path.join(app.getPath('userData'), name);

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(fileOf(name), 'utf8'));
  } catch {
    return fallback;
  }
}

// Grava num arquivo temporário e renomeia, para não corromper se o app fechar no meio.
function writeJson(name, data) {
  const file = fileOf(name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function removeFile(name) {
  try {
    fs.unlinkSync(fileOf(name));
  } catch {
    // já não existia
  }
}

module.exports = { readJson, writeJson, removeFile };
