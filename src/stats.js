'use strict';
// Lê as mensagens do jogo (welcome, estado, batalha, amigos) e monta o painel de farm de uma conta.
// Funciona igual no modo leve e no modo navegador (as mensagens vêm do mesmo WebSocket).

const captures = require('./captures');

const LOW_STOCK = 10;
const SHINY_DEDUP_MS = 120_000;
const DEFAULT_BOSS_TOKEN = 70000;

// Drops raros acompanhados à parte. "where" = onde costumam cair.
const RARE = [
  { key: 'bossToken', id: 70000, name: 'Bronze Boss Token', label: 'Boss Token', where: 'outland' },
  { key: 'fragChave', id: 70011, name: 'Key Fragment', label: 'Frag. de Chave', where: 'outland' },
  { key: 'fragShiny', id: 70012, name: 'Shiny Stone Fragment', label: 'Frag. Shiny Stone', where: 'outland' },
  { key: 'fragBike', id: 70013, name: 'Bicycle Fragment', label: 'Frag. Bicicleta', where: 'outland' },
  { key: 'osso', id: 70018, name: 'Sacrifice Bone', label: 'Osso', where: 'outland' },
  { key: 'fragMega', id: 70014, name: 'Mega Stone Fragment', label: 'Frag. Mega', where: 'boss' },
  { key: 'fragMegaShiny', id: 70015, name: 'Mega Shiny Stone Fragment', label: 'Frag. Mega Shiny', where: 'boss' },
  { key: 'tmPeca', id: 59194, name: 'TM Disk Piece', label: 'Frag. Z-Move', where: 'boss' },
  { key: 'tmAoe', id: 40530, name: 'AoE TM Disk Piece', label: 'TM AoE', where: 'boss' },
  { key: 'ticketMistico', id: 70090, name: 'Mystic Ticket', label: 'Ticket Místico', where: 'boss' },
  { key: 'ticketSafari', id: 70095, name: 'Safari Ticket', label: 'Ticket Safari', where: 'boss' },
  { key: 'fragOvo', id: 70017, name: 'Shiny Egg Fragment', label: 'Frag. Ovo Shiny', where: 'unova' },
];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v, max = 60) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

function emptySession(now = Date.now()) {
  return {
    start: now,
    xpTrainer: 0,
    xpPokemon: 0,
    gold: 0,
    kills: 0,
    bosses: 0,
    captures: 0,
    shinySeen: 0,
    shinyCaught: 0,
    faints: 0,
    sales: 0,
    salesGold: 0,
    salesGems: 0,
    drops: {},
    balls: {},
    potions: {},
    revives: {},
    tokens: {},
    caught: {}, // nome → { n, shiny } (mini-Pokédex da sessão)
  };
}

function addTo(map, id, qty = 1) {
  const key = Number(id);
  const n = Math.floor(Number(qty) || 1);
  if (!Number.isInteger(key) || key <= 0 || n <= 0 || n > 1e6) return;
  if (!(key in map) && Object.keys(map).length >= 500) return;
  map[key] = (map[key] ?? 0) + n;
}

function fillCounts(target, source) {
  if (!source || typeof source !== 'object') return;
  target.clear();
  for (const [k, v] of Object.entries(source).slice(0, 2000)) {
    const id = Number(k);
    const q = num(v);
    if (Number.isInteger(id) && q !== null) target.set(id, q);
  }
}

class AccountStats {
  constructor(saved, emit) {
    this.emit = emit;
    this.session = saved && typeof saved.start === 'number' ? { ...emptySession(saved.start), ...saved } : emptySession();
    // Formato antigo dos drops (id -> número): descarta.
    if (Object.values(this.session.drops).some((v) => typeof v !== 'object')) this.session.drops = {};
    this.reset();
  }

