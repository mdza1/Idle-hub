'use strict';
/* global esc, fmt, short, dur, time, dayLabel, until, mb, STATUS */
// Interface principal do IdleHub 2.0 (ver design/03-handoff.md).
const api = window.idlehub;
const $ = (sel) => document.querySelector(sel);
let state = null;
const last = { sidebar: '', top: '', stage: '' };
let historyFilter = 'all';
let activityFilter = 'all';
const openCaptures = new Set(); // capturas abertas na lista (mostrando todos os stats)
const snapshots = new Map(); // id -> { at, url }

// Skin atual: palavras do tema (W.unit, W.team…) e o emblema. 'emblem' vira o ícone da skin (pokébola na Pokédex).
const BASE_WORDS = { team: 'Sua equipe', player: 'Treinador', unit: 'Pokémon', enemy: 'Selvagem', captures: 'Capturas', shiny: 'Shiny', shinies: 'Shinies' };
const skinNow = () => state?.skins?.find((k) => k.id === (state.settings.skin || 'neon')) ?? null;
let W = BASE_WORDS;
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const ic = (name, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name === 'emblem' ? skinNow()?.emblem ?? 'emb-neon' : name}"/></svg>`;
const iconBtn = (icon, label, attrs = '', cls = '') =>
  `<button class="btn icon ${cls}" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${ic(icon)}</button>`;
const dot = (status) => `<span class="dot ${esc(status)}" role="img" aria-label="${esc(STATUS[status] ?? status)}" title="${esc(STATUS[status] ?? status)}"></span>`;
const cleanTitle = (t) => String(t ?? '').replace(/^[^\p{L}\p{N}]+/u, '');

// Cada conta tem uma cor (pela posição na lista), como os slots da equipe.
const COLORS = ['#ef4b4b', '#4f8cff', '#3ecf8e', '#f7b731', '#a46bff', '#ff7ab6', '#2ec4d6', '#ff9248'];
const colorOf = (a) => COLORS[Math.max(0, state.accounts.indexOf(a)) % COLORS.length];
const isPoke = (a) => !!a.game?.pokeidle;
const isUlt = (a) => !!a.game?.ultimate;
const hasFarm = (a) => !!a.game?.farm; // jogos com painel de farm (pokeidle.io e Ultimate)
const initialOf = (a) => {
  const m = String(a.name).match(/\d+$/);
  return m ? m[0] : String(a.name).trim().charAt(0).toUpperCase() || '?';
};
// ---------- imagens dos Pokémon e itens (sprite://, ver src/sprites.js) ----------
// "img" vem pronto do processo principal; sem imagem (ou se falhar), não mostra nada.
const spr = (x, cls = '') => (x?.img ? `<img class="spr ${cls}" src="${esc(x.img)}" alt="" draggable="false" />` : '');
const withIcon = (x, text) => (x?.img ? `<span class="with-ic">${spr(x, 'ic')}${text}</span>` : text);
// A CSP não deixa usar onerror no HTML: imagem que não carregou some por aqui.
document.addEventListener('error', (e) => e.target?.classList?.contains('spr') && e.target.classList.add('gone'), true);

// Anel da conta: progresso do nível na cor da conta, o Pokémon ativo no meio,
// o que está caçando no selo de baixo (rosa se for shiny) e o status no pontinho.
function ring(a, size = '') {
  const s = a.stats;
  const p = s.profile ?? {};
  const pct = p.xpProximo ? Math.min(100, Math.round(((p.xpNivel ?? 0) / p.xpProximo) * 100)) : 0;
  const inner = s.active?.img ? spr(s.active) : `<b>${esc(initialOf(a))}</b>`;
  const hunt = s.wild?.img && a.status !== 'paused'
    ? `<span class="hunt ${s.wild.shiny ? 'shiny' : ''}" title="Caçando: ${esc(monLabel(s.wild) ?? '')}${s.wild.shiny ? ' (shiny!)' : ''}">${spr(s.wild)}</span>`
    : '';
  return `<span class="ring ${size}" style="--c:${colorOf(a)};--p:${pct}"><span class="face">${inner}</span>${hunt}<i class="sdot ${esc(a.status)}"></i></span>`;
}

// Ativo x selvagem em tamanho grande, e a equipe embaixo (painel da conta).
function monStage(a) {
  const s = a.stats;
  if (!state.settings.sprites || (!s.active?.img && !s.wild?.img)) return '';
  const side = (m, label, cls = '') =>
    `<div class="mon ${cls} ${m?.shiny ? 'shiny' : ''}">${m?.img ? spr(m, 'big') : `<div class="big none">?</div>`}
      <div class="k">${esc(label)}</div><b>${esc(monLabel(m) ?? '—')}${m?.shiny ? ' ✦' : ''}</b></div>`;
  const team = (s.team ?? []).filter((m) => m.img);
  return `<div class="card monstage" style="--c:${colorOf(a)}">
    ${side(s.active, W.active ?? `${W.unit} ativo`)}<div class="vs">VS</div>${side(s.wild, W.enemy, 'wild')}
    ${team.length ? `<div class="team">${team.map((m) => `<span class="tm ${m.active ? 'on' : ''} ${m.shiny ? 'shiny' : ''}" title="${esc(monLabel(m) ?? '')}">${spr(m)}</span>`).join('')}</div>` : ''}</div>`;
}

// Mini-Pokédex da sessão: quem foi capturado (o mais capturado primeiro).
function miniDex(s) {
  const list = (s.caught ?? []).filter((c) => c.img);
  if (!list.length) return '';
  return `<div class="section"><div class="section-head">${ic('star')}<div class="grow"><h2>Capturas da sessão</h2><p>${fmt(list.length)} espécies</p></div></div>
    <div class="dex">${list.slice(0, 60).map((c) => `<span class="dx ${c.shiny ? 'shiny' : ''}" title="${esc(monName(c.name))} × ${fmt(c.n)}">${spr(c)}<i>${fmt(c.n)}</i></span>`).join('')}</div></div>`;
}

const STATUS_SHORT = { online: 'online', loading: 'abrindo…', connecting: 'conectando…', reconnecting: 'reconectando…', stopped: 'parada', idle: 'desligada', paused: 'em pausa' };

const RARE_LABEL = {
  bossToken: 'Boss Token', fragChave: 'Frag. Chave', fragShiny: 'Frag. Shiny Stone', fragBike: 'Frag. Bicicleta', osso: 'Osso',
  fragMega: 'Frag. Mega', fragMegaShiny: 'Frag. Mega Shiny', tmPeca: 'Frag. Z-Move', tmAoe: 'TM AoE',
  ticketMistico: 'Ticket Místico', ticketSafari: 'Ticket Safari', fragOvo: 'Frag. Ovo Shiny',
};
const GAME_MODE_LABEL = { '': 'Como no jogo', cena: 'Cena (tudo)', otimizado: 'Otimizado', economia: 'Economia', ultra: 'ULTRA (quase sem CPU)' };
const WHERE = { outland: 'Outland', boss: 'Boss', unova: 'Unova', hunt: 'Hunt' };
const EVENT_ICON = { auto: 'play', 'shiny-seen': 'sparkle', 'shiny-caught': 'sparkle', rare: 'gem', sale: 'coin', pm: 'mail', low: 'bag', faint: 'alert', down: 'alert' };
const EVENT_CLASS = { 'shiny-seen': 'shiny', 'shiny-caught': 'shiny', rare: 'rare', sale: 'sale', low: 'problem', faint: 'problem', down: 'problem' };

// ---------- sons (gerados, sem arquivos) ----------
let audio = null;
function beep(notes) {
  audio ??= new AudioContext();
  let t = audio.currentTime;
  for (const [freq, len] of notes) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + len);
    t += len * 0.8;
  }
}
const SOUNDS = {
  'shiny-seen': [[880, 0.15], [1175, 0.15], [1568, 0.3]],
  'shiny-caught': [[1047, 0.12], [1319, 0.12], [1568, 0.12], [2093, 0.35]],
  'good-caught': [[784, 0.12], [1047, 0.12], [1568, 0.25]],
  rare: [[784, 0.12], [1047, 0.12], [1319, 0.3]],
  sale: [[988, 0.1], [1319, 0.25]],
  pm: [[660, 0.12], [880, 0.2]],
  low: [[440, 0.2], [349, 0.3]],
  faint: [[330, 0.25]],
  down: [[392, 0.2], [294, 0.2], [220, 0.4]],
};
api.onSound((kind) => beep(SOUNDS[kind] ?? [[660, 0.2]]));

