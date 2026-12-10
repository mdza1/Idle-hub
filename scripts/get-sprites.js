'use strict';
// Opcional: copia as imagens de um clone do PokéSprite para a pasta sprites/ do projeto,
// para tudo funcionar sem internet. Sem isso, o app baixa cada imagem na primeira vez que ela aparece.
// Uso: node scripts/get-sprites.js <pasta do pokesprite>
//   (clone com: git clone https://github.com/msikma/pokesprite.git)
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, 'pokemon-gen8', 'regular'))) {
  console.error('Uso: node scripts/get-sprites.js <pasta do pokesprite>');
  process.exit(1);
}
const dest = path.join(__dirname, '..', 'sprites');
let n = 0;
for (const part of [['pokemon-gen8', 'regular'], ['pokemon-gen8', 'shiny'], ['items']]) {
  const from = path.join(src, ...part);
  fs.cpSync(from, path.join(dest, ...part), { recursive: true, filter: (f) => fs.statSync(f).isDirectory() || f.endsWith('.png') });
}
const count = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
n = count(dest);
console.log(`${n} imagens em ${dest}`);