  // Zera o que vem do jogo (não a sessão de farm).
  reset() {
    this.ready = false;
    this.lastMessageAt = 0;
    this.profile = {};
    this.place = {};
    this.serverOffset = 0;
    this.pokemons = new Map();
    this.activeId = null;
    this.wild = null;
    this.balls = new Map();
    this.items = new Map();
    this.stockKnown = false;
    this.auto = { ballIds: [], potionIds: [], reviveIds: [], ballsUntilCatch: false, ballsNonStop: false, potions: false, revives: false };
    this.hunts = new Map();
    this.ballCatalog = new Map();
    this.itemNames = new Map();
    this.stock = { bolas: 'ok', 'poções': 'ok', revives: 'ok' };
    this.lastShinyKey = null;
    this.lastShinyAt = 0;
    this.rareIds = Object.fromEntries(RARE.map((r) => [r.key, r.id]));
    this.passeUltimo = null;
    this.noNota = new Map(); // capturas ainda sem nota: id do Pokémon → mon (a nota pode chegar logo depois)
    this.buyAcks = 0; // compras confirmadas pelo servidor (para a reposição automática)
    this.lastBuy = null;
  }

  // O passe de hoje já foi resgatado? (dia do jogo começa 00:00 de Brasília = 03:00 UTC)
  passeDone(now = Date.now()) {
    if (this.passeUltimo === null) return false;
    return this.passeUltimo === Math.floor((now + this.serverOffset - 3 * 3600_000) / 86_400_000);
  }

  // Qual drop raro é este item (pelo id atual do jogo ou pelo nome)?
  rareOf(id, name) {
    for (const r of RARE) {
      if ((id !== null && id === this.rareIds[r.key]) || (name && name === r.name)) return r;
    }
    return null;
  }

  resetSession() {
    this.session = emptySession();
  }

  handle(msg) {
    if (!msg || typeof msg !== 'object') return;
    this.lastMessageAt = Date.now();
    switch (msg.t) {
      case 'welcome':
        this.welcome(msg);
        break;
      case 'estado':
        this.applyState(msg.estado);
        break;
      case 'batalha':
        this.battle(msg.ev);
        break;
      case 'amigos':
        this.friends(msg);
        return;
      case 'passe': {
        // Resposta do servidor ao resgate do passe: { resgate: { degrau, premios: [{ tipo, id, qtd, trilha }] } }
        const rs = msg.resgate;
        if (!rs || typeof rs !== 'object') return;
        this.passeUltimo = Math.floor((Date.now() + this.serverOffset - 3 * 3600_000) / 86_400_000);
        const premios = (Array.isArray(rs.premios) ? rs.premios : []).slice(0, 8).map((p) => {
          const qtd = num(p?.qtd) ?? 1;
          const nome = p?.tipo === 'bola' ? this.ballCatalog.get(num(p.id))?.name ?? `bola ${p.id}` : str(p?.nome) ?? str(p?.tipo) ?? 'prêmio';
          return `${qtd}× ${nome}`;
        });
        this.emit({ kind: 'auto', text: `Passe de batalha resgatado${num(rs.degrau) != null ? ` (dia ${rs.degrau})` : ''}${premios.length ? `: ${premios.join(', ')}` : ''}.` });
        return;
      }
      case 'campo.init':
        if (typeof msg.slug === 'string' && this.hunts.has(msg.slug)) {
          this.place.huntSlug = msg.slug;
          this.place.huntName = null;
        }
        return;
      default:
        return;
    }
    this.checkStock();
  }

  welcome(m) {
    if (Array.isArray(m.catalogoBolas)) {
      for (const b of m.catalogoBolas) {
        const id = num(b?.id);
        const name = str(b?.nome);
        if (id !== null && name) this.ballCatalog.set(id, { name, price: num(b.priceGold) });
      }
    }
    if (Array.isArray(m.hunts)) {
      this.hunts.clear();
      for (const h of m.hunts) {
        const slug = str(h?.slug);
        const name = str(h?.nome);
        if (slug && name) this.hunts.set(slug, { name, area: str(h.area, 30), level: num(h.nivel) });
      }
    }
    if (Array.isArray(m.itensNossos)) {
      for (const it of m.itensNossos) {
        const id = num(it?.id);
        const name = str(it?.name);
        if (id !== null && name) this.itemNames.set(id, { name, npcPrice: num(it.npcPrice), category: str(it.category, 24) });
      }
    }
    // O jogo informa os ids atuais de alguns fragmentos.
    const idIn = (o, k) => (o && typeof o === 'object' ? num(o[k]) : null);
    const dyn = {
      fragChave: idIn(m.casas?.fragmento, 'itemId'),
      fragShiny: idIn(m.shinyStone, 'fragmentoId'),
      fragBike: idIn(m.bicicletas?.fragmento, 'itemId'),
      fragOvo: idIn(m.ovoShiny, 'fragmentoId'),
    };
    for (const [k, v] of Object.entries(dyn)) if (v !== null) this.rareIds[k] = v;
    this.applyState(m.estado);
    this.ready = true;
  }