// ---------- toast ----------
let toastTimer = 0;
function toast(text) {
  const el = $('#toast');
  el.querySelector('span').textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

// ---------- pedaços reutilizados ----------
const tile = (k, v, h = '', cls = '') =>
  `<div class="tile ${cls}"><div class="k">${esc(k)}</div><div class="v">${v}</div>${h ? `<div class="h">${h}</div>` : ''}</div>`;
const kpi = (icon, k, v, h = '', cls = '') =>
  `<div class="kpi ${cls}"><div class="k">${ic(icon, 'i-sm')}${esc(k)}</div><div class="v">${v}</div>${h ? `<div class="h">${h}</div>` : ''}</div>`;
const empty = (icon, text, extra = '', cls = '') => `<div class="empty ${cls}">${ic(icon, cls.includes('big') ? 'i-lg' : '')}<div>${text}</div>${extra}</div>`;

function table(rows, cols, emptyText) {
  if (!rows.length) return empty('info', esc(emptyText), '', 'inline');
  return `<table class="data"><thead><tr>${cols.map((c) => `<th class="${c.cls ?? ''}">${esc(c.h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr class="${r._cls ?? ''}">${cols.map((c) => `<td class="${c.cls ?? ''}">${c.f(r)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
}

const rareTotal = (s) => s.rare.reduce((n, r) => n + r.qty, 0);
const rareChips = (pairs) => pairs.map(([label, qty]) => `<span class="chip sm rare">${esc(label)} ${fmt(qty)}</span>`).join('');

function rareTiles(s) {
  const list = s.rare.filter((r) => r.qty > 0 || r.where === s.placeType);
  if (!list.length) return empty('gem', 'Nenhum drop raro nesta sessão. Em Outland caem boss token, fragmentos e osso.', '', 'inline');
  // tile() escapa o título; aqui o título leva o ícone do item, então o bloco é montado direto.
  return `<div class="tiles rare-grid">${list.map((r) => `<div class="tile ${r.qty > 0 ? 'rare' : 'zero'}"><div class="k">${withIcon(r, esc(r.label))}</div><div class="v">${fmt(r.qty)}</div></div>`).join('')}</div>`;
}

function frozenBox(a) {
  const snap = snapshots.get(a.id);
  return `<div class="frozen">${snap?.url ? `<img src="${esc(snap.url)}" alt="" />` : ''}
    <div class="msg">${ic('snow', 'i-lg')}<b>Tela congelada</b><span>A conta continua farmando, só não desenha a tela.</span>
    <button class="btn primary" data-freeze="${esc(a.id)}" data-v="0">${ic('sun', 'i-sm')}Descongelar</button></div></div>`;
}

function alertsOf(a) {
  const out = a.stats.alerts.map((al) => `<div class="alert-line ${al.level === 'out' ? 'bad' : ''}">${ic('bag', 'i-sm')}${esc(al.text)}</div>`);
  if (a.message) out.push(`<div class="alert-line ${a.status === 'stopped' ? 'bad' : ''}">${ic('alert', 'i-sm')}${esc(a.message)}</div>`);
  return out.join('');
}

function miniKpis(a) {
  const se = a.stats.session;
  const raros = rareTotal(a.stats);
  return `<div class="mini-kpis">
    <div><div class="k">Gold/h</div><div class="v">${short(se.perHour.gold)}</div></div>
    <div><div class="k">XP/h</div><div class="v">${short(se.perHour.xpTrainer)}</div></div>
    <div><div class="k">Raros</div><div class="v ${raros ? 'rare' : ''}">${fmt(raros)}</div></div></div>`;
}

// "DRAGAPULT" + 993 → "Dragapult nv 993" (o Pokémon que está lutando)
const monName = (n) => (n && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase()) : n);
const monLabel = (m) => (m?.name ? `${monName(m.name)}${m.level != null ? ` nv ${fmt(m.level)}` : ''}` : null);
const placeOf = (a) => (hasFarm(a) ? a.stats.place ?? STATUS[a.status] : a.game.label);
const totals = () =>
  state.accounts.filter(hasFarm).reduce(
    (t, a) => {
      const se = a.stats.session;
      t.goldH += se.perHour.gold;
      t.xpH += se.perHour.xpTrainer;
      t.gold += se.gold;
      t.kills += se.kills;
      t.rare += rareTotal(a.stats);
      t.since = Math.min(t.since, se.start);
      return t;
    },
    { goldH: 0, xpH: 0, gold: 0, kills: 0, rare: 0, since: Date.now(), online: state.accounts.filter((a) => a.status === 'online').length },
  );

// ---------- barra lateral ----------
function renderSidebar() {
  const sel = state.selected;
  const maxGold = Math.max(1, ...state.accounts.filter(hasFarm).map((a) => a.stats.session.perHour.gold));
  const html = state.accounts
    .map((a) => {
      const p = a.stats.profile;
      const poke = isPoke(a);
      const farm = hasFarm(a);
      const active = sel.id === a.id && (sel.page === 'game' || sel.page === 'panel');
      const meta = isUlt(a)
        ? [monLabel(a.stats.active), placeOf(a)].filter(Boolean).join(' · ')
        : farm ? [p.level != null ? `nv ${fmt(p.level)}` : null, placeOf(a)].filter(Boolean).join(' · ') : a.game.host;
      const gold = a.stats.session.perHour.gold;
      const tags = `${a.hidden ? `<span class="tag hid" title="Escondida da grade (continua rodando)">${ic('eye-off', 'i-sm')}</span>` : ''}${a.frozen ? `<span class="tag frz" title="Tela congelada">${ic('snow', 'i-sm')}</span>` : ''}${
        poke ? `<span class="tag ${a.mode === 'light' ? 'leve' : 'nav'}">${a.mode === 'light' ? 'Leve' : 'Jogo'}</span>` : a.hidden ? '' : `<span class="tag site">${esc(a.game.label)}</span>`}`;
      const tip = [a.name, STATUS[a.status], monLabel(a.stats.active), a.stats.wild ? `caçando ${monLabel(a.stats.wild)}` : null, a.hidden ? 'escondida da grade' : null].filter(Boolean).join(' — ');
      return `<button class="slot ${active ? 'active' : ''} ${a.hidden ? 'hid' : ''}" role="listitem" style="--c:${colorOf(a)}" data-sel="${esc(a.id)}" data-page="${farm ? 'panel' : 'game'}" title="${esc(tip)}">
        ${farm ? ring(a) : `<span class="ring" style="--c:${colorOf(a)};--p:0"><span class="face"><b>${esc(initialOf(a))}</b></span><i class="sdot ${esc(a.status)}"></i></span>`}
        <div class="top"><b>${esc(a.name)}</b>${tags}</div>
        <small>${esc(meta)}</small>
        ${farm ? `<div class="hpbar" title="gold por hora comparado às outras contas"><i style="width:${Math.round((gold / maxGold) * 100)}%"></i></div>` : ''}
        <div class="g"><span>${farm ? (a.status === 'online' && gold ? `${short(gold)} gold/h` : '') : esc(a.mode === 'browser' ? 'só a tela' : '')}</span><span class="st ${esc(a.status)}">● ${esc(STATUS_SHORT[a.status] ?? a.status)}</span></div></button>`;
    })
    .join('');
  if (html !== last.sidebar) {
    $('#accounts').innerHTML = html;
    last.sidebar = html;
  }
  $('#team-count').textContent = `${state.accounts.length}/${state.max}`;
  for (const b of document.querySelectorAll('#nav [data-nav]')) b.classList.toggle('active', sel.page === b.dataset.nav);
  $('#add').hidden = state.accounts.length >= state.max;
  $('#reportBtn').setAttribute('aria-pressed', String(!!state.reportOpen));
  const browsers = state.accounts.filter((a) => a.mode === 'browser');
  const allFrozen = browsers.length > 0 && browsers.every((a) => a.frozen);
  const fb = $('#freezeAllBtn');
  fb.hidden = !browsers.length;
  fb.dataset.freezeall = allFrozen ? '0' : '1';
  fb.innerHTML = `${ic(allFrozen ? 'sun' : 'snow', 'i-sm')}<span class="lbl">${allFrozen ? 'Descongelar' : 'Congelar'}</span>`;
  fb.title = allFrozen ? 'Descongelar a tela de todas as contas' : 'Congela a tela de todas as contas (o farm continua)';
  const mini = !!state.settings.sidebarMini;
  $('#app').classList.toggle('mini', mini);
  const mb2 = $('#miniBtn');
  mb2.innerHTML = ic(mini ? 'chevron-right' : 'chevron-left', 'i-sm');
  mb2.title = mini ? 'Abrir a barra lateral (Ctrl+B)' : 'Recolher a barra lateral (Ctrl+B)';
  mb2.setAttribute('aria-expanded', String(!mini));
  const pokeIds = new Set(state.accounts.filter(isPoke).map((a) => a.id));
  const pending = state.goals.tasks
    .filter((t) => t.list === 'day')
    .reduce((n, t) => n + Object.entries(t.done).filter(([id, d]) => pokeIds.has(id) && !d).length, 0);
  $('#goals-badge').textContent = pending ? String(pending) : '';
  const m = state.metrics;
  const upd = state.update ? `<a class="upd" href="${esc(state.update.url)}" target="_blank" title="Abre a página do projeto no navegador">${ic('up', 'i-sm')}Versão ${esc(state.update.version)} disponível</a>` : '';
  $('#usage').innerHTML = `${m.mem ? `${ic('cpu', 'i-sm')}<span title="${m.pc ? `Memória do computador: ${mb(m.pc.usedMb)} de ${mb(m.pc.totalMb)}` : ''}">CPU ${fmt(m.cpu)}% · RAM ${mb(m.mem)}${m.pc ? ` · PC ${m.pc.pct}%` : ''}</span>` : ''}${upd}`;
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.dataset.skin = state.settings.skin || 'neon';
  $('#themeBtn').innerHTML = ic(state.theme === 'dark' ? 'sun' : 'moon');
  $('#themeBtn').title = state.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro';
}

// ---------- barra de topo ----------
function topbar(sel, acc) {
  const T = (title, subtitle = '', actions = '') =>
    `<h1>${esc(title)}</h1><div class="subtitle">${subtitle}</div><div class="actions">${actions}</div>`;
  switch (sel.page) {
    case 'grid': {
      if (!state.accounts.length) return T('Todas as contas');
      const t = totals();
      const L = state.settings.layout;
      return T(
        'Todas as contas',
        `${t.online} de ${state.accounts.length} online${state.accounts.some(hasFarm) ? ` · ${short(t.goldH)} gold/h · ${fmt(t.rare)} raros` : ''}`,
        `${state.accounts.filter((a) => a.hidden).map((a) => `<button class="btn sm back" style="--c:${colorOf(a)}" data-hide="${esc(a.id)}" data-v="0" title="${esc(`${a.name} está escondida e continua rodando (${STATUS[a.status]}). Clique para mostrar.`)}">${dot(a.status)}<span class="name">${esc(a.name)}</span>${ic('eye', 'i-sm')}</button>`).join('')}
        <div class="seg" role="group" aria-label="Layout">
          <button data-layout="grid" aria-pressed="${L === 'grid'}">${ic('grid', 'i-sm')}Grade</button>
          <button data-layout="cols" aria-pressed="${L === 'cols'}">${ic('cols', 'i-sm')}Colunas</button>
          <button data-layout="focus" aria-pressed="${L === 'focus'}">${ic('focus', 'i-sm')}Foco</button></div>`,
      );
    }
    case 'overview': {
      const t = totals();
      return T('Visão geral', state.accounts.length ? `Sessão de ${dur(Date.now() - t.since)}` : '');
    }
    case 'history':
      return T(
        'Histórico e horas',
        'Últimos 30 dias · guarda 120',
        `<select data-historyfilter aria-label="Conta">${[['all', 'Todas as contas'], ...state.accounts.map((a) => [a.id, a.name])]
          .map(([v, l]) => `<option value="${esc(v)}" ${historyFilter === v ? 'selected' : ''}>${esc(l)}</option>`)
          .join('')}</select>`,
      );
    case 'goals':
      return T('Objetivos', 'Voltam a ficar pendentes sozinhos na virada · horário de Brasília');
    case 'activity':
      return T('Atividade', 'Avisos desde que o IdleHub abriu; as capturas ficam guardadas');
    case 'settings':
      return T('Configurações');
    default:
      break;
  }
  if (!acc) return T('IdleHub');
  const p = acc.stats.profile;
  const browser = acc.mode === 'browser';
  const paused = acc.status === 'paused';
  const pauseBtn = paused
    ? `<button class="btn primary sm" data-act="pause">${ic('play', 'i-sm')}Conectar</button>`
    : iconBtn('pause', 'Pausar (desconectar esta conta)', 'data-act="pause"', 'ghost sm');
  const sub = [hasFarm(acc) ? p.nick ?? acc.game.host : acc.game.host, placeOf(acc), acc.metrics ? `RAM ${mb(acc.metrics.mem)}` : null].filter(Boolean).map(esc).join(' · ');
  const modeSeg = !isPoke(acc) ? '' : `<div class="seg" role="group" aria-label="Modo da conta">
    <button data-mode="browser" aria-pressed="${browser}">${ic('monitor', 'i-sm')}Navegador</button>
    <button data-mode="light" aria-pressed="${!browser}">${ic('leaf', 'i-sm')}Leve</button></div>`;
  if (sel.page === 'game' && browser) {
    return T(
      acc.name,
      sub,
      `${isUlt(acc) || isPoke(acc) ? recordBtn(acc) : ''}<button class="btn ghost sm" data-sel="${esc(acc.id)}" data-page="panel">${ic(hasFarm(acc) ? 'chart' : 'settings', 'i-sm')}${hasFarm(acc) ? 'Painel' : 'Ajustes'}</button>
      ${pauseBtn}
      ${iconBtn('refresh', 'Recarregar o jogo', 'data-act="retry"', 'ghost sm')}
      ${iconBtn(acc.muted ? 'mute' : 'volume', acc.muted ? 'Ligar o som' : 'Deixar mudo', 'data-act="mute"', 'ghost sm')}
      ${iconBtn(acc.frozen ? 'sun' : 'snow', acc.frozen ? 'Descongelar' : 'Congelar tela', `data-freeze="${esc(acc.id)}" data-v="${acc.frozen ? 0 : 1}"`, 'ghost sm')}
      <div class="seg" role="group" aria-label="Tamanho"><button data-act="zoom-" aria-label="Diminuir">−</button><button disabled>${Math.round(acc.zoom * 100)}%</button><button data-act="zoom+" aria-label="Aumentar">+</button></div>`,
    );
  }
  return T(
    acc.name,
    sub,
    `${browser && !paused ? `<button class="btn primary sm" data-sel="${esc(acc.id)}" data-page="game">${ic('play', 'i-sm')}Abrir jogo</button>` : ''}
    ${pauseBtn}
    ${paused ? '' : iconBtn('refresh', browser ? 'Recarregar o jogo' : 'Reconectar', 'data-act="retry"', 'ghost sm')}${modeSeg}`,
  );
}

// ---------- painel de uma conta ----------
function hero(a, sub, extra = '') {
  return `<div class="card hero" style="--c:${colorOf(a)}">${hasFarm(a) ? ring(a, 'xl') : `<div class="avatar">${esc(initialOf(a))}</div>`}
    <div><h2>${esc(a.name)}${a.stats.profile.nick && hasFarm(a) ? ` <span>· ${esc(a.stats.profile.nick)}</span>` : ''}</h2>
    <div class="sub">${sub}</div>${extra}</div></div>`;
}

// Ajustes que toda conta tem, de qualquer jogo.
function accountSettings(a) {
  const browser = a.mode === 'browser';
  const poke = isPoke(a);
  return `<div class="section"><div class="section-head">${ic('settings')}<div class="grow"><h2>Ajustes desta conta</h2></div></div>
    <div class="opt static"><div class="txt"><b>Site do jogo</b><span>${poke ? 'pokeidle.io tem painel de farm, modo leve e avisos.' : isUlt(a) ? 'Ultimate PokeIdle tem painel de farm (lido da caça automática) e avisos de shiny.' : 'Outros jogos: o IdleHub mostra a tela, congela, recarrega e avisa se a aba travar.'}</span></div>
      <code>${esc(a.game.url)}</code>
      <button class="btn" data-act="setgame">${ic('globe', 'i-sm')}Trocar jogo</button></div>
    ${browser && poke ? `<label class="opt static"><div class="txt"><b>Modo gráfico do jogo</b><span>ULTRA quase não usa CPU. Trocar recarrega a aba.</span></div>
      <select data-gamemode="${esc(a.id)}">${Object.entries(GAME_MODE_LABEL).map(([k, l]) => `<option value="${k}" ${(a.gameMode ?? '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
    ${browser ? `<div class="opt static"><div class="txt"><b>Tela</b><span>Congelar economiza placa de vídeo; o jogo continua rodando.</span></div>
      <button class="btn" data-freeze="${esc(a.id)}" data-v="${a.frozen ? 0 : 1}">${ic(a.frozen ? 'sun' : 'snow', 'i-sm')}${a.frozen ? 'Descongelar' : 'Congelar'}</button>
      ${iconBtn(a.muted ? 'mute' : 'volume', a.muted ? 'Ligar o som' : 'Deixar mudo', 'data-act="mute"')}</div>` : ''}
    <div class="opt static"><div class="txt"><b>Na grade</b><span>Esconder tira a conta da grade e deixa o espaço para as outras. Ela continua rodando e quase não gasta placa de vídeo.</span></div>
      <button class="btn" data-hide="${esc(a.id)}" data-v="${a.hidden ? 0 : 1}">${ic(a.hidden ? 'eye' : 'eye-off', 'i-sm')}${a.hidden ? 'Mostrar' : 'Esconder'}</button></div>
    <div class="opt static"><div class="txt"><b>Posição</b><span>Ordem na lista e na grade; Destaque deixa esta conta grande no layout Foco.</span></div>
      ${iconBtn('up', 'Mover para cima', 'data-act="up"')}${iconBtn('down', 'Mover para baixo', 'data-act="down"')}
      <button class="btn" data-focus="${esc(a.id)}" ${state.settings.focusId === a.id ? 'aria-pressed="true"' : ''}>${ic('star', 'i-sm')}Destaque</button></div>
    <div class="opt static"><div class="txt"><b>Conta</b><span>${a.game.login ? 'Login com Google, ou verificação “sou humano” falhando? Entre pelo Brave e traga o login para cá.' : 'Cada conta tem um perfil separado: o login fica salvo só nela.'}</span></div>
      ${a.game.login ? `<button class="btn" data-act="google">${ic('key', 'i-sm')}Entrar pelo navegador</button>` : ''}
      <button class="btn" data-act="rename">${ic('edit', 'i-sm')}Renomear</button>
      <button class="btn danger" data-act="remove">${ic('trash', 'i-sm')}Remover</button></div>
  </div>`;
}

function renderWebPanel(a) {
  const msg = a.message ? `<div class="banner bad">${ic('alert')}<div class="grow">${esc(a.message)}</div></div>` : '';
  return `<div class="page">
  ${hero(a, `${esc(a.game.label)} · ${esc(a.game.host)}${a.loginName ? ` · entra como <b>${esc(a.loginName)}</b>` : ''} · ${esc(STATUS[a.status])}`)}
  ${msg}
  ${a.game.login ? `<div class="banner warn">${ic('key')}<div class="grow">A verificação “sou humano” falha aqui dentro? Faça o login no Brave e traga para cá.</div>
    <button class="btn sm" data-act="google">Entrar pelo navegador</button></div>` : ''}
  <div class="banner info">${ic('info')}<div class="grow">O painel de farm (gold/h, drops, avisos de shiny) só existe para o <b>pokeidle.io</b>, porque o IdleHub lê as mensagens daquele jogo.
    Para este jogo o IdleHub mostra a tela, congela, recarrega sozinho, deixa mudo e avisa se a aba travar.</div></div>
  ${accountSettings(a)}
  <div class="section"><div class="section-head">${ic('bell')}<div class="grow"><h2>Últimos avisos</h2></div></div>
    ${a.events.length ? eventList(a.events, false) : empty('bell', 'Nada por enquanto.', '', 'inline')}</div>
  </div>`;
}

// Opção de reposição automática (pokeidle.io), com o progresso da compra em andamento.
function restockOpt(a, key, title, text) {
  const job = a.restock?.job?.key === key ? a.restock.job : null;
  const now = job ? ` <b>Comprando agora: ${fmt(job.bought)} de ${fmt(job.total)}.</b>` : '';
  return `<label class="opt"><div class="txt"><b>${title}</b><span>${text} Só compra se tiver gold.${now}</span></div>
      <input type="checkbox" class="toggle" data-restock="${key}" data-acc="${esc(a.id)}" ${a.restock?.[key] ? 'checked' : ''} /></label>`;
}

// Botão do gravador de ações (Ultimate): vermelho enquanto grava.
const recordBtn = (a) =>
  a.recording
    ? `<button class="btn danger sm" data-act="record" title="Parar a gravação">● Gravando · ${fmt(a.recording.clicks)} cliques · Parar</button>`
    : `<button class="btn ghost sm" data-act="record" title="Gravar o que você faz no jogo, para o IdleHub aprender">● Gravar</button>`;

// Painel do Ultimate PokeIdle: números da caça automática do próprio jogo.
function renderUltimatePanel(a) {
  const s = a.stats;
  const se = s.session;
  const p = s.profile;
  const banners = [];
  const banner = (kind, icon, html) => banners.push(`<div class="banner ${kind}">${ic(icon)}<div class="grow">${html}</div></div>`);
  if (a.message) banner(a.status === 'stopped' ? 'bad' : 'warn', 'alert', esc(a.message));
  if (a.frozen) banner('info', 'snow', 'Tela congelada: a conta continua farmando, só não desenha a tela.');
  if (!se.batches && a.status !== 'stopped')
    banner('info', 'info', 'Esperando a caça automática. Entre no jogo, ligue a caça automática e os números aparecem a cada lote de batalhas (cerca de 1 a 3 minutos).');
  if (a.game.login && !p.nick)
    banner('warn', 'key', 'A verificação “sou humano” falha aqui dentro? <button class="btn sm" data-act="google">Entrar pelo navegador</button>');
  const hp = (x) => (x && x.hp != null && x.maxHp ? `<div class="bar"><div style="width:${Math.max(0, Math.min(100, (x.hp / x.maxHp) * 100))}%"></div></div>` : '');
  const raros = rareTotal(s);
  const heroSub = `${ic('monitor', 'i-sm')} Ultimate PokeIdle · ${esc(placeOf(a))} · sessão de ${dur(Date.now() - se.start)}`;
  return `<div class="page">
  ${hero(a, heroSub, p.level != null ? `<div class="xpline">${esc(W.player)} nv ${fmt(p.level)}</div>` : '')}
  ${banners.join('')}
  <div class="kpis">
    ${kpi('coin', 'Gold por hora', short(se.perHour.gold), `${short(se.gold)} na sessão`)}
    ${kpi('chart', `XP ${low(W.unit)} por hora`, short(se.perHour.xpPokemon), `${short(se.xpPokemon)} na sessão`)}
    ${kpi('star', W.shinies, `${fmt(se.shinySeen)} / ${fmt(se.shinyCaught)}`, 'vistos / capturados', se.shinySeen ? 'rare' : '')}
  </div>
  ${monStage(a)}

  <div class="section"><div class="section-head">${ic('emblem')}<div class="grow"><h2>Conta</h2><p>${esc(placeOf(a))}</p></div></div>
    <div class="tiles">
      ${tile(W.player, esc(p.nick ?? '—'), p.level != null ? `nível ${fmt(p.level)}` : '')}
      ${tile('Gold', short(p.money), 'atual')}
      ${tile(W.active ?? `${W.unit} ativo`, s.active ? esc(monName(s.active.name)) : '—', s.active?.level != null ? `nv ${fmt(s.active.level)}` : '')}
      ${tile(W.enemy, s.wild ? `${esc(s.wild.name)}${s.wild.shiny ? ' ✦' : ''}` : '—', s.wild ? `nv ${fmt(s.wild.level)}` : '', s.wild?.shiny ? 'rare' : '')}
    </div></div>

  <div class="section"><div class="section-head">${ic('clock')}<div class="grow"><h2>Sessão de farm</h2><p>${dur(Date.now() - se.start)} · ${fmt(se.batches)} lotes</p></div>
    <button class="btn ghost sm" data-act="reset">${ic('refresh', 'i-sm')}Zerar</button></div>
    <div class="tiles">
      ${tile(`XP ${low(W.player)}`, short(se.xpTrainer), `${short(se.perHour.xpTrainer)}/h`)}
      ${tile('Vitórias', fmt(se.kills), `${fmt(se.perHour.kills)}/h`)}
      ${tile('Encontros', fmt(se.encounters))}
      ${tile(W.captures, fmt(se.captures), `${fmt(se.perHour.captures)}/h`)}
      ${tile('Bolas usadas', fmt(se.balls))}
      ${tile('Derrotas', fmt(se.faints))}
      ${tile('Ovos', fmt(se.eggs))}
      ${tile('Vendas', fmt(se.sales), se.sales ? `${short(se.salesGold)} gold` : '')}
    </div></div>

  <div class="section"><div class="section-head">${ic('play')}<div class="grow"><h2>Automação</h2>
    <p>Se a página recarregar, o IdleHub volta para o jogo sozinho. Ele só mexe nos primeiros minutos depois de entrar: se você desligar o Auto Hunt depois, fica desligado.</p></div></div>
    <label class="opt"><div class="txt"><b>Entrar no jogo sozinho</b><span>Clica em JOGAR AGORA quando a tela inicial aparecer.</span></div>
      <input type="checkbox" class="toggle" data-ultauto="enter" data-acc="${esc(a.id)}" ${a.ultAuto?.enter ? 'checked' : ''} /></label>
    <label class="opt"><div class="txt"><b>Ligar o Auto Hunt ao entrar</b><span>Se a caça automática estiver desligada quando o jogo abrir, liga.</span></div>
      <input type="checkbox" class="toggle" data-ultauto="hunt" data-acc="${esc(a.id)}" ${a.ultAuto?.hunt ? 'checked' : ''} /></label>
    <label class="opt"><div class="txt"><b>Abrir o Navegador de caça</b><span>Abre o painel na aba REGISTRO ao entrar. Com ele aberto, o recarregamento só acontece se os encontros pararem de verdade.</span></div>
      <input type="checkbox" class="toggle" data-ultauto="panel" data-acc="${esc(a.id)}" ${a.ultAuto?.panel ? 'checked' : ''} /></label>
    </div>

  <div class="section"><div class="section-head">${ic('play')}<div class="grow"><h2>Gravador de ações</h2>
    <p>Grava cada clique que você der no jogo (e o que o jogo pede ao servidor) para o IdleHub aprender as rotinas. Não grava senha nem o que você digita.</p></div>
    ${recordBtn(a)}<button class="btn ghost sm" data-act="recordings">${ic('folder', 'i-sm')}Ver gravações</button></div></div>

  <div class="cols">
    <div class="section"><div class="section-head">${ic('gem')}<div class="grow"><h2>Drops</h2><p>${raros ? `${fmt(raros)} raros` : 'O que caiu nas batalhas'}</p></div></div>
      ${table([...s.rare.map((r) => ({ name: r.label, qty: r.qty, rare: true, img: r.img })), ...s.drops], [{ h: 'Item', f: (r) => `${withIcon(r, esc(r.name))}${r.rare ? ' <span class="chip sm ok">raro</span>' : ''}` }, { h: 'Qtd', cls: 'n', f: (r) => fmt(r.qty) }], 'Nenhum drop ainda.')}</div>
    <div class="section"><div class="section-head">${ic('bell')}<div class="grow"><h2>Últimos avisos</h2></div></div>
      ${a.events.length ? eventList(a.events, false) : empty('bell', 'Nada por enquanto.', '', 'inline')}</div>
  </div>
  ${miniDex(s)}

  ${accountSettings(a)}</div>`;
}

function renderPanel(a) {
  if (isUlt(a)) return renderUltimatePanel(a);
  if (!isPoke(a)) return renderWebPanel(a);
  const s = a.stats;
  const se = s.session;
  const p = s.profile;
  const browser = a.mode === 'browser';
  const banners = [];
  const banner = (kind, icon, html) => banners.push(`<div class="banner ${kind}">${ic(icon)}<div class="grow">${html}</div></div>`);
  if (!browser && a.message) banner(a.status === 'stopped' ? 'bad' : 'warn', 'alert', esc(a.message));
  if (!browser && a.status === 'online') banner('ok', 'leaf', 'Modo leve ligado: a conta fica online sem navegador e a automação do jogo continua farmando.');
  if (a.frozen) banner('info', 'snow', 'Tela congelada: a conta continua farmando, só não desenha a tela.');
  if (!s.ready && a.status !== 'stopped')
    banner('info', 'info', browser ? 'Esperando o jogo conectar. Se for a primeira vez, clique em <b>Abrir jogo</b> e faça login.' : 'Esperando o jogo responder…');
  for (const al of s.alerts) banner(al.level === 'out' ? 'bad' : 'warn', 'bag', esc(al.text));
  // Vigia da tela (só no modo navegador): estado da conta, evento e voto.
  const w = a.watch;
  if (w?.stateText) banner(w.state === 'outra-sessao' ? 'warn' : 'bad', 'alert', `${esc(w.stateText)}${w.retakeAt ? ` <b>Volto sozinho ${esc(until(w.retakeAt))}</b> (${w.retakes} de 3 nesta hora).` : ''}`);
  if (w?.event) banner('ok', 'sparkle', `<b>Evento: ${esc(w.event.text)}</b>${w.event.endsAt ? ` · termina ${esc(until(w.event.endsAt))}` : ''}`);
  if (w?.vote) banner('info', 'bell', 'Voto liberado no jogo: dá para votar e pegar o prêmio.');
  if (w?.stallTries >= 3) banner('bad', 'alert', 'O gold parou de subir e recarregar não resolveu. Confira a conta.');

  const xpPct = p.xpProximo ? Math.min(100, Math.round(((p.xpNivel ?? 0) / p.xpProximo) * 100)) : null;
  const hp = (x) => (x && x.hp != null && x.maxHp ? `<div class="bar"><div style="width:${Math.max(0, Math.min(100, (x.hp / x.maxHp) * 100))}%"></div></div>` : '');
  const raros = rareTotal(s);
  const info = [a.bgUltra ? 'ULTRA fora da tela' : null, a.nextReload ? `recarrega ${until(a.nextReload)}` : null, a.metrics ? `CPU ${fmt(a.metrics.cpu)}%` : null]
    .filter(Boolean)
    .join(' · ');

  const heroSub = `${a.mode === 'light' ? `${ic('leaf', 'i-sm')} Modo leve` : `${ic('monitor', 'i-sm')} Jogo aberto`} · ${esc(placeOf(a))} · sessão de ${dur(Date.now() - se.start)}`;
  const eta = p.xpProximo > 0 && se.perHour.xpTrainer > 0 ? (Math.max(0, p.xpProximo - (p.xpNivel ?? 0)) / se.perHour.xpTrainer) * 3600_000 : null;
  const heroXp = p.level != null ? `<div class="xpline">Nv ${fmt(p.level)}${xpPct != null ? `<div class="hpbar"><i style="width:${xpPct}%"></i></div>${xpPct}%` : ''}</div>` : '';
  return `<div class="page">
  ${hero(a, heroSub, heroXp)}
  ${banners.join('')}
  <div class="kpis">
    ${kpi('coin', 'Gold por hora', short(se.perHour.gold), `${short(se.gold)} na sessão · lucro ${short(se.profit)}`)}
    ${kpi('chart', `XP ${low(W.player)} por hora`, short(se.perHour.xpTrainer), `${short(se.xpTrainer)} na sessão`)}
    ${kpi('gem', 'Drops raros', fmt(raros), s.placeType ? `em ${esc(WHERE[s.placeType] ?? s.placeType)}` : 'nesta sessão', raros ? 'rare' : '')}
    ${kpi('clock', 'Próximo nível', eta !== null ? (eta > 99 * 86_400_000 ? 'muito longe' : dur(eta)) : '—', eta !== null ? 'no ritmo desta sessão' : 'esperando XP da sessão')}
  </div>
  ${monStage(a)}
  ${huntSection(a)}

  <div class="section"><div class="section-head">${ic('emblem')}<div class="grow"><h2>Conta</h2><p>${esc(placeOf(a))}${info ? ` · ${esc(info)}` : ''}</p></div></div>
    <div class="tiles">
      ${tile('Nível', fmt(p.level), xpPct != null ? `<div class="bar xp"><div style="width:${xpPct}%"></div></div>${xpPct}% para o próximo` : '')}
      ${tile('Gold', short(p.gold))}
      ${tile('Diamantes', short(p.diamonds))}
      ${tile('Orbs', short(p.orbs))}
      ${tile(W.active ?? `${W.unit} ativo`, s.active ? `${esc(s.active.name)}` : '—', s.active ? `nv ${fmt(s.active.level)}${hp(s.active)}` : '')}
      ${tile(W.enemy, s.wild ? `${esc(s.wild.name)}` : '—', s.wild ? `nv ${fmt(s.wild.level)}${hp(s.wild)}` : '')}
    </div></div>

  <div class="section"><div class="section-head">${ic('clock')}<div class="grow"><h2>Sessão de farm</h2><p>${dur(Date.now() - se.start)}</p></div>
    <button class="btn ghost sm" data-act="reset">${ic('refresh', 'i-sm')}Zerar</button></div>
    <div class="tiles">
      ${tile(`XP ${low(W.unit)}`, short(se.xpPokemon), `${short(se.perHour.xpPokemon)}/h`)}
      ${tile('Abates', fmt(se.kills), `${fmt(se.perHour.kills)}/h`)}
      ${tile('Bosses', fmt(se.bosses))}
      ${tile(W.captures, fmt(se.captures))}
      ${tile(W.shinies, `${fmt(se.shinySeen)} / ${fmt(se.shinyCaught)}`, 'vistos / capturados', se.shinySeen ? 'rare' : '')}
      ${tile('Desmaios', fmt(se.faints))}
      ${tile('Vendas', fmt(se.sales), se.sales ? `${short(se.salesGold)} gold · ${short(se.salesGems)} gemas` : '')}
      ${tile('Gasto', short(se.spent))}
    </div></div>

  <div class="section"><div class="section-head">${ic('gem')}<div class="grow"><h2>Drops raros</h2><p>${s.placeType ? `Os apagados não caíram ainda em ${esc(WHERE[s.placeType] ?? s.placeType)}` : 'Boss token, fragmentos, osso e tickets'}</p></div></div>
    ${rareTiles(s)}</div>

  <div class="cols">
    <div class="section"><div class="section-head">${ic('bag')}<div class="grow"><h2>Outros drops</h2></div></div>
      ${table(s.drops, [{ h: 'Item', f: (r) => withIcon(r, esc(r.name)) }, { h: 'Qtd', cls: 'n', f: (r) => fmt(r.qty) }], 'Nenhum drop ainda.')}</div>
    <div class="section"><div class="section-head">${ic('bag')}<div class="grow"><h2>Mochila</h2><p>Bolas ${s.auto.balls ? 'auto' : '—'} · poções ${s.auto.potions ? 'auto' : '—'} · revives ${s.auto.revives ? 'auto' : '—'}</p></div></div>
      ${table(s.bag, [{ h: 'Item', f: (r) => `${withIcon(r, esc(r.name))}${r.auto ? ' <span class="chip sm ok">auto</span>' : ''}` }, { h: 'Qtd', cls: 'n', f: (r) => fmt(r.qty) }], 'Sem dados da mochila ainda.')}</div>
    <div class="section"><div class="section-head">${ic('bell')}<div class="grow"><h2>Últimos avisos</h2></div></div>
      ${a.events.length ? eventList(a.events, false) : empty('bell', 'Nada por enquanto.', '', 'inline')}</div>
  </div>
  ${miniDex(s)}

  <div class="section"><div class="section-head">${ic('play')}<div class="grow"><h2>Automação</h2></div></div>
    <label class="opt"><div class="txt"><b>Resgatar o passe de batalha sozinho</b><span>${s.passeDone ? 'Já resgatado hoje. ' : ''}Todo dia depois das 00:00, quando o prêmio do passe fica pronto. Confere a cada minuto; o PC e o IdleHub precisam estar ligados.</span></div>
      <input type="checkbox" class="toggle" data-autopasse="1" data-acc="${esc(a.id)}" ${a.autoPasse ? 'checked' : ''} /></label>
    ${restockOpt(a, 'balls', 'Repor Ultra Ball', 'Quando ficar abaixo de 10.000, compra 300.000 no Market (cerca de 39 milhões de gold).')}
    ${restockOpt(a, 'potions', 'Repor poção', 'Quando ficar abaixo de 10.000, compra 100.000 no Market (cerca de 40 milhões de gold).')}</div>

  <div class="section"><div class="section-head">${ic('play')}<div class="grow"><h2>Gravador de ações</h2>
    <p>${browser ? 'Grava cada clique que você der no jogo (e o que o jogo troca com o servidor) para o IdleHub aprender as rotinas, como resgatar o passe. Não grava senha nem o que você digita.' : 'Para gravar, mude a conta para o modo <b>Navegador</b> (o gravador precisa da tela do jogo).'}</p></div>
    ${browser ? recordBtn(a) : ''}<button class="btn ghost sm" data-act="recordings">${ic('folder', 'i-sm')}Ver gravações</button></div></div>

  ${accountSettings(a)}</div>`;
}

// Ranking e bônus da extensão /hunt (lidos da página a cada 10 min; só com a /hunt instalada).
function huntSection(a) {
  const h = a.watch?.huntInfo;
  if (!h) return '';
  const tag = (t) => `<span class="chip sm ${t === 'melhor XP' ? 'ok' : 'rare'}">${esc(t)}</span>`;
  const rows = h.best.map((r) => ({ ...r, label: `${esc(r.name)}${r.current ? ' <span class="chip sm ok">atual</span>' : ''} ${r.tags.map(tag).join(' ')}` }));
  const extra = [h.bonusXp ? `bônus de XP ${fmt(Math.round(h.bonusXp * 100 - 100))}%` : null, ...h.boosts.map((b) => `${b.name} até ${time(b.until)}`)].filter(Boolean).join(' · ');
  return `<div class="section"><div class="section-head">${ic('chart')}<div class="grow"><h2>Melhores hunts (da /hunt)</h2>
    <p>${h.mon ? `Para ${esc(h.mon.name)}${h.mon.level ? ` nv ${fmt(h.mon.level)}` : ''}` : 'Para o Pokémon em campo'}${extra ? ` · ${esc(extra)}` : ''} · lido ${esc(time(h.at))}</p></div></div>
    ${table(rows, [
      { h: 'Hunt', f: (r) => r.label },
      { h: 'XP/h', cls: 'n', f: (r) => short(r.xpH) },
      { h: 'Gold/h', cls: 'n', f: (r) => short(r.goldH) },
      { h: 'Shiny', cls: 'n', f: (r) => (r.shinyH > 0 ? `1 a cada ${dec(1 / r.shinyH, 1)} h` : '—') },
    ], 'A /hunt ainda não calculou.')}</div>`;
}

// ---------- capturas (linha que abre no clique com todos os stats) ----------
const IV_LABELS = ['HP', 'ATQ', 'DEF', 'ATQ.E', 'DEF.E', 'VEL'];
const dec = (n, d = 2) => n.toFixed(d).replace('.', ',');
const ivTone = (v, max) => (v >= max - 2 ? 'top' : v >= max * 0.6 ? 'mid' : 'low');

// Gráfico de seis pontas: quanto mais cheio, mais perto do máximo em cada atributo.
function ivHex(m) {
  const at = (r, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return [80 + r * Math.cos(a), 70 + r * Math.sin(a)];
  };
  const shape = (radius) => IV_LABELS.map((_, i) => at(radius(i), i).map((n) => n.toFixed(1)).join(',')).join(' ');
  const text = IV_LABELS.map((l, i) => {
    const [x, y] = at(60, i);
    return `<text x="${x.toFixed(1)}" y="${(y + 3.5).toFixed(1)}">${l}</text>`;
  }).join('');
  return `<svg class="hex" viewBox="0 0 160 140" aria-hidden="true">${[48, 32, 16].map((r) => `<polygon class="web" points="${shape(() => r)}"/>`).join('')}
    <polygon class="val" points="${shape((i) => Math.min(1, m.ivs[i] / m.ivMax) * 48)}"/>${text}</svg>`;
}

function captureDetails(m) {
  const facts = [
    ['Qualidade', m.quality != null && `×${dec(m.quality)}`],
    ['Potência', m.potencia != null && `${m.potencia} de 5`],
    ['Natureza', m.nature],
    ['Habilidade', m.ability],
    ['Raridade', m.rarity],
    ['Bola', m.ball],
    ['Soma dos IVs', m.ivSum != null && `${fmt(m.ivSum)} de ${m.ivMax * 6}`],
    ['Vendido sozinho', m.sold && `${fmt(m.sold)} gold`],
    ['Foi para', m.depot && !m.sold && 'Depot'],
  ].filter(([, v]) => v);
  const bars = m.ivs
    ? `${ivHex(m)}<div class="ivbars">${m.ivs.map((v, i) => `<div class="${ivTone(v, m.ivMax)}"><span>${IV_LABELS[i]}</span><em><i style="width:${Math.min(100, (v / m.ivMax) * 100).toFixed(1)}%"></i></em><b>${v}</b></div>`).join('')}</div>`
    : '<p class="noiv">O jogo não mandou os IVs desta captura.</p>';
  return `<div class="cap-det">${bars}${facts.length ? `<div class="facts">${facts.map(([k, v]) => `<span><small>${esc(k)}</small>${esc(v)}</span>`).join('')}</div>` : ''}</div>`;
}

function captureRow(e, withAccount) {
  const m = e.mon;
  const open = openCaptures.has(e.id);
  const score = m.nota != null ? ['Nota', dec(m.nota)] : m.ivPct != null ? ['IV', `${Math.round(m.ivPct)}%`] : null;
  const gender = { M: ['♂', 'macho'], F: ['♀', 'fêmea'] }[m.gender];
  return `<li class="cap ${m.shiny ? 'shiny' : ''}"><button class="cap-row" data-cap="${esc(e.id)}" aria-expanded="${open}">
    <span class="t">${time(e.at)}</span><span class="pm">${e.img ? spr(e) : ic('star')}</span>
    <span class="who"><b>${esc(monName(m.name) ?? W.unit)}</b>${gender ? `<span class="muted" title="${gender[1]}">${gender[0]}</span>` : ''}${m.shiny ? `<span class="tagsh">✦ ${esc(W.shiny)}</span>` : ''}${m.level != null ? `<span class="lv">Nv. ${fmt(m.level)}</span>` : ''}${withAccount ? `<span class="chip sm">${esc(e.account)}</span>` : ''}</span>
    ${score ? `<span class="score"><small>${score[0]}</small>${score[1]}</span>` : ''}${ic(open ? 'up' : 'down', 'arrow')}</button>${open ? captureDetails(m) : ''}</li>`;
}

function eventList(list, withAccount) {
  return `<ul class="events">${list
    .map(
      (e) => e.mon ? captureRow(e, withAccount) : `<li class="${EVENT_CLASS[e.kind] ?? ''}"><span class="t">${time(e.at)}</span>${e.img ? `<span class="evimg ${/^shiny|faint/.test(e.kind) ? 'mon' : ''}">${spr(e)}</span>` : ic(EVENT_ICON[e.kind] ?? 'info', 'i-sm')}
      ${withAccount ? `<span class="chip sm">${esc(e.account)}</span>` : ''}<span class="body"><b>${esc(cleanTitle(e.title))}</b> ${esc(e.body)}</span></li>`,
    )
    .join('')}</ul>`;
}

// ---------- grade / colunas / foco ----------
function renderGrid() {
  const accs = state.accounts.filter((a) => !a.hidden);
  const n = accs.length;
  if (!n) return empty('eye-off', '<b>Todas as contas estão escondidas</b><br>Elas continuam rodando. Clique no nome de uma, ali em cima, para mostrar.', '', 'big');
  const L = state.settings.layout;
  const focus = L === 'focus' && n > 1 ? accs.find((a) => a.id === state.settings.focusId) ?? accs[0] : null;
  let style;
  let fill = 1; // a última conta ocupa as colunas que sobrariam vazias
  let order = accs;
  if (focus) {
    order = [focus, ...accs.filter((a) => a !== focus)];
    style = `grid-template-columns:minmax(0,2.6fr) minmax(0,1fr);grid-template-rows:repeat(${n - 1},minmax(0,1fr))`;
  } else {
    const cols = L === 'cols' ? n : n <= 2 ? n : Math.ceil(Math.sqrt(n));
    fill = cols - ((n - 1) % cols);
    style = `grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${Math.ceil(n / cols)},minmax(0,1fr))`;
  }
  const cells = order
    .map((a, i) => {
      const s = a.stats;
      const se = s.session;
      const poke = isPoke(a);
      const big = a === focus;
      const browser = a.mode === 'browser';
      const farm = hasFarm(a);
      const meta = poke ? (s.profile.level != null ? `nv ${fmt(s.profile.level)}` : '') : isUlt(a) ? monLabel(s.active) ?? a.game.label : a.game.label;
      const head = `<div class="cell-head">${dot(a.status)}${spr(s.active, 'ic')}<span class="name" title="${esc(a.name)}">${esc(a.name)}</span><span class="meta" title="${esc(monLabel(s.active) ?? '')}">${esc(meta)}</span>
        ${farm && a.status === 'online' && se.perHour.gold ? `<span class="pill">${short(se.perHour.gold)}/h</span>` : ''}
        ${a.status === 'paused' ? '' : iconBtn('pause', 'Pausar (desconectar)', `data-pause="${esc(a.id)}"`, 'sm')}
        ${browser && a.status !== 'paused' ? iconBtn(a.frozen ? 'sun' : 'snow', a.frozen ? 'Descongelar' : 'Congelar tela', `data-freeze="${esc(a.id)}" data-v="${a.frozen ? 0 : 1}"`, 'sm') : ''}
        ${iconBtn('minus', 'Esconder da grade (continua rodando)', `data-hide="${esc(a.id)}" data-v="1"`, 'sm')}
        ${focus && !big ? iconBtn('star', 'Deixar esta grande', `data-focus="${esc(a.id)}"`, 'sm') : ''}
        ${browser ? iconBtn('expand', 'Abrir grande', `data-sel="${esc(a.id)}" data-page="game"`, 'sm') : ''}
        ${iconBtn(farm ? 'chart' : 'settings', farm ? 'Painel da conta' : 'Ajustes da conta', `data-sel="${esc(a.id)}" data-page="panel"`, 'sm')}</div>`;
      let body;
      if (a.status === 'paused') {
        body = `<div class="cell-body"><div class="wait">${ic('pause', 'i-lg')}Em pausa<button class="btn primary sm" data-pause="${esc(a.id)}" style="margin-top:10px">${ic('play', 'i-sm')}Conectar</button></div></div>`;
      } else if (!browser) {
        body = `<div class="cell-body light"><div class="faint" style="display:flex;gap:6px;align-items:center;font-weight:700">${ic('leaf', 'i-sm')}Modo leve · ${esc(placeOf(a))}</div>
          ${miniKpis(a)}${alertsOf(a)}<div style="margin-top:10px">${rareChipsOf(s)}</div></div>`;
      } else if (a.frozen) {
        body = `<div class="cell-body">${frozenBox(a)}</div>`;
      } else {
        // a aba do jogo é colocada por cima desta área (data-view)
        body = `<div class="cell-body" data-view="${esc(a.id)}" data-kind="${big ? 'big' : 'cell'}"><div class="wait">${ic('play', 'i-lg')}${esc(STATUS[a.status])}</div></div>`;
      }
      return `<div class="cell ${big ? 'big' : ''}" style="--c:${colorOf(a)}${fill > 1 && i === n - 1 ? `;grid-column:span ${fill}` : ''}">${head}${body}</div>`;
    })
    .join('');
  return `<div class="grid4" style="${style}">${cells}</div>`;
}

function rareChipsOf(s) {
  const got = s.rare.filter((r) => r.qty > 0).map((r) => [r.label, r.qty]);
  return got.length ? `<div class="chips">${rareChips(got)}</div>` : '<span class="faint" style="font-size:13px">Nenhum drop raro ainda.</span>';
}

// ---------- visão geral ----------
function welcome() {
  return empty('emblem', '<b>Adicione sua primeira conta</b><br>Cada conta tem um perfil separado: faça login no jogo uma vez em cada.', '<button class="btn primary" data-act="add">' + ic('plus', 'i-sm') + 'Adicionar conta</button>', 'big');
}

function renderOverview() {
  if (!state.accounts.length) return welcome();
  const t = totals();
  return `<div class="page">
  <div class="kpis">
    ${kpi('emblem', 'Contas online', `${t.online}<span class="faint" style="font-size:16px"> / ${state.accounts.length}</span>`)}
    ${kpi('coin', 'Gold por hora', short(t.goldH), `${short(t.gold)} na sessão`)}
    ${kpi('chart', 'XP por hora', short(t.xpH), 'somando as contas')}
    ${kpi('gem', 'Drops raros', fmt(t.rare), 'na sessão', t.rare ? 'rare' : '')}
    ${kpi('cpu', 'Uso do IdleHub', mb(state.metrics.mem), `CPU ${fmt(state.metrics.cpu)}%`)}
  </div>
  <div class="cards">${state.accounts
    .map((a) => {
      const s = a.stats;
      const se = s.session;
      const got = s.rare.filter((r) => r.qty > 0).map((r) => [r.label, r.qty]);
      if (!hasFarm(a)) {
        return `<div class="acc-card" role="button" tabindex="0" data-card="${esc(a.id)}" style="--c:${colorOf(a)}">
          <div class="head">${dot(a.status)}<b>${esc(a.name)}</b><span class="tag site">${esc(a.game.label)}</span></div>
          <div class="where">${esc(a.game.host)} · ${esc(STATUS[a.status])}</div>
          <div class="kv"><span>Tela</span><b>${a.frozen ? 'congelada' : 'normal'}</b></div>
          ${a.metrics ? `<div class="kv"><span>RAM · CPU</span><b>${mb(a.metrics.mem)} · ${fmt(a.metrics.cpu)}%</b></div>` : ''}
          <div class="kv"><span>Painel de farm</span><b class="faint">só no pokeidle.io</b></div>
          ${alertsOf(a)}
        </div>`;
      }
      return `<div class="acc-card" role="button" tabindex="0" data-card="${esc(a.id)}" style="--c:${colorOf(a)}">
        <div class="head">${dot(a.status)}<b>${esc(a.name)}</b>${isUlt(a) ? `<span class="tag site">${esc(a.game.label)}</span>` : `<span class="chip sm">${ic(a.mode === 'light' ? 'leaf' : 'monitor', 'i-sm')}${a.mode === 'light' ? 'Leve' : 'Navegador'}</span>`}</div>
        <div class="where">${esc([s.profile.nick, s.profile.level != null ? `nv ${fmt(s.profile.level)}` : null, placeOf(a)].filter(Boolean).join(' · '))}</div>
        ${miniKpis(a)}
        <div class="kv"><span>Abates · ${esc(low(W.captures))}</span><b>${fmt(se.kills)} · ${fmt(se.captures)}</b></div>
        <div class="kv"><span>${esc(W.shinies)} vistos / capturados</span><b>${fmt(se.shinySeen)} / ${fmt(se.shinyCaught)}</b></div>
        <div class="kv"><span>Lucro na sessão</span><b>${short(se.profit)}</b></div>
        ${a.metrics ? `<div class="kv"><span>RAM · CPU</span><b>${mb(a.metrics.mem)} · ${fmt(a.metrics.cpu)}%</b></div>` : ''}
        ${got.length ? `<div class="chips">${rareChips(got)}</div>` : ''}
        ${alertsOf(a)}
      </div>`;
    })
    .join('')}</div></div>`;
}

// ---------- histórico e horas ----------
function sumDay(day, ids) {
  const t = { xpTrainer: 0, gold: 0, kills: 0, captures: 0, shinySeen: 0, shinyCaught: 0, bosses: 0, onlineMs: 0, rare: {} };
  for (const id of ids) {
    const d = day.accounts[id];
    if (!d) continue;
    for (const k of Object.keys(t)) if (k !== 'rare') t[k] += d[k] ?? 0;
    for (const [k, v] of Object.entries(d.rare ?? {})) t.rare[k] = (t.rare[k] ?? 0) + v;
  }
  return t;
}

function renderHistory() {
  if (!state.accounts.length) return welcome();
  const ids = historyFilter === 'all' ? state.accounts.map((a) => a.id) : [historyFilter];
  const many = ids.length > 1;
  const sums = state.history.map((d) => ({ date: d.date, ...sumDay(d, ids) }));
  const week = sums.slice(0, 7).reduce((t, d) => ({ xp: t.xp + d.xpTrainer, gold: t.gold + d.gold, ms: t.ms + d.onlineMs }), { xp: 0, gold: 0, ms: 0 });
  const todayDay = state.history.find((d) => dayLabel(d.date) === 'Hoje');
  const today = todayDay ? sumDay(todayDay, ids) : null;
  return `<div class="page">
  <div class="kpis">
    ${kpi('chart', 'XP hoje', short(today?.xpTrainer ?? 0), `${short(week.xp)} em 7 dias`)}
    ${kpi('coin', 'Gold hoje', short(today?.gold ?? 0), `${short(week.gold)} em 7 dias`)}
    ${kpi('clock', 'Horas online hoje', dur(today?.onlineMs ?? 0), `${dur(week.ms)} em 7 dias${many ? ' · somando as contas' : ''}`)}
  </div>
  <div class="cols two-one">
    <div class="section"><div class="section-head">${ic('calendar')}<div class="grow"><h2>Por dia</h2></div></div>${table(
      sums,
      [
        { h: 'Dia', cls: 'nw', f: (d) => `<b>${esc(dayLabel(d.date))}</b>` },
        { h: 'Online', cls: 'n', f: (d) => dur(d.onlineMs) },
        { h: 'XP', cls: 'n', f: (d) => short(d.xpTrainer) },
        { h: 'Gold', cls: 'n', f: (d) => short(d.gold) },
        { h: 'Abates', cls: 'n', f: (d) => fmt(d.kills) },
        { h: 'Capt.', cls: 'n', f: (d) => fmt(d.captures) },
        { h: W.shinies, cls: 'n', f: (d) => `${fmt(d.shinySeen)}/${fmt(d.shinyCaught)}` },
        {
          h: 'Drops raros',
          cls: 'wrap',
          f: (d) => {
            const pairs = Object.entries(d.rare).filter(([, v]) => v > 0).map(([k, v]) => [RARE_LABEL[k] ?? k, v]);
            return pairs.length ? `<div class="chips">${rareChips(pairs)}</div>` : '<span class="faint">—</span>';
          },
        },
      ],
      'Ainda não há histórico. Ele começa a encher enquanto as contas farmam.',
    )}</div>
    <div class="section"><div class="section-head">${ic('clock')}<div class="grow"><h2>Hoje por conta</h2></div></div>${table(
      state.accounts.map((a) => ({ a, d: todayDay?.accounts[a.id] })),
      [
        { h: 'Conta', cls: 'nw', f: (r) => `${dot(r.a.status)} ${esc(r.a.name)}` },
        { h: 'Online', cls: 'n', f: (r) => dur(r.d?.onlineMs ?? 0) },
        { h: 'XP', cls: 'n', f: (r) => short(r.d?.xpTrainer ?? 0) },
      ],
      'Sem contas.',
    )}</div>
  </div></div>`;
}

// ---------- objetivos ----------
function renderGoals() {
  const accs = state.accounts.filter(isPoke); // os objetivos são do pokeidle
  if (!state.accounts.length) return welcome();
  if (!accs.length) return empty('target', 'Os objetivos diários são do pokeidle.io. Nenhuma conta usa esse jogo.', '', 'big');
  const g = state.goals;
  const tableFor = (list, title, icon) => {
    const rows = g.tasks.filter((t) => t.list === list).map((t) => ({ ...t, _cls: accs.every((a) => t.done[a.id]) ? 'alldone' : '' }));
    return `<div class="section"><div class="section-head">${ic(icon)}<div class="grow"><h2>${title}</h2></div></div>${table(
      rows,
      [
        { h: 'Tarefa', f: (t) => `${t._cls ? ic('check', 'i-sm') + ' ' : ''}${esc(t.text)}${t.auto ? ' <span class="chip sm ok" title="O IdleHub marca sozinho quando o jogo confirma">auto</span>' : ''}` },
        { h: 'Prazo', f: (t) => `<span class="faint">${until(t.due)}</span>` },
        ...accs.map((a) => ({
          h: a.name,
          cls: 'c',
          f: (t) => `<input type="checkbox" class="check" data-goal="${esc(t.id)}" data-acc="${esc(a.id)}" ${t.done[a.id] ? 'checked' : ''} aria-label="${esc(t.text)} — ${esc(a.name)}" />`,
        })),
      ],
      'Nada aqui.',
    )}</div>`;
  };
  return `<div class="page"><div class="cols two-one">
    <div>${tableFor('day', 'Diárias', 'sun')}${tableFor('week', 'Semanais', 'calendar')}</div>
    <div class="section"><div class="section-head">${ic('clock')}<div class="grow"><h2>Próximos horários</h2></div></div>${g.clocks
      .map((c) => `<div class="clock"><span>${esc(c.label)}<small>${esc(c.when)}</small></span><b class="${c.at - Date.now() < 3_600_000 ? 'soon' : ''}">${until(c.at)}</b></div>`)
      .join('')}</div>
  </div></div>`;
}

// ---------- atividade ----------
const ACTIVITY_FILTERS = [
  ['all', 'Tudo', 'bell'], ['caught', 'Capturas', 'star'], ['rare', 'Drops raros', 'gem'], ['shiny', 'Shiny', 'sparkle'], ['sale', 'Vendas', 'coin'], ['pm', 'Mensagens', 'mail'], ['problem', 'Problemas', 'alert'],
];
const EMPTY_ACTIVITY = { all: 'Nada por enquanto.', caught: 'Nada por aqui ainda. Entram os shinies, IV de 75% ou mais no Ultimate e nota 3,5 ou mais no pokeidle.io.', rare: 'Nenhum drop raro ainda.', shiny: 'Nenhum shiny ainda.', sale: 'Nenhuma venda ainda.', pm: 'Nenhuma mensagem.', problem: 'Nenhum problema. 👍' };
function matchActivity(e) {
  switch (activityFilter) {
    case 'all': return true;
    case 'caught': return !!e.mon;
    case 'shiny': return e.kind.startsWith('shiny');
    case 'problem': return ['down', 'low', 'faint'].includes(e.kind);
    default: return e.kind === activityFilter;
  }
}
function renderActivity() {
  const list = state.activity.filter(matchActivity);
  return `<div class="page"><div class="toolbar chips" role="group" aria-label="Filtro">${ACTIVITY_FILTERS.map(
    ([k, l, i]) => `<button class="chip" data-activity="${k}" aria-pressed="${activityFilter === k}">${ic(i, 'i-sm')}${esc(k === 'shiny' ? W.shiny : k === 'caught' ? W.captures : l)}</button>`,
  ).join('')}</div>
  <div class="section">${list.length ? eventList(list, true) : empty(ACTIVITY_FILTERS.find((f) => f[0] === activityFilter)[2], activityFilter === 'shiny' ? `Nenhum ${low(W.shiny)} ainda.` : EMPTY_ACTIVITY[activityFilter])}</div></div>`;
}

// ---------- configurações ----------
const NOTIFY_LABELS = {
  'shiny-seen': ['Shiny apareceu', ''],
  'shiny-caught': ['Shiny capturado', ''],
  'good-caught': ['Boa captura', 'IV de 75% ou mais no Ultimate, nota 3,5 ou mais no pokeidle.io. Desligado, ainda aparece em Atividade.'],
  rare: ['Drop raro', 'Boss token, fragmentos, osso, tickets'],
  sale: ['Venda no mercado', ''],
  pm: ['Mensagem privada', ''],
  low: ['Estoque acabando', 'Bolas, poções ou revives'],
  down: ['Conta caiu', 'Desconectada ou parada'],
  faint: ['Pokémon desmaiou', 'Pode avisar bastante'],
};
// Troca as palavras de Pokémon dos avisos pelas da skin (Shiny → Lendário, Pokémon → Herói…).
const themed = (t) => t.replace(/^Shiny/, W.shiny).replace(/^Pokémon/, W.unit);
const opt = (attr, title, desc, checked) =>
  `<label class="opt"><div class="txt"><b>${esc(title)}</b>${desc ? `<span>${esc(desc)}</span>` : ''}</div><input type="checkbox" class="toggle" ${attr} ${checked ? 'checked' : ''} /></label>`;
const sectionHead = (icon, title, desc) => `<div class="section-head">${ic(icon)}<div class="grow"><h2>${esc(title)}</h2>${desc ? `<p>${esc(desc)}</p>` : ''}</div></div>`;

function renderSettings() {
  const st = state.settings;
  const pf = state.platform ?? { systemName: 'Windows', trayWhere: 'perto do relógio', braveExtensions: '' };
  const reloadOpts = st.reloadChoices
    .map((m) => `<option value="${m}" ${st.reloadEveryMin === m ? 'selected' : ''}>${m === 0 ? 'Nunca' : m < 60 ? `A cada ${m} min` : `A cada ${m / 60} h`}</option>`)
    .join('');
  const ramOpts = (st.ramChoices ?? [0])
    .map((m) => `<option value="${m}" ${st.ramReloadMb === m ? 'selected' : ''}>${m === 0 ? 'Nunca' : `Acima de ${mb(m)}`}</option>`)
    .join('');
  const retakeOpts = (st.retakeChoices ?? [0])
    .map((m) => `<option value="${m}" ${st.autoRetakeMin === m ? 'selected' : ''}>${m === 0 ? 'Não' : m < 60 ? `Depois de ${m} min` : 'Depois de 1 h'}</option>`)
    .join('');
  const themeOpts = [['system', `Igual ao ${pf.systemName}`], ['light', 'Claro'], ['dark', 'Escuro']]
    .map(([v, l]) => `<option value="${v}" ${(st.theme ?? 'system') === v ? 'selected' : ''}>${l}</option>`)
    .join('');
  return `<div class="page" style="max-width:860px">
  <div class="section">${sectionHead('sun', 'Aparência', 'O botão redondo no canto de cima também troca entre claro e escuro.')}
    <label class="opt"><div class="txt"><b>Tema</b><span>Claro, escuro, ou acompanhar o sistema.</span></div><select data-theme>${themeOpts}</select></label>
    <label class="opt"><div class="txt"><b>Skin</b><span>${esc(state.skins?.find((k) => k.id === (st.skin || 'neon'))?.desc ?? 'O visual do hub.')}</span></div>
      <select data-skin>${(state.skins ?? []).map((k) => `<option value="${esc(k.id)}" ${(st.skin || 'neon') === k.id ? 'selected' : ''}>${esc(k.label)}</option>`).join('')}</select></label>
  </div>
  <div class="section">${sectionHead('bell', 'Avisos e sons', 'Notificação do sistema quando algo acontece em qualquer conta.')}
    ${Object.entries(NOTIFY_LABELS).map(([k, [t, d]]) => opt(`data-notify="${k}"`, themed(t), d, st.notify[k])).join('')}
    ${opt('data-setting="sound"', 'Tocar som junto', 'Um toque diferente para cada tipo de aviso.', st.sound)}
    <div class="opt static"><div class="txt"><b>Testar</b><span>Mostra um aviso de exemplo.</span></div><button class="btn" data-act="test">${ic('bell', 'i-sm')}Testar aviso</button></div>
  </div>
  <div class="section">${sectionHead('window', 'Aplicativo', 'Como o IdleHub abre, fecha e fica rodando.')}
    ${opt('data-setting="closeToTray"', 'Continuar rodando ao fechar', `O X só esconde a janela; o IdleHub fica no ícone ${pf.trayWhere}. Para sair de vez: ícone → Sair.`, st.closeToTray)}
    ${opt('data-setting="openAtLogin"', `Iniciar com o ${pf.systemName}`, 'Abre sozinho quando você liga o computador.', st.openAtLogin)}
    ${opt('data-setting="startHidden"', 'Abrir escondido', 'Ao iniciar com o sistema, já começa na bandeja.', st.startHidden)}
    ${opt('data-setting="sprites"', 'Mostrar as imagens dos Pokémon', 'Pokémon ativo, o que está caçando, itens e capturas com imagem. Ícones do PokéSprite (msikma e colaboradores, github.com/msikma/pokesprite); Pokémon © Nintendo, Creatures e GAME FREAK. Cada imagem é baixada uma vez e fica guardada.', st.sprites)}
    ${opt('data-setting="startPaused"', 'Abrir com as contas em pausa', 'Ao abrir, nenhuma conta conecta sozinha: clique em Conectar nas que quer usar aqui. Use quando as mesmas contas também rodam em outro computador (o jogo derruba uma delas).', st.startPaused)}
    ${opt('data-setting="preventSleep"', 'Não deixar o computador dormir', 'Enquanto houver conta online, o sistema não suspende (a tela ainda pode apagar).', st.preventSleep)}
  </div>
  <div class="section">${sectionHead('gauge', 'Desempenho', 'Menos memória e CPU com muitas contas abertas.')}
    <label class="opt"><div class="txt"><b>Recarregar as contas sozinho</b><span>Uma conta por vez; a que você está usando não é recarregada.</span></div><select data-reload>${reloadOpts}</select></label>
    ${opt('data-setting="reloadClearCache"', 'Limpar o cache ao recarregar', 'Libera mais memória, mas o jogo demora um pouco mais para abrir.', st.reloadClearCache)}
    ${opt('data-setting="autoUltra"', 'Economia máxima fora da tela', 'Conta escondida há 2 min vai para o modo ULTRA do jogo e volta ao aparecer. A troca recarrega a aba.', st.autoUltra)}
    <label class="opt"><div class="txt"><b>Recarregar a conta que usar muita memória</b><span>Uma por vez, no máximo a cada 30 min por conta, e nunca a que você está mexendo.${state.metrics.pc ? ` Agora o computador está com ${state.metrics.pc.pct}% da memória em uso.` : ''}</span></div><select data-ram>${ramOpts}</select></label>
    ${opt('data-setting="blockTrackers"', 'Bloquear rastreadores dos sites', `Barra Google Analytics, Hotjar, pixel do Facebook e afins nas páginas dos jogos: menos internet e CPU. O login e o captcha continuam funcionando.${state.trackersBlocked ? ` ${fmt(state.trackersBlocked)} bloqueados desde que o app abriu.` : ''}`, st.blockTrackers)}
  </div>
  <div class="section">${sectionHead('bell', 'Vigia das contas do pokeidle.io', 'Só no modo Navegador: olha a tela do jogo a cada 30 segundos.')}
    ${opt('data-setting="stallReload"', 'Recarregar quando a caça parar', 'Se o gold não subir por 10 min (fora do Centro Pokémon), recarrega a conta. Depois de 2 tentativas sem resolver, só avisa.', st.stallReload)}
    <label class="opt"><div class="txt"><b>Voltar sozinho quando abrirem a conta em outro lugar</b><span>Clica em "Jogar aqui" depois do tempo escolhido. Se tomarem a conta 3 vezes em 1 hora, para e avisa. Deixe em "Não" se a mesma conta roda em outro PC de propósito.</span></div><select data-retake>${retakeOpts}</select></label>
    ${opt('data-setting="readHunt"', 'Ler o ranking da extensão /hunt', 'Com a /hunt instalada (Extensões do Chrome, abaixo), mostra no painel as melhores hunts por XP, gold e shiny e os bônus ativos. Só lê o que a /hunt já calculou, a cada 10 min.', st.readHunt)}
  </div>
  <div class="section">${sectionHead('key', 'Levar as contas para outro computador', 'Leva as contas, os ajustes e o login delas. No outro PC não precisa entrar de novo.')}
    <div class="opt static"><div class="txt"><b>Levar contas</b><span>Salva um arquivo com todas as contas e os logins. <b>Ele vale como a senha das contas:</b> leve por pendrive, não mande por mensagem ou e-mail, e apague depois.</span></div><button class="btn" data-act="exportaccs">${ic('folder', 'i-sm')}Levar contas</button></div>
    <div class="opt static"><div class="txt"><b>Trazer contas</b><span>Abre o arquivo criado no outro PC. Contas que já existem aqui são puladas. Não deixe a mesma conta ligada nos dois computadores ao mesmo tempo: o jogo derruba uma delas.</span></div><button class="btn" data-act="importaccs">${ic('plus', 'i-sm')}Trazer contas</button></div>
  </div>
  <div class="section">${sectionHead('puzzle', 'Extensões do Chrome', 'Funcionam as que mexem na página do jogo. Botões de extensão não aparecem.')}
    <div class="opt static"><div class="txt"><b>Onde ficam as do Brave</b><span>Escolha a pasta da versão (a que tem <b>manifest.json</b>):</span><span><code>${esc(pf.braveExtensions)}</code></span></div></div>
    ${st.extensions.map((e) => `<div class="ext">${ic('puzzle', 'i-sm')}<b>${esc(e.name)}</b><span class="p" title="${esc(e.path)}">${esc(e.path)}</span><button class="btn danger sm" data-rmext="${esc(e.path)}">${ic('trash', 'i-sm')}Remover</button></div>`).join('')}
    <div class="opt static"><div class="txt"><b>${st.extensions.length ? `${st.extensions.length} extensão(ões)` : 'Nenhuma extensão'}</b></div><button class="btn" data-act="addext">${ic('plus', 'i-sm')}Adicionar extensão</button></div>
  </div></div>`;
}

// ---------- render geral ----------
async function refreshSnapshots() {
  for (const a of state.accounts) {
    if (!a.frozen || !a.snapshotAt) continue;
    if (snapshots.get(a.id)?.at === a.snapshotAt) continue;
    snapshots.set(a.id, { at: a.snapshotAt, url: null });
    const url = await api.call('snapshotOf', a.id);
    snapshots.set(a.id, { at: a.snapshotAt, url });
    last.stage = '';
    render();
  }
}

function render() {
  if (!state) return;
  W = { ...BASE_WORDS, ...(skinNow()?.words ?? {}) };
  $('#team-title').textContent = W.team;
  renderSidebar();
  const sel = state.selected;
  const acc = state.accounts.find((a) => a.id === sel.id);
  const top = topbar(sel, acc);
  if (top !== last.top) {
    $('#topbar').innerHTML = top;
    last.top = top;
  }
  const gridMode = sel.page === 'grid' && state.accounts.length > 0;
  const gameMode = sel.page === 'game' && acc?.mode === 'browser';
  let html;
  if (gridMode) html = renderGrid();
  else if (sel.page === 'history') html = renderHistory();
  else if (sel.page === 'goals') html = renderGoals();
  else if (sel.page === 'activity') html = renderActivity();
  else if (sel.page === 'settings') html = renderSettings();
  else if (!acc || sel.page === 'overview' || sel.page === 'grid') html = renderOverview();
  else if (gameMode)
    html = `<div class="card gamebox" style="--c:${colorOf(acc)}">${acc.frozen ? frozenBox(acc) : `<div class="game-area" data-view="${esc(acc.id)}" data-kind="full"></div>`}</div>`;
  else html = renderPanel(acc);
  const stage = $('#stage');
  stage.classList.toggle('flush', gridMode || gameMode);
  if (html !== last.stage) {
    const scroll = stage.scrollTop;
    stage.innerHTML = html;
    stage.scrollTop = scroll;
    last.stage = html;
  }
  syncViews();
  refreshSnapshots();
}

// ---------- onde as abas do jogo aparecem ----------
// Os elementos com data-view marcam o lugar de cada jogo; o main posiciona a aba exatamente ali.
// Com uma janela (dialog) aberta as abas somem, senão ficariam por cima dela.
let modalOpen = 0;
let lastViews = '';
function syncViews() {
  if (!state) return;
  const rects = {};
  if (!modalOpen) {
    for (const el of document.querySelectorAll('[data-view]')) {
      const r = el.getBoundingClientRect();
      // a borda do cartão fica visível: a aba entra 1px para dentro
      rects[el.dataset.view] = { x: r.left, y: r.top, w: r.width, h: r.height, kind: el.dataset.kind };
    }
  }
  const sel = state.selected;
  const key = `${sel.page}:${sel.id}:${state.settings.layout}:${state.settings.focusId}|${JSON.stringify(rects)}`;
  if (key === lastViews) return;
  lastViews = key;
  api.call('views', rects);
}
new ResizeObserver(() => syncViews()).observe(document.querySelector('#stage'));
window.addEventListener('resize', () => requestAnimationFrame(syncViews));

// Abre uma janela (dialog) escondendo as abas do jogo enquanto ela estiver aberta.
function showModal(dlg) {
  modalOpen++;
  syncViews();
  dlg.addEventListener('close', () => {
    modalOpen--;
    syncViews();
  });
  dlg.showModal();
}

// ---------- caixa de texto (prompt não existe no Electron) ----------
function ask(title, value = '', hint = '') {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `<form method="dialog"><h1>${esc(title)}</h1>${hint ? `<p class="faint">${esc(hint)}</p>` : ''}<input type="text" maxlength="30" value="${esc(value)}" />
      <div class="actions"><button class="btn ghost" value="">Cancelar</button><button class="btn primary" value="ok">OK</button></div></form>`;
    document.body.append(dlg);
    const input = dlg.querySelector('input');
    dlg.addEventListener('close', () => {
      resolve(dlg.returnValue === 'ok' ? input.value.trim() : null);
      dlg.remove();
    });
    showModal(dlg);
    input.select();
  });
}

// ---------- trazer o login do navegador normal ----------
// Favorito "Copiar sessão": no site do jogo, copia só as chaves de login daquele jogo (lista em main.js).
function bookmarklet() {
  const keys = {};
  for (const g of state.presets ?? []) {
    if (!g.login) continue;
    keys[new URL(g.url).hostname.replace(/^www\./, '')] = g.login;
  }
  return (
    `javascript:(()=>{const K=${JSON.stringify(keys)};const h=location.hostname.replace(/^www\\./,'');const k=K[h];` +
    "if(!k){alert('Abra o site do jogo primeiro ('+Object.keys(K).join(' ou ')+').');return}" +
    'const it={};for(const x of k){const v=localStorage.getItem(x);if(v!==null)it[x]=v}' +
    "if(!it[k[0]]){alert('Entre no jogo primeiro.');return}" +
    'const s=JSON.stringify({site:h,items:it});' +
    "const ok=()=>alert('Login copiado! Feche esta aba SEM clicar em Sair e cole no IdleHub.');" +
    "navigator.clipboard.writeText(s).then(ok,()=>prompt('Copie o texto abaixo (Ctrl+C):',s))})()"
  );
}

// ---------- escolher o jogo (nova conta ou trocar o site de uma conta) ----------
function gameDialog({ title, name = null, url = null, okLabel = 'Adicionar' }) {
  return new Promise((resolve) => {
    const presets = state.presets ?? [];
    const host = (u) => {
      try {
        return new URL(u).hostname.replace(/^www\./, '');
      } catch {
        return '';
      }
    };
    let pick = url ? presets.find((g) => host(g.url) === host(url))?.id ?? 'other' : presets[0]?.id ?? 'other';
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `<form method="dialog"><h1>${esc(title)}</h1>
      ${name !== null ? `<label class="f" for="g-name">Apelido</label><input id="g-name" type="text" maxlength="30" value="${esc(name)}" />
        <div class="hint">Para você reconhecer a conta. Dá para mudar depois.</div>` : ''}
      <label class="f">Jogo</label>
      <div class="games" role="group" aria-label="Jogo">${presets
        .map((g) => `<button type="button" data-pick="${esc(g.id)}"><span>${esc(g.label)}</span><small>${esc(host(g.url))}</small></button>`)
        .join('')}<button type="button" data-pick="other"><span>Outro site</span><small>cole o endereço</small></button></div>
      <div data-other><label class="f" for="g-url">Endereço do jogo</label><input id="g-url" type="url" placeholder="https://…" value="${esc(url && pick === 'other' ? url : '')}" />
        <div class="hint">Funciona com qualquer jogo de navegador. O painel de farm (gold/h, drops) só existe para o pokeidle.io.</div></div>
      <div class="hint" data-msg style="color:var(--bad)"></div>
      <div class="actions"><button type="button" class="btn" data-cancel>Cancelar</button><button class="btn primary" value="ok">${esc(okLabel)}</button></div></form>`;
    document.body.append(dlg);
    const other = dlg.querySelector('[data-other]');
    const paint = () => {
      for (const b of dlg.querySelectorAll('[data-pick]')) b.setAttribute('aria-pressed', String(b.dataset.pick === pick));
      other.hidden = pick !== 'other';
    };
    paint();
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (!b) return;
      pick = b.dataset.pick;
      paint();
      if (pick === 'other') dlg.querySelector('#g-url').focus();
    });
    dlg.querySelector('form').addEventListener('submit', (e) => {
      if (e.submitter?.value !== 'ok' || pick !== 'other') return;
      if (!/^(https:\/\/)?[^\s/]+\.[^\s]+$/i.test(dlg.querySelector('#g-url').value.trim())) {
        e.preventDefault();
        dlg.querySelector('[data-msg]').textContent = 'Cole o endereço do jogo, por exemplo https://ultimatepokeidle.com';
      }
    });
    dlg.addEventListener('close', () => {
      if (dlg.returnValue !== 'ok') resolve(null);
      else {
        const chosen = pick === 'other' ? dlg.querySelector('#g-url').value.trim() : presets.find((g) => g.id === pick)?.url;
        resolve({ name: name !== null ? dlg.querySelector('#g-name').value.trim() : null, url: chosen });
      }
      dlg.remove();
    });
    showModal(dlg);
    dlg.querySelector('#g-name')?.select();
  });
}

let googleOpen = false;
// Trazer o login feito no Brave: serve para Google (que bloqueia apps) e para quando a verificação
// "sou humano" do site falha dentro do IdleHub. Você passa pela verificação no Brave, como sempre.
async function googleDialog(id) {
  if (googleOpen) return;
  const acc = state?.accounts.find((a) => a.id === id);
  if (!acc) return;
  if (!acc.game.login) {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `<form method="dialog"><h1>Login · ${esc(acc.name)}</h1>
      <p>Para o <b>${esc(acc.game.label)}</b> o IdleHub ainda não sabe trazer o login do navegador. Entre pela própria tela do jogo; o login fica salvo só nesta conta.</p>
      <div class="actions"><button class="btn primary" value="ok">Entendi</button></div></form>`;
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    showModal(dlg);
    return;
  }
  googleOpen = true;
  const site = acc.game.host;
  const dlg = document.createElement('dialog');
  dlg.style.width = 'min(660px, 94vw)';
  dlg.innerHTML = `
    <h1>Entrar pelo navegador · ${esc(acc.name)}</h1>
    <p class="faint">Use quando o login não funciona aqui dentro (Google, ou a verificação “sou humano” falha). Você entra no Brave e traz o login para cá.</p>
    <div class="banner info">${ic('info')}<div class="grow"><b>Só uma vez:</b> <button class="btn sm" data-g="bm">Copiar favorito</button> → no Brave, <b>Ctrl+Shift+B</b>,
      botão direito na barra de favoritos → <b>Adicionar página…</b> → nome <b>Copiar sessão</b>, em URL cole com <b>Ctrl+V</b> → Salvar.
      <br><small>Já tinha o favorito do pokeidle? Troque a URL dele por este novo: ele funciona nos dois jogos.</small></div></div>
    <ol>
      <li>No Brave, <b>Ctrl+Shift+N</b> (janela privada) e entre em <b>${esc(site)}</b> <button class="btn sm" data-g="open">Abrir</button> com o login de <b>${esc(acc.name)}</b>. A verificação você faz lá, normalmente.</li>
      <li>Com o jogo aberto e logado, clique no favorito <b>Copiar sessão</b>.</li>
      <li><b>Feche a janela privada no X</b> (não clique em Sair no jogo, senão o login para de valer).</li>
      <li>Cole aqui embaixo com <b>Ctrl+V</b> e clique em <b>Usar este login</b>.</li>
    </ol>
    <textarea rows="3" placeholder='{"site":"${esc(site)}","items":{…}}'></textarea>
    <div class="faint" data-g="msg" style="min-height:20px;margin-top:6px"></div>
    <div class="actions"><button class="btn" data-g="close">Fechar</button><button class="btn primary" data-g="save">Usar este login</button></div>`;
  document.body.append(dlg);
  const msg = dlg.querySelector('[data-g=msg]');
  dlg.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.g === 'bm') {
      await navigator.clipboard.writeText(bookmarklet());
      msg.textContent = 'Favorito copiado. Cole no campo URL de um favorito novo no Brave.';
    } else if (b.dataset.g === 'open') {
      await api.call('openGameExternal', id);
    } else if (b.dataset.g === 'close') {
      dlg.close();
    } else if (b.dataset.g === 'save') {
      msg.textContent = 'Gravando…';
      try {
        const nick = await api.call('importSession', id, dlg.querySelector('textarea').value);
        dlg.close();
        toast(`${acc.name} agora entra como ${nick}`);
      } catch (err) {
        msg.textContent = err.message.replace(/^Error invoking remote method 'call': (Error: )?/, '');
      }
    }
  });
  dlg.addEventListener('close', () => {
    googleOpen = false;
    dlg.remove();
  });
  showModal(dlg);
}
api.onGoogleLogin((id) => googleDialog(id));

// ---------- eventos ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, [data-card]');
  if (!t || t.closest('dialog') || t.disabled) return;
  const sel = state?.selected;
  const d = t.dataset;
  try {
    if (d.nav) await api.call('select', null, d.nav);
    else if (d.layout) await api.call('layout', d.layout);
    else if (t.id === 'reportBtn') await api.call('report');
    else if (t.id === 'miniBtn') await api.call('settings', { sidebarMini: !state.settings.sidebarMini });
    else if (t.id === 'themeBtn') await api.call('settings', { theme: state.theme === 'dark' ? 'light' : 'dark' });
    else if (t.id === 'add' || d.act === 'add') {
      const got = await gameDialog({ title: 'Nova conta', name: `Conta ${state.accounts.length + 1}` });
      if (got) await api.call('add', got.name, got.url);
    } else if (d.sel) await api.call('select', d.sel, d.page);
    else if (d.card) await api.call('select', d.card, 'panel');
    else if (d.hide) {
      await api.call('hide', d.hide, d.v === '1');
      if (d.v === '1') toast('Escondida: continua rodando. Para voltar, clique no nome dela no topo da grade.');
    } else if (d.freeze) await api.call('freeze', d.freeze, d.v === '1');
    else if (d.pause) await api.call('pause', d.pause);
    else if (d.freezeall) await api.call('freezeAll', d.freezeall === '1');
    else if (d.focus) {
      await api.call('focusOn', d.focus);
      if (sel?.page === 'panel') toast('Esta conta fica grande no layout Foco');
    } else if (d.cap) {
      if (!openCaptures.delete(d.cap)) openCaptures.add(d.cap);
      render();
      document.querySelector(`[data-cap="${d.cap}"]`)?.focus();
    } else if (d.activity) {
      activityFilter = d.activity;
      render();
    } else if (d.rmext) {
      await api.call('removeExtension', d.rmext);
      toast('Extensão removida');
    } else if (d.act === 'test') await api.call('testNotify');
    else if (d.act === 'addext') {
      const name = await api.call('addExtension');
      if (name) toast(`Extensão “${name}” adicionada`);
    } else if (d.act === 'exportaccs') {
      const r = await api.call('exportAccounts');
      if (r) toast(`${r.total} conta(s) salvas (${r.withLogin} com login). Leve o arquivo por pendrive e apague depois.`);
    } else if (d.act === 'importaccs') {
      const r = await api.call('importAccounts');
      if (r) toast(r.added.length ? `Trouxe ${r.added.length} conta(s): ${r.added.join(', ')}${r.skipped.length ? ` · puladas: ${r.skipped.join(', ')}` : ''}` : `Nenhuma conta nova${r.skipped.length ? ` · puladas: ${r.skipped.join(', ')}` : ''}`);
    } else if (d.mode && sel?.id) await api.call('mode', sel.id, d.mode);
    else if (d.act && sel?.id) {
      const id = sel.id;
      const acc = state.accounts.find((a) => a.id === id);
      switch (d.act) {
        case 'retry': await api.call('retry', id); break;
        case 'pause': await api.call('pause', id); break;
        case 'mute': await api.call('mute', id); break;
        case 'zoom-': await api.call('zoom', id, -0.1); break;
        case 'zoom+': await api.call('zoom', id, 0.1); break;
        case 'reset': await api.call('resetSession', id); toast('Sessão zerada'); break;
        case 'up': await api.call('move', id, -1); break;
        case 'down': await api.call('move', id, 1); break;
        case 'google': googleDialog(id); break;
        case 'record': {
          const on = !acc?.recording;
          await api.call('record', id, on);
          toast(on ? 'Gravando: jogue normalmente, cada clique fica anotado' : 'Gravação salva');
          break;
        }
        case 'recordings': await api.call('openRecordings'); break;
        case 'setgame': {
          const got = await gameDialog({ title: `Trocar jogo · ${acc?.name}`, url: acc?.game.url, okLabel: 'Trocar' });
          if (got && got.url !== acc?.game.url) {
            await api.call('setGame', id, got.url);
            toast('Jogo trocado');
          }
          break;
        }
        case 'rename': {
          const name = await ask('Renomear conta', acc?.name);
          if (name) await api.call('rename', id, name);
          break;
        }
        case 'remove': {
          const name = await ask('Remover conta', '', `Para confirmar, digite o nome: ${acc?.name}. O login desta conta será apagado.`);
          if (name && name === acc?.name) await api.call('remove', id);
          break;
        }
        default: break;
      }
    }
  } catch (err) {
    console.error(err);
    alert(err.message.replace(/^Error invoking remote method 'call': (Error: )?/, ''));
  }
});

document.addEventListener('keydown', (e) => {
  // Ctrl+B: recolhe / abre a barra lateral
  if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b' && state) {
    e.preventDefault();
    api.call('settings', { sidebarMini: !state.settings.sidebarMini });
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-card]')) {
    e.preventDefault();
    e.target.click();
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  const d = t.dataset;
  let saved = true;
  if (d.notify) await api.call('settings', { notify: { [d.notify]: t.checked } });
  else if (d.setting) await api.call('settings', { [d.setting]: t.checked });
  else if ('reload' in d) await api.call('settings', { reloadEveryMin: Number(t.value) });
  else if ('ram' in d) await api.call('settings', { ramReloadMb: Number(t.value) });
  else if ('retake' in d) await api.call('settings', { autoRetakeMin: Number(t.value) });
  else if ('theme' in d && t.tagName === 'SELECT') await api.call('settings', { theme: t.value });
  else if ('skin' in d && t.tagName === 'SELECT') await api.call('settings', { skin: t.value });
  else if (d.gamemode) await api.call('gameMode', d.gamemode, t.value || null);
  else if (d.ultauto) await api.call('ultAuto', d.acc, d.ultauto, t.checked);
  else if (d.autopasse !== undefined) await api.call('autoPasse', d.acc, t.checked);
  else if (d.restock) await api.call('restock', d.acc, d.restock, t.checked);
  else if (d.goal) {
    await api.call('goal', d.goal, d.acc, t.checked);
    saved = false;
  } else if ('historyfilter' in d) {
    historyFilter = t.value;
    saved = false;
    render();
  } else saved = false;
  if (saved) toast('Salvo');
});

// ---------- passo a passo da primeira abertura ----------
// Ideia do Stonkshub (ui/tutorial.js, AGPL-3.0), refeita: aqui dá para pular.
const TUTORIAL = [
  ['emblem', 'Bem-vindo!', 'Este hub abre várias contas de jogos idle lado a lado, cada uma com o seu login separado.'],
  ['plus', 'Adicione uma conta', 'Clique em <b>+</b> na barra da esquerda, escolha o jogo e faça o login na tela que abrir.'],
  ['window', 'Grade e foco', 'Em <b>Grade</b> você vê todas as contas juntas. Dê dois cliques numa delas para deixá-la grande.'],
  ['chart', 'Painel da conta', 'Clique no nome da conta para ver gold por hora, XP, drops raros, capturas e o tempo até o próximo nível.'],
  ['bell', 'Avisos', 'Shiny, drop raro, conta caída e estoque baixo viram notificação. Escolha quais em <b>Ajustes</b>.'],
  ['gauge', 'Deixe leve', 'Congele ou esconda contas que não precisa ver: elas continuam farmando e gastam menos CPU.'],
];
let tutorialOpen = false;
function showTutorial() {
  if (tutorialOpen) return;
  tutorialOpen = true;
  let i = 0;
  const dlg = document.createElement('dialog');
  dlg.className = 'tutorial';
  const draw = () => {
    const [icon, title, text] = TUTORIAL[i];
    const last = i === TUTORIAL.length - 1;
    dlg.innerHTML = `<form method="dialog"><div class="tut-ic">${ic(icon, 'i-lg')}</div><h1>${esc(title)}</h1><p>${text}</p>
      <div class="tut-dots">${TUTORIAL.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="actions"><button class="btn ghost" value="skip">Pular</button>${i ? '<button class="btn" value="back" type="button" data-tut="back">Voltar</button>' : ''}
      <button class="btn primary" type="button" data-tut="next">${last ? 'Começar' : 'Próximo'}</button></div></form>`;
  };
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tut]');
    if (!b) return;
    if (b.dataset.tut === 'back') i = Math.max(0, i - 1);
    else if (i === TUTORIAL.length - 1) return dlg.close();
    else i++;
    draw();
  });
  dlg.addEventListener('close', () => {
    api.call('settings', { tutorialDone: true });
    dlg.remove();
  });
  draw();
  document.body.append(dlg);
  showModal(dlg);
}

api.onState((s) => {
  state = s;
  render();
});
api.call('state').then((s) => {
  state = s;
  render();
  if (!s.settings.tutorialDone && !s.accounts.length) showTutorial();
});
