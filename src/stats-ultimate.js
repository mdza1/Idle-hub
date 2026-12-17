'use strict';
// Painel de farm do Ultimate PokeIdle. Lê (só leitura) as respostas que o próprio jogo recebe:
//  - POST /api/idle/batch: resultado de cada lote da caça automática (≈36 batalhas)
//  - GET  /api/home/me:    gold atual e nome do treinador
// Devolve o mesmo formato de view() do AccountStats (pokeidle), para o painel e o relatório.

const captures = require('./captures');

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v, max = 60) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const SHINY_DEDUP_MS = 120_000;

function emptySession(now = Date.now()) {
  return {
    start: now,
    xpTrainer: 0,
    xpPokemon: 0,
    gold: 0,
    kills: 0,
    bosses: 0,
    encounters: 0,
    captures: 0,
    shinySeen: 0,
    shinyCaught: 0,
    faints: 0,
    sales: 0,
    salesGold: 0,
    salesGems: 0,
    balls: 0,
    eggs: 0,
    batches: 0,
    drops: {},
    caught: {}, // nome → { n, shiny } (mini-Pokédex da sessão)
  };
}

// "Alola_Poni_Cave" → "Alola · Poni Cave"
function mapName(id) {
  const s = str(id, 80);
  if (!s) return null;
  const [region, ...rest] = s.split('_');
  return rest.length ? `${region} · ${rest.join(' ')}` : s;
}

// Drop em formato desconhecido: tenta os nomes de campo mais comuns.
function dropOf(d) {
  if (typeof d === 'string') return { key: d, name: d, qty: 1 };
  if (!d || typeof d !== 'object') return null;
  const slug = str(d.slug ?? d.item ?? d.item_slug ?? d.itemSlug ?? d.id ?? d.key, 80);
  const name = str(d.name ?? d.nome ?? d.label ?? d.display_name, 60) ?? slug;
  const qty = Math.floor(Number(d.qty ?? d.quantity ?? d.amount ?? d.count ?? d.qtd ?? 1) || 1);
  if (!name || qty <= 0 || qty > 1e6) return null;
  return { key: slug ?? name, name: name.replace(/_/g, ' '), qty };
}

class UltimateStats {
  constructor(saved, emit) {
    this.emit = emit;
    this.session = saved && typeof saved.start === 'number' && saved.ultimate ? { ...emptySession(saved.start), ...saved } : emptySession();
    this.session.ultimate = true;
    this.reset();
  }

  reset() {
    this.ready = false;
    this.lastMessageAt = 0;
    this.profile = {};
    this.place = null;
    this.active = null;
    this.wild = null;
    this.seenBatches = new Set();
    this.lastShiny = { key: null, at: 0 };
  }

  resetSession() {
    this.session = emptySession();
    this.session.ultimate = true;
  }

  // Compatível com AccountStats: o pokeidle usa isso para os objetivos.
  passeDone() {
    return false;
  }

  // path = caminho da API (sem domínio); data = JSON da resposta.
  handleApi(path, data) {
    if (!data || typeof data !== 'object') return;
    if (path.startsWith('/api/idle/batch')) this.batch(data);
    else if (path === '/api/home/me') {
      this.profile.nick = str(data.trainer, 40) ?? this.profile.nick;
      if (num(data.money) !== null) this.profile.money = data.money;
      this.ready = true;
    } else if (path === '/api/account/trainer-profile') {
      this.profile.nick = str(data.name, 40) ?? this.profile.nick;
      if (Array.isArray(data.team)) this.setTeam(data.team);
    } else if (path === '/api/character/summary' || path === '/api/character') {
      let party = data.party_json ?? data.party;
      if (typeof party === 'string') {
        try {
          party = JSON.parse(party);
        } catch {
          party = null;
        }
      }
      if (Array.isArray(party)) this.setTeam(party);
      this.profile.nick = str(data.name, 40) ?? this.profile.nick;
    }
    if (this.active && this.active.level == null) this.active.level = this.levelOf(this.active.id);
    this.lastMessageAt = Date.now();
  }