  applyState(e) {
    if (!e || typeof e !== 'object') return;
    const p = this.profile;
    if (num(e.servidorAgora) !== null) this.serverOffset = e.servidorAgora - Date.now();
    if ('nick' in e) p.nick = str(e.nick, 40) ?? p.nick;
    for (const k of ['level', 'xp', 'xpNivel', 'xpProximo', 'gold', 'diamonds', 'orbs']) if (k in e) p[k] = num(e[k]);
    if ('huntSlug' in e) {
      this.place.huntSlug = str(e.huntSlug);
      this.place.huntName = null;
    }
    if ('noCentro' in e) this.place.inCenter = e.noCentro === true;
    if ('centroLivreEm' in e) this.place.centerFreeAt = num(e.centroLivreEm);
    if ('boss' in e) this.place.boss = !!(e.boss && typeof e.boss === 'object' && e.boss.arena);
    if ('mistico' in e) this.place.mystic = !!e.mistico;
    if ('safari' in e) this.place.safari = !!(e.safari && typeof e.safari === 'object' && e.safari.dentro);
    if ('activeId' in e) this.activeId = num(e.activeId);
    if ('passe' in e && e.passe && typeof e.passe === 'object') this.passeUltimo = num(e.passe.ultimo);
    if ('selvagem' in e) this.wild = this.toWild(e.selvagem);
    if (e.automation && typeof e.automation === 'object') {
      const a = e.automation;
      const ids = (v) => (Array.isArray(v) ? v.map(num).filter((x) => x !== null) : []);
      if ('ballIds' in a) this.auto.ballIds = ids(a.ballIds);
      if ('potionIds' in a) this.auto.potionIds = ids(a.potionIds);
      if ('reviveIds' in a) this.auto.reviveIds = ids(a.reviveIds);
      if ('autoBallAteCapturar' in a) this.auto.ballsUntilCatch = a.autoBallAteCapturar === true;
      if ('autoBallSemParar' in a) this.auto.ballsNonStop = a.autoBallSemParar === true;
      if ('autoPotion' in a) this.auto.potions = a.autoPotion === true;
      if ('autoRevive' in a) this.auto.revives = a.autoRevive === true;
    }
    if ('balls' in e) {
      fillCounts(this.balls, e.balls);
      this.stockKnown = true;
    }
    if ('items' in e) {
      fillCounts(this.items, e.items);
      this.stockKnown = true;
    }
    if (Array.isArray(e.pokemons)) {
      this.pokemons.clear();
      for (const pk of e.pokemons) this.patchPokemon(pk);
    }
    if (Array.isArray(e.pkMud)) for (const pk of e.pkMud) this.patchPokemon(pk);
  }

  toWild(w) {
    if (!w || typeof w !== 'object') return null;
    return { slot: num(w.slot), name: str(w.nome) ?? '?', level: num(w.level), hp: num(w.hp), maxHp: num(w.maxHp), shiny: w.shiny === true };
  }

  patchPokemon(pk) {
    const id = num(pk?.id);
    if (id === null) return;
    const cur = this.pokemons.get(id) ?? { name: '?', level: null, hp: null, maxHp: null, shiny: false };
    if ('nome' in pk) cur.name = str(pk.nome) ?? cur.name;
    if ('level' in pk) cur.level = num(pk.level);
    if ('hp' in pk) cur.hp = num(pk.hp);
    if ('maxHp' in pk) cur.maxHp = num(pk.maxHp);
    if ('shiny' in pk) cur.shiny = pk.shiny === true;
    this.pokemons.set(id, cur);
    const mon = this.noNota.get(id);
    if (mon && num(pk.nota) !== null) {
      this.noNota.delete(id);
      mon.nota = pk.nota; // shiny já avisado: o aviso usa este mesmo objeto e passa a mostrar a nota
      if (!mon.shiny) this.emitCapture(mon);
    }
  }

