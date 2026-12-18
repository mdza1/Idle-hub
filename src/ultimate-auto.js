'use strict';
// Automação básica do Ultimate PokeIdle (aprendida da gravação de 09/12):
//  1. Se a aba recarregar e cair na tela inicial, clica em JOGAR AGORA.
//  2. Logo depois de entrar no jogo, se o AUTO HUNT estiver desligado, liga.
// Só age nos primeiros minutos depois de a página carregar ou de entrar no jogo, para não brigar
// com você: se você desligar o Auto Hunt depois disso, ele fica desligado.
// Os cliques são de mouse de verdade (sendInputEvent), no centro do botão.

const fs = require('node:fs');
const path = require('node:path');

const WORLD = 1718;
const EVERY_MS = 8_000;
const ARM_MS = 4 * 60_000; // janela em que ele pode ligar o Auto Hunt depois de entrar
const PLAY_GAP_MS = 30_000;
const HUNT_GAP_MS = 45_000;
// Fim de semana de 13-14/12: o servidor caiu às 01:40, voltou às 02:15, o PokeHub entrou e clicou UMA vez no Auto Hunt,
// o clique não pegou e a conta ficou parada até de manhã (o servidor dizia "caça ativa=false").
// Agora: até 3 cliques por entrada (45 s entre eles, só se a tela disser com certeza que está desligado) e,
// se mesmo assim ficar desligado 10 min sem caçar, recarrega o jogo e tenta de novo.
const HUNT_TRIES = 3;
const HUNT_FAIL_RELOAD_MS = 10 * 60_000;
// Sem encontro novo na tela por esse tempo = caça travada (normal: 1 encontro a cada ~5-20 s).
const PROGRESS_STALL_MS = 90_000;
// 18/12: ao reabrir, o servidor dizia "caça ativa=true", mas a tela ainda mostrava o Auto Hunt desligado (ainda carregando).
// O clique DESLIGOU a caça. Agora, antes de clicar: espera a tela assentar, abre o Navegador de caça para ver se há
// encontros novos, e não clica se o servidor acabou de dizer que a caça está ativa ou se os encontros estão subindo.
const SETTLE_MS = 20_000;
const MOVING_MS = 60_000;

// Lê a tela: em que parte do jogo está e se o Auto Hunt está ligado.
const LOOK = `(() => {
  const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden'; };
  const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const PLAY = /^(jogar agora|continuar jornada|jogar)$/i;
  const play = [document.getElementById('dsh-play4'), document.getElementById('dsh-play'), ...document.querySelectorAll('button, a')]
    .find((b) => b && vis(b) && PLAY.test((b.innerText || '').trim()));
  if (play) return { screen: 'home', at: center(play) };
  const label = (e) => [e.getAttribute('aria-label'), e.getAttribute('title'), e.innerText].filter(Boolean).join(' ').replace(/\\s+/g, ' ');
  // interruptor antigo (.h3a-pilula) ou o novo botão "Auto Hunt desligado · toque para ligar"
  const pill = [...document.querySelectorAll('.h3a-pilula')].find(vis)
    || [...document.querySelectorAll('button, [role=button], [role=switch]')].find((b) => vis(b) && /auto ?hunt/i.test(label(b)));
  if (!pill) return { screen: document.getElementById('h3-root') ? 'game' : 'other', pill: false,
    seen: { w: innerWidth, h: innerHeight, vis: document.visibilityState, h3: !!document.getElementById('h3-root'), play: !!document.getElementById('dsh-play4'),
      buttons: [...document.querySelectorAll('button')].filter(vis).slice(0, 15).map((b) => (b.innerText || b.title || b.id || '').trim().slice(0, 30)),
      plays: ['dsh-play', 'dsh-play2', 'dsh-play4'].map((id) => { const e = document.getElementById(id); if (!e) return id + ':nao'; const r = e.getBoundingClientRect(); return id + ':' + Math.round(r.width) + 'x' + Math.round(r.height) + (getComputedStyle(e).display === 'none' ? ':none' : ''); }),
      body: (document.body.className || '').slice(0, 80), text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300) } };
  let on = null, how = '';
  const aria = (pill.getAttribute('aria-pressed') || pill.getAttribute('aria-checked') || '').toLowerCase();
  if (aria === 'true' || aria === 'false') { on = aria === 'true'; how = 'aria'; }
  const cb = pill.querySelector('input[type=checkbox]');
  if (on === null && cb) { on = cb.checked; how = 'checkbox'; }
  const said = label(pill);
  if (on === null && /auto ?hunt/i.test(said) && /desligad|toque para ligar/i.test(said)) { on = false; how = 'texto'; }
  else if (on === null && /auto ?hunt/i.test(said) && /\\b(ligado|ativo|ativado)\\b/i.test(said)) { on = true; how = 'texto'; }
  if (on === null) {
    // o interruptor fica verde quando ligado e cinza quando desligado
    on = false; how = 'cor';
    for (const e of [pill, ...pill.querySelectorAll('*')]) {
      if (/auto hunt/i.test(e.innerText || '') && e !== pill && e.children.length === 0) continue;
      const m = (getComputedStyle(e).backgroundColor || '').match(/\\d+/g);
      if (!m || (m[3] !== undefined && Number(m[3]) === 0)) continue;
      const [r, g, b] = m.map(Number);
      if (g > 110 && g > r + 40 && g > b + 15) { on = true; break; }
    }
  }
  // Progresso visível da caça (painel "Navegador de caça"): número de encontros e o último encontro.
  // Muda a cada batalha (~5–20 s); se o painel estiver fechado, fica null e vale só a regra dos lotes.
  const txt = (document.body.innerText || '').replace(/\\s+/g, ' ');
  // Aba RESUMO: "SESSÃO ... ENCONTROS 27" (sobe a cada encontro). Aba CAPTURAS: "ÚLTIMOS 5 ENCONTROS 5/5 ESCAPOU
  // PORYGON-Z · NV. 996 17:41" (o número fica parado em 5/5; o que muda é o primeiro da lista).
  // Aba REGISTRO: "REGISTRO 67 ENCONTROS" (sobe a cada encontro).
  const enc = txt.match(/sess[ãa]o.{0,40}?encontros (\\d[\\d.]*)/i) || txt.match(/registro.{0,40}?(\\d[\\d.]*) encontros/i);
  const last = txt.match(/[úu]ltimos? (?:\\d+ )?encontros? (?:\\d+\\/\\d+ )?(.{1,60}?\\d{1,2}:\\d{2})/i);
  const progress = enc || last ? (enc ? enc[1] : '') + '|' + (last ? last[1] : '') : null;
  return { screen: 'game', pill: true, on, how, progress, at: center(pill), html: pill.outerHTML.slice(0, 700) };
})()`;