  batch(b) {
    if (b.duplicate || b.ok === false) return;
    const id = str(b.batch_id, 80);
    if (id) {
      if (this.seenBatches.has(id)) return;
      this.seenBatches.add(id);
      if (this.seenBatches.size > 200) this.seenBatches.delete(this.seenBatches.values().next().value);
    }
    this.ready = true;
    const s = this.session;
    const reports = Array.isArray(b.reports) ? b.reports.slice(0, 500) : [];
    if (!reports.length && !num(b.encounters)) return; // lote vazio (tempo de espera)
    s.batches += 1;
    s.encounters += num(b.encounters) ?? reports.length;
    s.kills += num(b.victories) ?? 0;
    s.captures += num(b.captures) ?? 0;
    s.xpPokemon += num(b.xp) ?? 0;
    s.gold += num(b.gold) ?? 0;
    s.balls += num(b.balls) ?? 0;
    for (const r of reports) {
      if (!r || typeof r !== 'object') continue;
      const feed = r.overworld_feed && typeof r.overworld_feed === 'object' ? r.overworld_feed : {};
      s.xpTrainer += num(feed.trainerXp) ?? 0;
      if (r.outcome && r.outcome !== 'win') s.faints += 1;
      const foe = r.foe && typeof r.foe === 'object' ? r.foe : null;
      if (foe) {
        this.wild = { name: str(foe.name) ?? str(foe.species), species: str(foe.species), level: num(foe.level), shiny: !!foe.shiny, hp: num(foe.hp), maxHp: num(foe.maxHp) };
        if (r.captured) {
          const key = str(foe.species) ?? this.wild.name;
          if (key) {
            s.caught ??= {};
            const c = s.caught[key] ?? (Object.keys(s.caught).length < 300 ? { n: 0, shiny: 0 } : null);
            if (c) {
              c.n += 1;
              if (foe.shiny) c.shiny += 1;
              s.caught[key] = c;
            }
          }
        }
        if (foe.shiny) this.shinySeen(foe);
      }
      if (r.captured) {
        const mon = captures.fromUltimate(r);
        if (mon.shiny) s.shinyCaught += 1;
        const kind = captures.kindOf(mon);
        if (kind) this.emit({ kind, name: mon.name, mon });
        // Só os nomes dos campos (sem valores), para o diagnóstico: uma vez para captura vendida e uma para guardada.
        const type = r.auto_sale ? 'vendida' : 'guardada';
        this.captureShapes ??= {};
        const names = (v) => Object.keys(v && typeof v === 'object' ? v : {}).join(',') || '-';
        this.captureShapes[type] ??= { ivs: mon.ivPct !== null, text: `capture: ${names(r.capture)} · mon: ${names(r.capture?.mon ?? r.capture?.pokemon)} · foe: ${names(r.foe)} · avaliação: ${names(r.capture_valuation)} · venda: ${names(r.auto_sale)} · manual: ${names(r.manual_capture)}` };
      }
      const tl = num(r.manual_capture?.capture_progress?.trainer_level);
      if (tl !== null) this.profile.level = tl;
      const xb = Array.isArray(r.xp_breakdown) ? r.xp_breakdown[0] : null;
      if (xb) this.active = { id: str(xb.monId, 80), name: str(xb.name) ?? str(xb.species), species: str(xb.species), level: this.levelOf(xb.monId) };
      const map = mapName(feed.source?.mapId);
      if (map) this.place = map;
      if (r.auto_sale && typeof r.auto_sale === 'object') {
        s.sales += 1;
        s.salesGold += num(r.auto_sale.gold ?? r.auto_sale.value ?? r.auto_sale.total) ?? 0;
      }
      if (feed.egg) {
        s.eggs += 1;
        this.addDrop({ key: 'ovo', name: 'Ovo', qty: 1 }, true);
      }
      if (Array.isArray(feed.drops)) for (const d of feed.drops.slice(0, 50)) this.addDrop(dropOf(d));
    }
    for (const a of Array.isArray(b.legendary_item_announcements) ? b.legendary_item_announcements.slice(0, 20) : []) {
      const d = dropOf(a?.item ?? a);
      if (d) this.addDrop(d, true);
    }
  }