  emitCapture(mon) {
    const kind = captures.kindOf(mon);
    if (kind) this.emit({ kind, name: mon.name, mon });
  }

  sameWild(slot) {
    return this.wild && (this.wild.slot === null || this.wild.slot === num(slot));
  }

  battle(events) {
    if (!Array.isArray(events)) return;
    const s = this.session;
    for (const ev of events) {
      if (!ev || typeof ev !== 'object') continue;
      switch (ev.k) {
        case 'morte':
          if (ev.quem !== 'selvagem') {
            s.faints += 1;
            const pk = this.activeId !== null ? this.pokemons.get(this.activeId) : null;
            this.emit({ kind: 'faint', name: str(ev.nome) ?? pk?.name ?? null });
            break;
          }
          s.kills += 1;
          s.xpTrainer += num(ev.xpTreinador ?? ev.xp) ?? 0;
          s.xpPokemon += num(ev.xpPokemon ?? ev.xp) ?? 0;
          s.gold += num(ev.ouro) ?? 0;
          this.countDrops(ev.drops);
          if (this.sameWild(ev.slot)) this.wild = null;
          break;
        case 'bossMorto':
          s.bosses += 1;
          s.xpTrainer += num(ev.xpTreinador ?? ev.xp) ?? 0;
          s.xpPokemon += num(ev.xpPokemon ?? ev.xp) ?? 0;
          s.gold += num(ev.valor) ?? 0;
          this.countDrops(ev.drops);
          break;
        case 'bola':
          addTo(s.balls, ev.ballId);
          if (ev.shiny) {
            if (this.wild) this.wild.shiny = true;
            this.shinySeen();
          }
          break;
        case 'capturado': {
          s.captures += 1;
          const name = str(ev.pokemon?.nome) ?? this.wild?.name;
          if (name && name !== '?') {
            s.caught ??= {};
            const c = s.caught[name] ?? (Object.keys(s.caught).length < 300 ? { n: 0, shiny: 0 } : null);
            if (c) {
              c.n += 1;
              if (ev.pokemon?.shiny) c.shiny += 1;
              s.caught[name] = c;
            }
          }
          if (ev.pokemon && ev.pokemon.shiny) s.shinyCaught += 1;
          const mon = captures.fromPokeidle(ev, name !== '?' ? name : null);
          const id = num(ev.pokemon?.id);
          if (mon.nota === null && id !== null) {
            if (this.noNota.size >= 200) this.noNota.delete(this.noNota.keys().next().value);
            this.noNota.set(id, mon);
          }
          this.emitCapture(mon);
          break;
        }
        case 'cura':
          addTo(s.potions, ev.itemId);
          break;
        case 'revive':
          addTo(s.revives, ev.itemId);
          break;
        case 'bossEntrou': {
          const entry = ev.entrada && typeof ev.entrada === 'object' ? ev.entrada : { itemId: DEFAULT_BOSS_TOKEN, qtd: 1 };
          addTo(s.tokens, entry.itemId, entry.qtd);
          break;
        }
        case 'hunt':
          this.place.huntSlug = str(ev.slug) ?? this.place.huntSlug;
          this.place.huntName = str(ev.nome);
          break;
        case 'spawn':
          this.wild = this.toWild(ev);
          break;
        case 'ataque':
          if (ev.por === 'jogador' && this.sameWild(ev.slot)) this.wild.hp = num(ev.hpAlvo);
          break;
        case 'compra':
          // Resposta do servidor a uma compra no Market: { nome, qtd, gasto }
          this.buyAcks += 1;
          this.lastBuy = { name: str(ev.nome), qty: num(ev.qtd) ?? 0, spent: num(ev.gasto) ?? 0 };
          break;
        case 'marketVendido': {
          const gems = ev.moeda === 'orb';
          const value = num(ev.valor) ?? 0;
          s.sales += 1;
          if (gems) s.salesGems += value;
          else s.salesGold += value;
          this.emit({ kind: 'sale', text: str(ev.descricao, 80) ?? 'Item', value, gems });
          break;
        }
        default:
          break;
      }
    }
  }