// O JOGAR AGORA fica numa página interna (iframe) por cima do jogo. Procura e, se pedido, clica.
const FRAME_PLAY = (doClick) => `(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden'; };
  const PLAY = /^(jogar agora|continuar jornada|jogar)$/i;
  const b = [...document.querySelectorAll('button, a, [role=button]')].find((x) => vis(x) && PLAY.test((x.innerText || '').trim()));
  if (!b) return { found: false, w: innerWidth, h: innerHeight };
  if (${doClick ? 'true' : 'false'}) b.click();
  return { found: true, text: (b.innerText || '').trim(), id: b.id || null };
})()`;

// Acha um botão visível (seletor + texto/título opcionais) e devolve o centro dele.
const FIND = (sel, text, title) => `(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none'; };
  const tx = ${text ? `new RegExp(${JSON.stringify(text)}, 'i')` : 'null'};
  const ti = ${title ? `new RegExp(${JSON.stringify(title)}, 'i')` : 'null'};
  const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => vis(e)
    && (!tx || tx.test((e.innerText || '').replace(/\\s+/g, ' ').trim()))
    && (!ti || ti.test(e.getAttribute('title') || '')));
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 60),
    disabled: !!(el.disabled || el.getAttribute('aria-disabled') === 'true') };
})()`;

// Rotinas aprendidas da gravação de 10/12 (cada passo: o que procurar e clicar).
const DAILY = {
  open: ['.h3-tecla', null, 'recompensa di[aá]ria'],
  claim: ['.rds-daily-claim', 'resgatar'],
  close: ['.rds-close'],
};
const EXPEDITION = {
  ready: ['.h3-tecla', 'pronto', '^expedi'],
  claim: ['.uex-btn.is-claim', 'resgatar'],
  repeat: ['.uex-btn.is-primary', '^repetir'],
  close: ['.uex-x'],
};
// Navegador de caça (gravação de 10/12, 21:08): o botão do XP/h no topo abre o painel; depois a aba REGISTRO.
const PANEL = {
  open: ['button.h3-lcd', null, 'navegador de ca'],
  any: ['.h3a-app'],
  registro: ['.h3a-app', '^registro$'],
};
const DAILY_HOUR = 22;
const EXP_EVERY_MS = 3 * 3600_000 + 60_000; // 3h01
const EXP_RECHECK_MS = 10 * 60_000;
const STALL_MS = 40_000; // padrão; o main.js passa o tempo atual (40 s ou mais, se os lotes forem espaçados)
const RELOAD_GAP_MS = 3 * 60_000; // no máximo um recarregamento por caça parada a cada 3 min
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toLocaleDateString('sv-SE');

