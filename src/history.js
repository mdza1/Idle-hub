'use strict';
// Histórico por dia: soma o que cada conta fez (XP, gold, abates, drops raros, horas online).
const { readJson, writeJson } = require('./store');

const FIELDS = ['xpTrainer', 'xpPokemon', 'gold', 'kills', 'bosses', 'captures', 'shinySeen', 'shinyCaught'];
const KEEP_DAYS = 120;
const TICK_MS = 10_000;

const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function emptyDay() {
  const o = Object.fromEntries(FIELDS.map((f) => [f, 0]));
  o.rare = {};
  o.onlineMs = 0;
  return o;
}

class History {
  constructor() {
    const saved = readJson('history.json', {});
    this.days = saved.days && typeof saved.days === 'object' ? saved.days : {};
    this.base = saved.base && typeof saved.base === 'object' ? saved.base : {}; // id -> { start, values, rare }
    this.dirty = false;
    this.saveTimer = setInterval(() => this.save(), 60_000);
  }

  // Recebe, a cada 10 s, a sessão de farm e se a conta está online.
  tick(id, session, online) {
    const today = dayKey();
    const day = ((this.days[today] ??= {})[id] ??= emptyDay());
    const rareNow = {};
    for (const [k, d] of Object.entries(session.drops ?? {})) if (k.startsWith('r:') && d && typeof d.qty === 'number') rareNow[k.slice(2)] = d.qty;
    const prev = this.base[id];
    const same = prev && prev.start === session.start;
    for (const f of FIELDS) {
      const cur = Number(session[f]) || 0;
      const before = same ? Number(prev.values[f]) || 0 : 0;
      const delta = cur >= before ? cur - before : cur; // sessão zerada: conta do zero
      if (delta > 0) {
        day[f] += delta;
        this.dirty = true;
      }
    }
    for (const [k, cur] of Object.entries(rareNow)) {
      const before = same ? Number(prev.rare?.[k]) || 0 : 0;
      const delta = cur >= before ? cur - before : cur;
      if (delta > 0) {
        day.rare[k] = (day.rare[k] ?? 0) + delta;
        this.dirty = true;
      }
    }
    if (online) {
      day.onlineMs += TICK_MS;
      this.dirty = true;
    }
    this.base[id] = { start: session.start, values: Object.fromEntries(FIELDS.map((f) => [f, Number(session[f]) || 0])), rare: rareNow };
  }

  forget(id) {
    delete this.base[id];
    for (const d of Object.values(this.days)) delete d[id];
    this.dirty = true;
  }

  save() {
    if (!this.dirty) return;
    const keys = Object.keys(this.days).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete this.days[k];
    writeJson('history.json', { days: this.days, base: this.base });
    this.dirty = false;
  }

  // Últimos N dias, do mais novo para o mais antigo.
  view(n = 30) {
    return Object.keys(this.days)
      .sort()
      .reverse()
      .slice(0, n)
      .map((date) => ({ date, accounts: this.days[date] }));
  }
}

module.exports = { History, TICK_MS, dayKey };
