'use strict';
// Capturas que merecem aparecer na Atividade: shiny (nos dois jogos), IV de 80% ou mais no Ultimate
// e nota 3,5 ou mais no pokeidle.io. Aqui os dados de cada jogo viram um formato só ("mon"):
// { game, name, species, level, shiny, gender, ivs: [hp, atk, def, atk esp., def esp., vel] | null, ivMax, ivSum, ivPct, nota, … }
// Campo que o jogo não mandar fica null, e a interface não mostra.
const { notaOf } = require('./nota');

const MIN_IV_PCT = 80;
const MIN_NOTA = 3.5;

const num = (v) => (v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v, max = 40) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

// Junta os 6 IVs na ordem padrão; null se faltar algum.
function ivList(ivs, keys) {
  const list = keys.map((names) => num(names.map((k) => ivs?.[k]).find((v) => v !== undefined)));
  return list.every((v) => v !== null && v >= 0 && v <= 999) ? list : null;
}
const sum = (list) => (list ? list.reduce((a, b) => a + b, 0) : null);

// ---------- pokeidle.io: evento "capturado" ----------
const POKE_IVS = [['hp'], ['atk'], ['def'], ['spAtk'], ['spDef'], ['speed']];
function fromPokeidle(ev, fallbackName = null) {
  const pk = obj(ev?.pokemon) ?? {};
  const ivs = ivList(pk.ivs, POKE_IVS);
  return {
    game: 'pokeidle',
    name: str(pk.nome) ?? fallbackName,
    species: null,
    level: num(pk.level),
    shiny: pk.shiny === true,
    gender: null,
    ivs,
    ivMax: 32,
    ivSum: sum(ivs),
    nota: num(pk.nota) ?? notaOf(pk),
    quality: num(pk.quality),
    potencia: num(pk.potencia),
    sold: num(ev?.vendidoAuto) || null,
    depot: !!ev?.paraDepot,
  };
}

// ---------- Ultimate: relatório de uma batalha com captura ----------
const ULT_IVS = [['hp'], ['atk', 'attack'], ['def', 'defense'], ['spa', 'spAtk', 'sp_atk'], ['spd', 'spDef', 'sp_def'], ['spe', 'speed']];
const GENDER = { m: 'M', male: 'M', '♂': 'M', f: 'F', female: 'F', '♀': 'F' };
// Nomes em código viram texto: "ultra_ball" → "Ultra Ball".
const words = (v) => str(v)?.replace(/[_-]+/g, ' ').replace(/(^|\s)\S/g, (c) => c.toUpperCase()) ?? null;
// "TYRANITAR" → "Tyranitar" (nomes já escritos normalmente ficam como estão).
const title = (v) => (v && (v === v.toUpperCase() || v === v.toLowerCase()) ? words(v.toLowerCase()) : v);
const nameIn = (v) => words(obj(v) ? v.label ?? v.name ?? v.slug : v);

function fromUltimate(report) {
  const cap = obj(report.capture) ?? {};
  const foe = obj(report.foe) ?? {};
  const mon = obj(cap.mon) ?? obj(cap.pokemon) ?? obj(report.captured_mon) ?? obj(report.captured_pokemon) ?? (cap.ivs || cap.species ? cap : {});
  const ivs = ivList(obj(mon.ivs), ULT_IVS);
  const summary = obj(mon.ivSummary) ?? obj(mon.iv_summary) ?? {};
  const ivSum = sum(ivs) ?? num(mon.ivTotal ?? mon.iv_total ?? summary.total);
  const sale = obj(report.auto_sale);
  return {
    game: 'ultimate',
    name: title(str(mon.name) ?? str(foe.name) ?? str(mon.species) ?? str(foe.species)),
    species: str(mon.species) ?? str(foe.species),
    level: num(mon.level) ?? num(foe.level),
    shiny: !!(mon.shiny ?? foe.shiny),
    gender: GENDER[String(mon.gender ?? foe.gender ?? '').toLowerCase()] ?? null,
    ivs,
    ivMax: 31,
    ivSum,
    ivPct: ivSum !== null ? Math.round((ivSum / 186) * 1000) / 10 : num(mon.ivPercent ?? mon.iv_percent ?? summary.percent),
    nature: nameIn(mon.nature),
    ability: nameIn(mon.ability),
    rarity: str(mon.speciesTierLabel) ?? nameIn(mon.speciesTier ?? foe.speciesTier),
    ball: nameIn(report.capture_ball ?? cap.ball),
    sold: sale ? num(sale.gold ?? sale.value ?? sale.total) || null : null,
  };
}

// Tipo do aviso desta captura, ou null se for uma captura comum.
function kindOf(mon) {
  if (mon.shiny) return 'shiny-caught';
  if (mon.game === 'ultimate' ? mon.ivPct >= MIN_IV_PCT : mon.nota >= MIN_NOTA) return 'good-caught';
  return null;
}

// "IV 84%" ou "nota 3,74"
function scoreText(mon) {
  if (mon?.nota != null) return `nota ${mon.nota.toFixed(2).replace('.', ',')}`;
  if (mon?.ivPct != null) return `IV ${Math.floor(mon.ivPct)}%`;
  return null;
}

module.exports = { fromPokeidle, fromUltimate, kindOf, scoreText };