  // Várias bolas no mesmo shiny contam uma vez só.
  shinySeen() {
    const w = this.wild;
    const key = w ? `${w.slot}|${w.name}|${w.maxHp}` : 'desconhecido';
    const now = Date.now();
    if (key === this.lastShinyKey && now - this.lastShinyAt < SHINY_DEDUP_MS) return;
    this.lastShinyKey = key;
    this.lastShinyAt = now;
    this.session.shinySeen += 1;
    this.emit({ kind: 'shiny-seen', name: w?.name ?? null });
  }

  // Drops chegam com itemId, com nome, ou com os dois.
  countDrops(list) {
    if (!Array.isArray(list)) return;
    const drops = this.session.drops;
    for (const d of list.slice(0, 50)) {
      if (!d || typeof d !== 'object') continue;
      const id = num(d.itemId ?? d.id);
      const name = str(d.nome ?? d.name);
      const qty = Math.floor(Number(d.qtd ?? d.quantidade) || 1);
      if (qty <= 0 || qty > 1e6 || (id === null && !name)) continue;
      const rare = this.rareOf(id, name);
      const key = rare ? `r:${rare.key}` : id !== null ? `i:${id}` : `n:${name}`;
      if (!drops[key] && Object.keys(drops).length >= 500) continue;
      const cur = drops[key] ?? { id, name: rare?.label ?? name, qty: 0 };
      if (!cur.name && name) cur.name = name;
      cur.qty += qty;
      drops[key] = cur;
      if (rare) this.emit({ kind: 'rare', name: rare.label, qty });
    }
  }

  placeType() {
    const pl = this.place;
    if (pl.boss) return 'boss';
    if (pl.mystic || pl.safari || pl.inCenter || !pl.huntSlug) return null;
    const h = this.hunts.get(pl.huntSlug);
    if (!h) return null;
    if (h.area === 'outland') return 'outland';
    return (h.level ?? 0) >= 5000 ? 'unova' : 'hunt';
  }

  friends(m) {
    const dm = m.dm;
    if (!dm || typeof dm !== 'object' || dm.tipo === 3) return;
    const from = str(dm.de, 40);
    const text = str(dm.texto, 200);
    if (!from || !text) return;
    if (from.toLowerCase() === (this.profile.nick ?? '').toLowerCase()) return;
    this.emit({ kind: 'pm', from, text });
  }

  checkStock() {
    if (!this.stockKnown) return;
    const groups = [
      ['bolas', this.auto.ballsUntilCatch || this.auto.ballsNonStop, this.auto.ballIds, this.balls],
      ['poções', this.auto.potions, this.auto.potionIds, this.items],
      ['revives', this.auto.revives, this.auto.reviveIds, this.items],
    ];
    const rank = { ok: 0, low: 1, out: 2 };
    for (const [label, enabled, ids, stock] of groups) {
      let level = 'ok';
      let total = 0;
      if (enabled && ids.length) {
        total = ids.reduce((sum, id) => sum + (stock.get(id) ?? 0), 0);
        level = total === 0 ? 'out' : total < LOW_STOCK ? 'low' : 'ok';
      }
      const before = this.stock[label];
      this.stock[label] = level;
      if (rank[level] > rank[before]) {
        this.emit({ kind: 'low', text: level === 'out' ? `Acabaram as ${label} da automação.` : `Poucas ${label}: ${total}.` });
      }
    }
  }

  placeText(now) {
    const pl = this.place;
    if (pl.boss) return 'Arena do boss';
    if (pl.mystic) return 'Zona Mística';
    if (pl.safari) return 'Safari';
    if (pl.inCenter) {
      const left = pl.centerFreeAt ? pl.centerFreeAt - (now + this.serverOffset) : 0;
      return left > 0 ? `Centro Pokémon · volta em ${Math.ceil(left / 60000)} min` : 'Centro Pokémon';
    }
    if (!pl.huntSlug) return null;
    const h = this.hunts.get(pl.huntSlug);
    const name = h?.name ?? pl.huntName ?? pl.huntSlug;
    const extra = [h?.area, h?.level != null ? `nível ${h.level}` : null].filter(Boolean).join(' · ');
    return extra ? `${name} · ${extra}` : name;
  }

