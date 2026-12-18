'use strict';
// Vigia das contas do pokeidle.io: lê a tela (estado da conta, evento, hunt, voto), lê o ranking da extensão /hunt,
// recarrega a conta quando a caça para e, se você ligar, volta sozinha quando a conta é aberta em outro lugar.
//
// Partes adaptadas do Stonkshub (github.com/itsSupervisor/Stonkshub, AGPL-3.0): leitura da tela (leitor.js),
// ranking e bônus da /hunt (acoes-jogo.js) e lista de rastreadores (ajustes.js).
//
// O que roda na página:
// - SCREEN_SCRIPT e RETAKE_SCRIPT: mundo isolado (o jogo não enxerga o script). Só lê a tela; o RETAKE clica no
//   botão "Jogar aqui" do próprio jogo.
// - HUNT_SCRIPT: mundo principal, porque é lá que a extensão /hunt guarda o estado dela (window.__pokeidleHunt).
//   Só lê: não troca nenhuma função da página e não fala com o servidor do jogo.

const MIN = 60_000;
const SCREEN_EVERY = 30_000;
const HUNT_EVERY = 10 * MIN;
const STALL_MS = 10 * MIN; // sem o gold subir por 10 min = caça parada
const STALL_TRIES = 3; // recarregamentos seguidos antes de só avisar
const RETAKE_LIMIT = 3; // no máximo 3 voltas por hora (se tomarem de novo, para)
const WORLD = 4747;

