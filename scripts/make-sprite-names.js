'use strict';
// Gera src/sprite-names.json a partir de um clone do PokéSprite (https://github.com/msikma/pokesprite):
// nome do Pokémon (inglês, japonês, chinês) → arquivo, e nome do item → arquivo.
// Só nomes e caminhos (dados MIT do PokéSprite); as imagens não entram aqui.
// Uso: node scripts/make-sprite-names.js <pasta do pokesprite>
const fs = require('fs');
const path = require('path');
const { norm } = require('../src/sprites');

const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, 'data', 'pokemon.json'))) {
  console.error('Uso: node scripts/make-sprite-names.js <pasta do pokesprite>');
  process.exit(1);
}

const dex = JSON.parse(fs.readFileSync(path.join(src, 'data', 'pokemon.json'), 'utf8'));
const files = fs.readdirSync(path.join(src, 'pokemon-gen8', 'regular')).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();
const shiny = new Set(fs.readdirSync(path.join(src, 'pokemon-gen8', 'shiny')).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)));

const names = {};
for (const p of Object.values(dex)) {
  const slug = p.slug?.eng;
  if (!slug || !files.includes(slug)) continue;
  const keys = [p.name?.eng, p.name?.jpn, p.name?.jpn_ro, p.name?.chs, slug, String(Number(p.idx))];
  for (const k of keys) {
    const n = k && norm(k);
    if (n && !(n in names)) names[n] = slug;
  }
}

// Itens: a pasta conta (ball/ultra.png → "ultraball"); as mais usadas ganham dos nomes repetidos.
const ORDER = ['ball', 'medicine', 'evo-item', 'valuable-item', 'battle-item', 'hold-item', 'berry', 'key-item'];
const cats = fs.readdirSync(path.join(src, 'items')).sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
const items = {};
for (const cat of cats) {
  const dir = path.join(src, 'items', cat);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.png'))) {
    const base = f.slice(0, -4);
    const key = norm(cat === 'ball' ? `${base} ball` : base);
    if (!(key in items)) items[key] = `${cat}/${base}`;
  }
}

const out = { source: 'PokéSprite (MIT) — https://github.com/msikma/pokesprite', names, files, noShiny: files.filter((f) => !shiny.has(f)), items };
const dest = path.join(__dirname, '..', 'src', 'sprite-names.json');
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`${Object.keys(names).length} nomes, ${files.length} imagens, ${Object.keys(items).length} itens → ${dest}`);