  setTeam(list) {
    this.team = list
      .slice(0, 6)
      .filter((m) => m && typeof m === 'object')
      .map((m) => ({
        id: str(m.id ?? m.uid ?? m.monId, 80),
        level: num(m.level),
        name: str(m.nickname ?? m.name) ?? str(m.species),
        species: str(m.species ?? m.species_id ?? m.speciesName),
        shiny: m.shiny === true || m.is_shiny === true,
      }));
  }

  levelOf(monId) {
    return num(this.team?.find((m) => m?.id === monId)?.level);
  }

  addDrop(d, rare = false) {
    if (!d) return;
    const drops = this.session.drops;
    const key = `u:${d.key}`;
    if (!drops[key] && Object.keys(drops).length >= 500) return;
    const cur = drops[key] ?? { id: null, name: d.name, qty: 0, rare };
    cur.qty += d.qty;
    drops[key] = cur;
    if (rare) this.emit({ kind: 'rare', name: d.name, qty: d.qty });
  }

  shinySeen(foe) {
    const key = `${foe.species}|${foe.level}`;
    const now = Date.now();
    if (key === this.lastShiny.key && now - this.lastShiny.at < SHINY_DEDUP_MS) return;
    this.lastShiny = { key, at: now };
    this.session.shinySeen += 1;
    this.emit({ kind: 'shiny-seen', name: str(foe.name) ?? str(foe.species) });
  }

  view() {
    const now = Date.now();
    const s = this.session;
    const hours = Math.max(now - s.start, 60_000) / 3_600_000;
    const perHour = (v) => Math.round(v / hours);
    const drops = Object.values(s.drops)
      .map((d) => ({ id: null, name: d.name, qty: d.qty, rare: !!d.rare }))
      .sort((a, b) => b.qty - a.qty);
    return {
      ready: this.ready,
      lastMessageAt: this.lastMessageAt,
      profile: { ...this.profile },
      place: this.place,
      active: this.active ? { ...this.active } : null,
      wild: this.wild ? { ...this.wild } : null,
      team: (this.team ?? []).filter((m) => m.name || m.species).map((m) => ({ ...m, active: m.id === this.active?.id })),
      caught: Object.entries(s.caught ?? {})
        .map(([name, c]) => ({ name, n: c.n, shiny: c.shiny > 0 }))
        .sort((a, b) => b.n - a.n),
      auto: { balls: true, potions: false, revives: false },
      session: {
        start: s.start,
        xpTrainer: s.xpTrainer,
        xpPokemon: s.xpPokemon,
        gold: s.gold,
        kills: s.kills,
        bosses: 0,
        encounters: s.encounters,
        captures: s.captures,
        shinySeen: s.shinySeen,
        shinyCaught: s.shinyCaught,
        faints: s.faints,
        sales: s.sales,
        salesGold: s.salesGold,
        salesGems: 0,
        balls: s.balls,
        eggs: s.eggs,
        batches: s.batches,
        spent: 0,
        profit: s.gold,
        perHour: {
          xpTrainer: perHour(s.xpTrainer),
          xpPokemon: perHour(s.xpPokemon),
          gold: perHour(s.gold), // só o gold das batalhas (vendas ficam à parte)
          kills: perHour(s.kills),
          captures: perHour(s.captures),
        },
      },
      placeType: null,
      passeDone: false,
      rare: drops.filter((d) => d.rare).map((d) => ({ key: d.name, label: d.name, where: 'ultimate', qty: d.qty })),
      drops: drops.filter((d) => !d.rare),
      tokens: [],
      bag: [],
      alerts: [],
      ultimate: true,
    };
  }
}

module.exports = { UltimateStats };
