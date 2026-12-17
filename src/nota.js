'use strict';
// Nota (0 a 10) de um Pokémon do pokeidle.io. O servidor nem sempre manda a nota junto com a captura; o próprio jogo
// calcula na tela a partir dos IVs, qualidade, potência, shiny e dos atributos base da espécie. Aqui é a mesma conta.
// Os atributos base vêm da lista pública do jogo, baixada uma vez por dia e guardada (só o necessário) na pasta de dados.
const { readJson, writeJson } = require('./store');

const FILE = 'especies-pokeidle.json';
const LISTS = ['creatures', 'creatures-novos', 'creatures-outland-novos', 'creatures-formas'].map((n) => `https://pokeidle.io/assets/${n}.json`);
const FRESH_MS = 24 * 3600_000;
const KEYS = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'];
const FIELDS = ['baseHp', 'baseAtk', 'baseDef', 'baseSpAtk', 'baseSpDef', 'baseSpeed'];
const EXPO = [0.95, 0.8, 0.8, 0.8, 0.8, 0.95];
const POTENCIA = [1, 1.05, 1.1, 1.25, 2];
const IV = { min: 1, max: 32 };
const QUALITY = { min: 0.8, max: 1.8 };
const REF = [80, 80, 80, 80, 80, 80];
const STEP = 0.1; // cada evolução vale pelo menos +0,1 sobre a forma anterior

let species = new Map(); // id → { b: [6 atributos base], from: [ids da forma anterior] }

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const same = (v) => KEYS.map(() => v);

function strength(bases, ivs, quality, potencia, shiny) {
  const q = clamp(quality, QUALITY.min, QUALITY.max);
  const mult = POTENCIA[clamp(Math.round(potencia), 1, 5) - 1] * (shiny ? 3 : 1);
  return bases.reduce((sum, b, i) => sum + Math.round((b + 2 * ivs[i]) * q ** EXPO[i] * mult), 0);
}
const limits = (bases) => [strength(bases, same(IV.min), QUALITY.min, 1, false), strength(bases, same(IV.max), QUALITY.max, 5, true)];
const REF_LIMITS = limits(REF).map(Math.log);
const score = (sum) => {
  const [lo, hi] = REF_LIMITS;
  return clamp(Math.round(clamp((10 * (Math.log(sum) - lo)) / (hi - lo), 0, 10) * 1000) / 1000 / 10, 0, 1);
};
function notaWith(bases, args) {
  const [min, max] = limits(bases).map(score);
  return max > min ? Math.round(((10 * (clamp(score(strength(bases, ...args)), min, max) - min)) / (max - min)) * 1000) / 1000 : 0;
}

// Nota do Pokémon capturado ({ speciesId, ivs, quality, potencia, shiny }), ou null se faltar dado.
function notaOf(pk) {
  const ivs = KEYS.map((k) => Number(pk?.ivs?.[k]));
  const quality = Number(pk?.quality);
  const potencia = Number(pk?.potencia);
  const sp = species.get(pk?.speciesId);
  if (!sp || !ivs.every((v) => v >= IV.min && v <= 999) || !(quality > 0) || !(potencia >= 1)) return null;
  const args = [ivs, quality, potencia, pk.shiny === true];
  let nota = notaWith(sp.b, args);
  const seen = new Set([pk.speciesId]);
  let layer = sp.from;
  for (let steps = 1; layer.length && steps <= 12; steps++) {
    const next = [];
    for (const id of layer) {
      const older = species.get(id);
      if (!older || seen.has(id)) continue;
      seen.add(id);
      nota = Math.max(nota, Math.min(10, notaWith(older.b, args) + steps * STEP));
      next.push(...older.from);
    }
    layer = next;
  }
  return Math.round(nota * 1000) / 1000;
}

function useTable(table) {
  species = new Map(Object.entries(table).map(([id, b]) => [Number(id), { b: b.slice(0, 6), from: [] }]));
  for (const [id, b] of Object.entries(table)) if (b[6]) species.get(b[6])?.from.push(Number(id));
}

// Deixa a lista de espécies pronta: usa a guardada na hora e renova se tiver mais de um dia. Sem internet, segue com a antiga.
async function loadSpecies(fetch, log = () => {}) {
  const saved = readJson(FILE, null);
  if (saved?.species) useTable(saved.species);
  if (saved?.species && Date.now() - saved.at < FRESH_MS) return;
  const table = {};
  const byName = new Map();
  const outland = [];
  for (const url of LISTS) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      for (const c of (await res.json())?.creatures ?? []) {
        const bases = FIELDS.map((k) => Number(c?.[k]));
        let id = c?.pokeId;
        if (id >= 10501 && id < 10548) id -= 8500; // números antigos da Outland
        if (!Number.isInteger(id) || !bases.every((v) => v > 0)) continue;
        const isOutland = id >= 2001 && id < 2059;
        table[id] = [...bases, isOutland ? 0 : Number(c.evolvesToId) || 0];
        if (isOutland) outland.push([id, String(c.name)]);
        else if (id < 2000) byName.set(String(c.name).toLowerCase(), id);
      }
    } catch (e) {
      log(`espécies do pokeidle: ${url.split('/').pop()}: ${e.message}`);
      if (url === LISTS[0]) return; // sem a lista principal não adianta guardar
    }
  }
  // Outland usa os atributos da espécie comum: "Toxic Toxicroak" → Toxicroak, "Milch-Miltank" → Miltank.
  for (const [id, name] of outland) {
    const base = table[byName.get(name.toLowerCase().split(/[\s-]/).pop())];
    if (base) table[id] = [...base.slice(0, 6), 0];
  }
  if (!Object.keys(table).length) return;
  useTable(table);
  writeJson(FILE, { at: Date.now(), species: table });
}

module.exports = { notaOf, loadSpecies };