class UltimateAuto {
  // getOpts() → { enter, hunt }; log(text) → evento na lista da conta;
  // huntingNow() → true se chegou resultado de caça há pouco (o servidor confirma que está ligado)
  constructor(wc, getOpts, log, debugFile, huntingNow = () => false, statePath = null, stallMs = () => STALL_MS, serverActive = () => false) {
    this.wc = wc;
    this.serverActive = serverActive;
    this.enteredAt = 0;
    this.stallMs = stallMs;
    this.onSince = 0;
    this.statePath = statePath;
    this.state = {};
    try {
      if (statePath) this.state = JSON.parse(fs.readFileSync(statePath, 'utf8')) || {};
    } catch {
      this.state = {};
    }
    this.busy = false;
    this.otherSince = 0;
    this.lastReload = 0;
    this.huntingNow = huntingNow;
    this.getOpts = getOpts;
    this.log = log;
    this.debugFile = debugFile;
    this.armedUntil = Date.now() + ARM_MS * 2; // ao abrir o IdleHub
    this.lastPlay = 0;
    this.lastHunt = 0;
    this.lastScreen = null;
    this.dumped = false;
    this.huntClicks = 0;
    this.panelDone = false;
    this.onLoad = () => {
      this.armedUntil = Date.now() + ARM_MS * 2;
      this.huntClicks = 0;
      this.panelDone = false;
    };
    wc.on('did-finish-load', this.onLoad);
    this.timer = setInterval(() => this.tick().catch(() => {}), EVERY_MS);
  }

  async click(at) {
    const z = this.wc.getZoomFactor() || 1;
    const x = Math.round(at.x * z);
    const y = Math.round(at.y * z);
    this.wc.sendInputEvent({ type: 'mouseMove', x, y });
    this.wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    await new Promise((r) => setTimeout(r, 60));
    this.wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  }

  saveState() {
    if (this.statePath) fs.writeFile(this.statePath, JSON.stringify(this.state), () => {});
  }