// ---------- rastreadores (anúncios e estatística de sites) ----------
const TRACKER_HOSTS = ['google-analytics.com', 'googletagmanager.com', 'doubleclick.net', 'googlesyndication.com', 'hotjar.com', 'clarity.ms', 'segment.io', 'analytics.tiktok.com'];
// Filtro do Electron: só pedidos para esses sites passam pelo nosso teste (o resto nem é olhado).
const TRACKER_FILTER = [
  ...TRACKER_HOSTS.flatMap((h) => [`*://${h}/*`, `*://*.${h}/*`]),
  '*://*.facebook.com/tr*',
  '*://connect.facebook.net/*',
];
function isTracker(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase();
  if (TRACKER_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true;
  // Pixel do Facebook: só o /tr e o script de eventos. Um login com Facebook continua funcionando.
  if (/(^|\.)facebook\.com$/.test(host) && /^\/tr\/?$/.test(u.pathname)) return true;
  if (host === 'connect.facebook.net' && /\/fbevents\.js$|\/signals\//.test(u.pathname)) return true;
  return false;
}

// ---------- leitura da tela (mundo isolado) ----------
const SCREEN_SCRIPT = `(() => {
  const $ = (s) => document.querySelector(s);
  const chat = $('#p-chat'); // qualquer jogador escreve no chat: nunca serve de fonte
  const vis = (el) => !!el && (el.checkVisibility ? el.checkVisibility() : el.offsetParent !== null);
  const textOf = (el) => {
    if (!el || el === chat || !vis(el)) return '';
    if (!chat || !el.contains(chat)) return el.innerText || '';
    return [...el.children].map(textOf).filter(Boolean).join('\\n');
  };
  const text = document.body ? textOf(document.body) : '';
  const button = (re) => [...document.querySelectorAll('button')].some((b) => (!chat || !chat.contains(b)) && b.offsetParent !== null && re.test((b.innerText || '').trim()));
  let state = 'desconhecido';
  if (/Conta aberta em outro lugar/i.test(text) && button(/^Jogar aqui$/i)) state = 'outra-sessao';
  else if (button(/^Recarregar agora$/i)) state = 'desconectado';
  else if (/Atualizamos nossos Termos/i.test(text) && button(/^Aceitar$/i)) state = 'termos';
  else if (button(/^Logar$/i) || (button(/^Entrar$/i) && /senha/i.test(text))) state = 'login';
  else if (vis($('#p-treinador')) || /MODO (ULTRA )?ECONOMIA/i.test(text) || $('#eco-onde')) state = 'jogando';
  let event = null;
  if (vis($('#evento-faixa'))) {
    const desc = (($('#evento-texto') || {}).textContent || '').replace(/^[^A-Za-zÀ-ú+]*EVENTO!\\s*/i, '').replace(/\\s+/g, ' ').trim();
    const t = (($('#evento-tempo') || {}).textContent || '').match(/(\\d{1,3}):(\\d{2}):(\\d{2})/);
    const xp = desc.match(/\\+(\\d+)\\s*%\\s*XP/i);
    const farm = desc.match(/\\+(\\d+)\\s*%\\s*farm/i);
    event = { text: desc.slice(0, 80), xp: xp ? Number(xp[1]) : 0, farm: farm ? Number(farm[1]) : 0, leftSec: t ? Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3]) : null };
  }
  const has = (s, c) => !!($(s) && $(s).classList.contains(c));
  const hunt = (($('#eco-onde') || {}).textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60) || null;
  return { state, event, hunt, vote: has('#btn-votar', 'tem-voto'), pass: has('#btn-passe', 'tem-premio') };
})()`;

// Clica em "Jogar aqui" (botão do próprio jogo, fora do chat). Devolve true se clicou.
const RETAKE_SCRIPT = `(() => {
  const chat = document.querySelector('#p-chat');
  const b = [...document.querySelectorAll('button')].find((el) => (!chat || !chat.contains(el)) && el.offsetParent !== null && (el.innerText || '').trim() === 'Jogar aqui');
  if (!b) return false;
  b.click();
  return true;
})()`;

// ---------- ranking e bônus da extensão /hunt (mundo principal, só leitura) ----------
const HUNT_SCRIPT = `(async () => {
  const P = window.__pokeidleHunt;
  if (!P || !P.calculo || !P.engine || !P.carregarJogo) return { ok: false, why: 'sem-hunt' };
  try {
    if (!P.calculo.pronto()) return { ok: false, why: 'lendo' };
    const jogo = await P.carregarJogo();
    const pk = P.calculo.pkAtivo();
    const tela = P.calculo.opcoes() || {};
    const r = P.engine.analisar(pk, P.calculo.contexto(jogo, pk), { ordem: 'xp', soLiberadas: true, comPocao: true, tipoDoDia: tela.tipoDoDia ?? null });
    const rows = (r.linhas || []).filter((l) => l.liberada && !l.inviavel).map((l) => ({
      slug: String(l.slug || ''), name: String(l.nome || '').slice(0, 40), region: String(l.regiao || ''),
      xpH: Math.round(l.xpTreinadorH || 0), goldH: Math.round(l.ouroH || 0), shinyH: Number(l.shinyH) || 0,
    }));
    const eu = P.calculo.eu ? P.calculo.eu() : null;
    const now = Date.now();
    const shop = (eu && eu.loja && eu.loja.boosts) || {};
    const boosts = [];
    if (now < (shop.shiny || 0)) boosts.push({ name: 'Shiny Boost', until: shop.shiny });
    if (now < (shop.captura || 0)) boosts.push({ name: 'Capture Boost', until: shop.captura });
    return {
      ok: true,
      mon: pk ? { name: String(pk.nome || '').slice(0, 30), level: Number(pk.level) || null } : null,
      bonusXp: r.bonusXp ? Number(r.bonusXp.treinador) || null : null,
      boosts,
      rows: rows.slice(0, 400),
    };
  } catch (e) {
    return { ok: false, why: String((e && e.message) || e).slice(0, 120) };
  }
})()`;

// Melhores hunts para mostrar: até 3 por XP, a melhor por gold e a melhor por shiny (Outland não tem shiny).
function rankHunts(rows, current) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const best = (list, key) => list.reduce((m, l) => (!m || l[key] > m[key] ? l : m), null);
  const out = [];
  const add = (row, tag) => {
    if (!row) return;
    const have = out.find((o) => o.slug === row.slug);
    if (have) have.tags.push(tag);
    else out.push({ ...row, tags: [tag], current: !!current && row.slug === current });
  };
  [...rows].sort((a, b) => b.xpH - a.xpH).slice(0, 3).forEach((r, i) => add(r, i === 0 ? 'melhor XP' : null));
  add(best(rows, 'goldH'), 'melhor gold');
  add(best(rows.filter((r) => r.region !== 'outland' && r.shinyH > 0), 'shinyH'), 'melhor shiny');
  for (const o of out) o.tags = o.tags.filter(Boolean);
  return out;
}

// Tempo até o próximo nível (em ms), pelo XP que falta e o XP por hora da sessão.
function levelEta(profile, xpPerHour) {
  const need = Number(profile?.xpProximo);
  const have = Number(profile?.xpNivel ?? 0);
  if (!Number.isFinite(need) || need <= 0 || !(xpPerHour > 0)) return null;
  return (Math.max(0, need - have) / xpPerHour) * 3600_000;
}

// Pode voltar sozinho agora? Até RETAKE_LIMIT voltas na última hora.
function canRetake(history, now) {
  return (history ?? []).filter((t) => now - t < 60 * MIN).length < RETAKE_LIMIT;
}

// Compara versões "1.2.3": a é mais nova que b?
function newerVersion(a, b) {
  const p = (v) => String(v ?? '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

const STATE_TEXT = {
  'outra-sessao': 'Esta conta foi aberta em outro lugar (outro PC, Brave ou celular).',
  desconectado: 'O jogo pediu para recarregar a página.',
  termos: 'O pokeidle.io atualizou os Termos. Abra o jogo e clique em Aceitar.',
  login: 'A conta saiu do login. Entre de novo no jogo.',
};

class GameWatch {
  // deps: { accounts(), runtime(acc), wc(acc), isPokeidle(acc), settings(), reload(acc, why), event(acc, text), notify(acc, text), diag(acc, text) }
  constructor(deps) {
    this.d = deps;
    this.timer = setInterval(() => this.tick().catch(() => {}), SCREEN_EVERY);
  }

  stop() {
    clearInterval(this.timer);
  }

  async tick(now = Date.now()) {
    for (const acc of this.d.accounts()) {
      if (!this.d.isPokeidle(acc) || acc.mode !== 'browser') continue;
      const r = this.d.runtime(acc);
      const wc = this.d.wc(acc);
      if (r.paused || !wc || wc.isDestroyed() || !r.pageLoaded || r.recordWanted) continue;
      r.watch ??= { state: null, event: null, hunt: null, vote: false, retakes: [], retakeAt: null, stall: { gold: null, at: now, tries: 0 }, huntInfo: null, huntAt: 0 };
      await this.screen(acc, r, wc, now);
      this.stall(acc, r, now);
      if (this.d.settings().readHunt && now - r.watch.huntAt >= HUNT_EVERY && r.watch.state === 'jogando') await this.hunt(acc, r, wc, now);
    }
  }

  async screen(acc, r, wc, now) {
    const w = r.watch;
    const s = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: SCREEN_SCRIPT }], false).catch(() => null);
    if (!s || typeof s !== 'object') return;
    const before = w.state;
    w.state = String(s.state);
    w.hunt = s.hunt ?? null;
    w.vote = !!s.vote;
    // Evento: avisa uma vez quando começa.
    const ev = s.event && typeof s.event === 'object' ? { ...s.event, endsAt: s.event.leftSec != null ? now + s.event.leftSec * 1000 : null } : null;
    if (ev && !w.event) this.d.event(acc, `Evento começou: ${ev.text}${ev.leftSec != null ? `, por ${Math.round(ev.leftSec / 3600)} h` : ''}.`);
    w.event = ev;

    if (w.state !== before) {
      this.d.diag(acc, `tela do jogo: ${w.state}`);
      if (STATE_TEXT[w.state] && w.state !== 'desconectado') this.d.notify(acc, STATE_TEXT[w.state]);
      if (w.state !== 'outra-sessao') w.retakeAt = null;
    }
    if (w.state === 'desconectado') {
      // O próprio jogo pede para recarregar: recarregamos a aba (o mesmo que o botão faz).
      if (now - (w.reloadedAt ?? 0) > 2 * MIN) {
        w.reloadedAt = now;
        this.d.reload(acc, 'o jogo pediu para recarregar');
      }
      return;
    }
    if (w.state === 'outra-sessao') {
      const mins = Number(this.d.settings().autoRetakeMin) || 0;
      if (!mins) return;
      if (!canRetake(w.retakes, now)) {
        if (!w.retakeStopped) {
          w.retakeStopped = true;
          this.d.notify(acc, `Tomaram a conta ${RETAKE_LIMIT} vezes em 1 hora. Parei de voltar sozinho; volte pelo jogo quando quiser.`);
        }
        w.retakeAt = null;
        return;
      }
      w.retakeStopped = false;
      w.retakeAt ??= now + mins * MIN;
      if (now < w.retakeAt) return;
      const ok = await wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: RETAKE_SCRIPT }], false).catch(() => false);
      w.retakeAt = null;
      if (ok === true) {
        w.retakes = [...w.retakes.filter((t) => now - t < 60 * MIN), now];
        this.d.event(acc, `Voltei para esta conta ("Jogar aqui"), ${w.retakes.length} de ${RETAKE_LIMIT} nesta hora.`);
      }
    }
  }

  // Caça parada: conectado e jogando, mas o gold não muda há 10 min (fora do Centro Pokémon).
  stall(acc, r, now) {
    const st = r.watch.stall;
    const gold = r.stats?.profile?.gold ?? null;
    const inCenter = !!r.stats?.place?.inCenter;
    if (!this.d.settings().stallReload || !r.gameOnline || !r.stats?.ready || r.watch.state !== 'jogando' || inCenter || gold === null) {
      st.gold = gold;
      st.at = now;
      return;
    }
    if (gold !== st.gold) {
      if (st.tries) this.d.diag(acc, 'caça voltou (gold subindo de novo)');
      st.gold = gold;
      st.at = now;
      st.tries = 0;
      return;
    }
    if (now - st.at < STALL_MS) return;
    st.at = now;
    if (st.tries >= STALL_TRIES) return; // já avisou: espera o gold mudar
    st.tries += 1;
    if (st.tries >= STALL_TRIES) this.d.notify(acc, `O gold não sobe há ${STALL_MS / MIN} min, nem depois de recarregar ${STALL_TRIES - 1} vezes. Confira a conta.`);
    else this.d.reload(acc, `gold parado há ${STALL_MS / MIN} min`);
  }

  async hunt(acc, r, wc, now) {
    r.watch.huntAt = now;
    const res = await wc.executeJavaScript(HUNT_SCRIPT).catch(() => null);
    if (!res || typeof res !== 'object') return;
    if (!res.ok) {
      r.watch.huntInfo = res.why === 'sem-hunt' ? null : r.watch.huntInfo;
      return;
    }
    r.watch.huntInfo = {
      at: now,
      mon: res.mon ?? null,
      bonusXp: res.bonusXp ?? null,
      boosts: Array.isArray(res.boosts) ? res.boosts.slice(0, 4) : [],
      best: rankHunts(res.rows, r.stats?.place?.huntSlug ?? null),
    };
  }

  // Para o painel.
  view(r) {
    const w = r.watch;
    if (!w) return null;
    return {
      state: w.state,
      stateText: STATE_TEXT[w.state] ?? null,
      event: w.event,
      hunt: w.hunt,
      vote: w.vote,
      retakeAt: w.retakeAt,
      retakes: w.retakes.length,
      stallTries: w.stall.tries,
      huntInfo: w.huntInfo,
    };
  }
}

module.exports = { GameWatch, isTracker, TRACKER_FILTER, rankHunts, levelEta, canRetake, newerVersion, RETAKE_LIMIT };