  view(catalog) {
    const now = Date.now();
    const s = this.session;
    const info = (id) => this.itemNames.get(id) ?? catalog.get(id) ?? null;
    const nameOf = (id) => info(id)?.name ?? `Item ${id}`;
    const hours = Math.max(now - s.start, 60_000) / 3_600_000;
    const perHour = (v) => Math.round(v / hours);
    const ballPrice = (id) => this.ballCatalog.get(Number(id))?.price ?? 0;
    const npcPrice = (id) => info(Number(id))?.npcPrice ?? 0;
    const cost = (map, price) => Object.entries(map).reduce((sum, [id, q]) => sum + q * price(id), 0);
    const spent = cost(s.balls, ballPrice) + cost(s.potions, npcPrice) + cost(s.revives, npcPrice);
    const list = (map, nm) =>
      Object.entries(map)
        .map(([id, qty]) => ({ id: Number(id), name: nm(Number(id)), qty }))
        .sort((a, b) => b.qty - a.qty);

    const autoIds = new Set([...this.auto.ballIds, ...this.auto.potionIds, ...this.auto.reviveIds]);
    const bag = [];
    for (const [id, qty] of this.balls) {
      if (qty > 0) bag.push({ id, name: this.ballCatalog.get(id)?.name ?? `Bola ${id}`, qty, auto: autoIds.has(id) });
    }
    for (const [id, qty] of this.items) {
      if (qty <= 0) continue;
      const cat = info(id)?.category;
      if (autoIds.has(id) || cat === 'heal' || cat === 'revive') bag.push({ id, name: nameOf(id), qty, auto: autoIds.has(id) });
    }

    const alerts = Object.entries(this.stock)
      .filter(([, level]) => level !== 'ok')
      .map(([label, level]) => ({ level, text: level === 'out' ? `Acabaram as ${label}` : `Poucas ${label}` }));

    const active = this.activeId !== null ? this.pokemons.get(this.activeId) ?? null : null;
    return {
      ready: this.ready,
      lastMessageAt: this.lastMessageAt,
      profile: { ...this.profile },
      place: this.placeText(now),
      active: active ? { ...active } : null,
      wild: this.wild && !this.place.inCenter ? { ...this.wild } : null,
      // equipe do jogo (até 6), na ordem em que o jogo manda; "active" marca quem está lutando
      team: [...this.pokemons].slice(0, 6).map(([pid, p]) => ({ ...p, active: pid === this.activeId })),
      caught: Object.entries(s.caught ?? {})
        .map(([name, c]) => ({ name, n: c.n, shiny: c.shiny > 0 }))
        .sort((a, b) => b.n - a.n),
      auto: {
        balls: this.auto.ballsUntilCatch || this.auto.ballsNonStop,
        potions: this.auto.potions,
        revives: this.auto.revives,
      },
      session: {
        start: s.start,
        xpTrainer: s.xpTrainer,
        xpPokemon: s.xpPokemon,
        gold: s.gold,
        kills: s.kills,
        bosses: s.bosses,
        captures: s.captures,
        shinySeen: s.shinySeen,
        shinyCaught: s.shinyCaught,
        faints: s.faints,
        sales: s.sales,
        salesGold: s.salesGold,
        salesGems: s.salesGems,
        spent,
        profit: s.gold - spent,
        perHour: { xpTrainer: perHour(s.xpTrainer), xpPokemon: perHour(s.xpPokemon), gold: perHour(s.gold), kills: perHour(s.kills) },
      },
      placeType: this.placeType(),
      passeDone: this.passeDone(now),
      rare: RARE.map((r) => ({ key: r.key, label: r.label, where: r.where, qty: s.drops[`r:${r.key}`]?.qty ?? 0 })),
      drops: Object.entries(s.drops)
        .filter(([k]) => !k.startsWith('r:'))
        .map(([, d]) => ({ id: d.id, name: d.name ?? (d.id !== null ? nameOf(d.id) : '?'), qty: d.qty }))
        .map((d) => (d.id !== null && /^Item \d+$/.test(d.name ?? '') ? { ...d, name: nameOf(d.id) } : d))
        .sort((a, b) => b.qty - a.qty),
      tokens: list(s.tokens, nameOf),
      bag,
      alerts,
    };
  }
}

module.exports = { AccountStats };