  find(step) {
    return this.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: FIND(...step) }]).catch(() => null);
  }

  async waitFor(step, ms = 10_000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
      const at = await this.find(step);
      if (at) return at;
    }
    return null;
  }

  // Coleta a recompensa diária (todo dia a partir das 22:00, uma vez por dia).
  async runDaily() {
    const open = await this.find(DAILY.open);
    if (!open) return false;
    await this.click(open);
    const claim = await this.waitFor(DAILY.claim, 8000);
    if (claim && !claim.disabled) {
      await this.click(claim);
      await sleep(2500);
      this.log('Coletei a recompensa diária.');
    } else {
      this.log('Recompensa diária: já estava coletada hoje.');
    }
    const close = await this.waitFor(DAILY.close, 5000);
    if (close) await this.click(close);
    this.state.dailyDay = today();
    this.saveState();
    return true;
  }

  // Expedição: resgata e manda de novo (REPETIR), de 3h01 em 3h01.
  async runExpedition(now) {
    const ready = await this.find(EXPEDITION.ready);
    if (!ready) {
      this.state.expNext = now + EXP_RECHECK_MS;
      this.saveState();
      return false;
    }
    await this.click(ready);
    const claim = await this.waitFor(EXPEDITION.claim, 8000);
    if (claim) {
      await this.click(claim);
      await sleep(2000);
    }
    const again = await this.waitFor(EXPEDITION.repeat, 8000);
    if (again) {
      await this.click(again);
      await sleep(2500);
      this.state.expNext = Date.now() + EXP_EVERY_MS;
      this.log(`Resgatei a expedição e mandei de novo (${again.text}). Próxima conferência às ${new Date(this.state.expNext).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`);
    } else {
      this.state.expNext = Date.now() + EXP_RECHECK_MS;
      this.log(claim ? 'Resgatei a expedição, mas não achei o botão REPETIR.' : 'Abri a expedição, mas não achei o botão RESGATAR.');
    }
    const close = await this.waitFor(EXPEDITION.close, 4000);
    if (close) await this.click(close);
    this.saveState();
    return true;
  }

  // Abre o Navegador de caça na aba REGISTRO. Se o painel já estiver aberto, não mexe (você pode ter escolhido outra aba).
  async openPanel() {
    if (await this.find(PANEL.any)) return;
    const open = await this.find(PANEL.open);
    if (!open) return;
    await this.click(open);
    const tab = await this.waitFor(PANEL.registro, 6000);
    if (tab) {
      await this.click(tab);
      this.log('Abri o Navegador de caça na aba REGISTRO.');
    }
  }

  // Rotinas e checagem de caça parada; só com o jogo aberto e sem outra rotina rodando.
  async chores(s, opts, now) {
    if (s.screen === 'other') {
      this.otherSince ||= now;
      if (opts.enter && now - this.otherSince > 5 * 60_000 && now - this.lastReload > RELOAD_GAP_MS) {
        this.lastReload = now;
        this.otherSince = 0;
        this.log('O jogo ficou 5 minutos sem abrir; recarreguei a página.', 'down');
        this.wc.reload();
      }
      return;
    }
    this.otherSince = 0;
    if (s.screen !== 'game') {
      this.onSince = 0;
      return;
    }
    // Auto Hunt ligado mas sem resultado de caça há mais que o limite (40 s): a caça travou ou a conexão caiu.
    // Conta a partir do último lote, mas nunca antes de o Auto Hunt estar ligado esse tempo todo
    // (logo depois de entrar no jogo, o primeiro lote ainda não chegou).
    // Melhor sinal: o contador de encontros na tela. Se ele está visível, só ele decide (sem encontro novo
    // há PROGRESS_STALL_MS = travou). Sem ele, vale a regra dos lotes do servidor, que chegam a cada ~3-5 min.
    const seesProgress = now - (this.progressSeenAt ?? 0) < 30_000;
    if (s.on === true) {
      this.onSince ||= now;
      const limit = seesProgress ? PROGRESS_STALL_MS : this.stallMs();
      const stalled = seesProgress ? now - (this.lastProgressAt ?? now) > limit : !this.huntingNow();
      if (stalled && opts.hunt && now - this.onSince > limit && now - this.lastReload > RELOAD_GAP_MS) {
        this.lastReload = now;
        this.onSince = 0;
        await this.onStall?.().catch(() => {}); // diagnóstico: foto e texto da tela travada, antes de recarregar
        this.log(seesProgress
          ? `A caça parou (nenhum encontro novo há mais de ${Math.round(limit / 1000)} segundos); recarreguei o jogo.`
          : `A caça parou (nenhum resultado há mais de ${Math.round(limit / 1000)} segundos); recarreguei o jogo.`, 'reload');
        this.wc.reload();
        return;
      }
    } else {
      this.onSince = 0;
      // Cliquei no Auto Hunt e ele continua desligado, sem caçar: recarrega e tenta de novo (no máx. 1 vez a cada 10 min).
      if (s.on === false && opts.hunt && this.huntClicks > 0 && !this.huntingNow()
        && now - this.lastHunt > HUNT_FAIL_RELOAD_MS && now - this.lastReload > HUNT_FAIL_RELOAD_MS) {
        this.lastReload = now;
        await this.onStall?.().catch(() => {});
        this.log(`O Auto Hunt não ligou (${this.huntClicks} clique(s)); recarreguei o jogo para tentar de novo.`, 'reload');
        this.wc.reload();
        return;
      }
    }
    if (opts.daily && new Date().getHours() >= DAILY_HOUR && this.state.dailyDay !== today()) {
      await this.runDaily();
      return;
    }
    if (opts.expedition && now >= (this.state.expNext ?? 0)) await this.runExpedition(now);
  }

  async tick() {
    if (this.wc.isDestroyed()) return this.stop();
    if (this.busy) return;
    this.busy = true;
    try {
      await this.tickInner();
    } finally {
      this.busy = false;
    }
  }

  async tickInner() {
    const opts = this.getOpts();
    if (!opts.enter && !opts.hunt && !opts.panel && !opts.daily && !opts.expedition) return;
    const s = await this.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: LOOK }]);
    if (!s) return;
    const now = Date.now();
    if (s.screen === 'game' && this.lastScreen !== 'game') {
      this.armedUntil = now + ARM_MS; // acabou de entrar
      this.huntClicks = 0;
      this.panelDone = false;
      this.enteredAt = now;
      this.skipLogged = false;
    }
    // Contador de encontros do Navegador de caça: se mudou há pouco, a caça está rodando.
    if (s.progress) {
      if (s.progress !== this.lastProgress) {
        if (this.lastProgress != null) this.lastMoveAt = now;
        this.lastProgress = s.progress;
        this.lastProgressAt = now;
      }
      this.progressSeenAt = now;
    }
    const moving = now - (this.lastMoveAt ?? 0) < MOVING_MS;
    const sig = `${s.screen}|${s.pill}|${s.on}`;
    if (sig !== this.lastSig && this.debugFile) {
      this.lastSig = sig;
      fs.appendFile(this.debugFile, `${JSON.stringify({ t: new Date(now).toLocaleTimeString('pt-BR'), screen: s.screen, pill: s.pill, on: s.on, how: s.how, hunting: this.huntingNow(), seen: s.seen })}\n`, () => {});
    }
    this.lastScreen = s.screen;
    if (s.pill && !this.dumped && this.debugFile) {
      this.dumped = true;
      fs.appendFile(this.debugFile, `${JSON.stringify({ t: now, on: s.on, how: s.how, html: s.html })}\n`, () => {});
    }
    if (s.screen === 'other' && opts.enter && now - this.lastPlay > PLAY_GAP_MS) {
      for (const f of this.wc.mainFrame.framesInSubtree) {
        if (f === this.wc.mainFrame) continue;
        let got = null;
        try {
          got = await f.executeJavaScript(FRAME_PLAY(true), true);
        } catch {
          got = null;
        }
        if (this.debugFile && got) fs.appendFile(this.debugFile, `${JSON.stringify({ t: new Date(now).toLocaleTimeString('pt-BR'), frame: String(f.url).split('?')[0], ...got })}\n`, () => {});
        if (got?.found) {
          this.lastPlay = now;
          this.armedUntil = now + ARM_MS * 2;
          this.log(`Cliquei em ${got.text}.`);
          return;
        }
      }
    }
    if (s.screen === 'home' && opts.enter && now - this.lastPlay > PLAY_GAP_MS) {
      this.lastPlay = now;
      await this.click(s.at);
      this.log('Cliquei em JOGAR AGORA.');
      return;
    }
    // Só UM clique por entrada no jogo: o botão liga e desliga, e às vezes a tela demora a mostrar "ligado".
    // Antes ele clicava de novo 48 s depois e podia desligar a caça (visto em outro PC em 10/12).
    // O 2º e o 3º clique só se a leitura for segura (texto/aria/checkbox): pela cor dá para errar e desligar a caça.
    // Primeiro abre o Navegador de caça (uma vez por entrada): é dele que vem o contador de encontros.
    if (s.screen === 'game' && opts.panel && !this.panelDone && now < this.armedUntil) {
      this.panelDone = true;
      await this.openPanel();
      return;
    }
    const sure = s.how === 'texto' || s.how === 'aria' || s.how === 'checkbox';
    const wantsClick = s.screen === 'game' && s.pill && s.on === false && !this.huntingNow() && opts.hunt && now < this.armedUntil
      && this.huntClicks < (sure ? HUNT_TRIES : 1) && now - this.lastHunt > HUNT_GAP_MS;
    if (wantsClick && (moving || this.serverActive())) {
      if (!this.skipLogged) {
        this.skipLogged = true;
        this.log(moving ? 'O Auto Hunt já está caçando (os encontros estão subindo); não cliquei.' : 'O servidor diz que a caça já está ativa; esperei em vez de clicar.');
      }
    } else if (wantsClick && now - this.enteredAt > SETTLE_MS) {
      this.lastHunt = now;
      this.huntClicks += 1;
      await this.click(s.at);
      this.log(this.huntClicks > 1 ? `Liguei o AUTO HUNT (tentativa ${this.huntClicks}: o clique anterior não pegou).` : 'Liguei o AUTO HUNT.');
      return;
    }


    if (s.screen === 'game' && !this.probed && this.debugFile) {
      // confere uma vez se os botões das rotinas são encontrados (sem clicar)
      this.probed = true;
      const probe = { daily: await this.find(DAILY.open), expedition: await this.find(['.h3-tecla', null, '^expedi']) };
      fs.appendFile(this.debugFile, `${JSON.stringify({ t: new Date(now).toLocaleTimeString('pt-BR'), probe })}\n`, () => {});
    }
    await this.chores(s, opts, now);
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    if (!this.wc.isDestroyed()) this.wc.off('did-finish-load', this.onLoad);
  }
}

module.exports = { UltimateAuto, LOOK, WORLD, FIND, DAILY, EXPEDITION };
