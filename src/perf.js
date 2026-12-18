'use strict';
// Desempenho: recarregar sozinho, modo gráfico do jogo, economia fora da tela e RAM/CPU por conta.
const os = require('node:os');
const { app } = require('electron');

const MIN = 60_000;
const ULTRA_AFTER = 2 * MIN; // fora da tela há 2 min -> ULTRA
const USER_IDLE = 2 * MIN; // não recarrega a conta que você mexeu há pouco
const RELOAD_GAP = MIN; // no máximo uma recarga automática por minuto
const MODE_RELOAD_GAP = 2 * MIN; // troca de modo que precisa recarregar: no máximo a cada 2 min
const WORLD = 4321; // mundo isolado para ler/gravar o localStorage sem mexer no script do jogo

// Modos gráficos do próprio jogo (configurações gravadas no localStorage do pokeidle).
const GAME_MODES = {
  cena: { otimizado: '0', economia: '0', ultra: '0' },
  otimizado: { otimizado: '1', economia: '0', ultra: '0' },
  economia: { otimizado: '0', economia: '1', ultra: '0' },
  ultra: { otimizado: '0', economia: '0', ultra: '1' },
};
const RELOAD_CHOICES = [0, 15, 30, 60, 120, 240, 480, 720, 1440];
// Recarregar a conta que passar de X MB de memória (0 = nunca). Ideia do Stonkshub (ajustes.js, AGPL-3.0).
const RAM_CHOICES = [0, 800, 1200, 1600, 2000, 3000];
const RAM_RELOAD_GAP = 30 * MIN; // a mesma conta no máximo a cada 30 min
const PC_WARN_PCT = 90; // avisa quando a memória do PC passa disso
const PC_WARN_GAP = 60 * MIN;

// Qual conta recarregar por memória agora (ou null). Função pura para testar.
// list: [{ id, mem (MB), shown, lastInput, lastRamReload }]
function ramReloadPick(list, limitMb, now) {
  if (!limitMb) return null;
  const due = list
    .filter((w) => w.mem > limitMb)
    .filter((w) => now - (w.lastRamReload ?? 0) >= RAM_RELOAD_GAP)
    .filter((w) => !w.shown || now - (w.lastInput ?? 0) > USER_IDLE)
    .sort((a, b) => b.mem - a.mem);
  return due[0]?.id ?? null;
}

class Perf {
  constructor(deps) {
    this.deps = deps; // { account(id), settings(), reload(id, clearCache, why), changed(), warn(text) }
    this.watches = new Map();
    this.metrics = { total: { mem: 0, cpu: 0 }, byAccount: {}, pc: null };
    this.pcWarnAt = 0;
    this.lastAutoReload = 0;
    this.timer = setInterval(() => this.tick(), 15_000);
    this.metricsTimer = setInterval(() => this.readMetrics(), 5_000);
  }

  stop() {
    clearInterval(this.timer);
    clearInterval(this.metricsTimer);
  }

  attach(id, wc, shown) {
    const w = { wc, loadedAt: Date.now(), lastInput: 0, hiddenSince: shown ? null : Date.now(), ultraByUs: false, before: null, forcedAt: 0 };
    this.watches.set(id, w);
    wc.on('did-finish-load', () => {
      w.loadedAt = Date.now();
      this.apply(id);
    });
    const touch = () => {
      w.lastInput = Date.now();
    };
    wc.on('before-input-event', touch);
    wc.on('before-mouse-event', (_e, m) => {
      if (m.type === 'mouseDown' || m.type === 'mouseWheel') touch();
    });
    wc.once('destroyed', () => {
      if (this.watches.get(id) === w) this.watches.delete(id);
    });
  }

  // Chamado pelo layout: a conta apareceu ou sumiu da tela.
  visibility(id, shown) {
    const w = this.watches.get(id);
    if (!w) return;
    if (shown && w.hiddenSince !== null) {
      w.hiddenSince = null;
      if (w.ultraByUs) setTimeout(() => this.apply(id), 500);
    } else if (!shown && w.hiddenSince === null) {
      w.hiddenSince = Date.now();
    }
  }

  // Modo desejado agora: ULTRA quando escondida há 2 min (se ligado), senão o escolhido na conta.
  effective(id, w, now = Date.now()) {
    const acc = this.deps.account(id);
    if (!acc) return null;
    if (this.deps.settings().autoUltra && w.hiddenSince !== null && now - w.hiddenSince >= ULTRA_AFTER) return 'ultra';
    return acc.gameMode && GAME_MODES[acc.gameMode] ? acc.gameMode : null;
  }

  async apply(id, force = false) {
    const w = this.watches.get(id);
    if (!w || w.wc.isDestroyed() || w.wc.isLoading() || !/^https:\/\/pokeidle\.io\//.test(w.wc.getURL())) return;
    const mode = this.effective(id, w);
    const acc = this.deps.account(id);
    const bgUltra = mode === 'ultra' && acc?.gameMode !== 'ultra';
    let want;
    if (mode) want = { ...GAME_MODES[mode] };
    else if (w.ultraByUs) want = { otimizado: w.before?.otimizado ?? '0', economia: w.before?.economia ?? '0', ultra: '0' };
    else return; // "como no jogo": não mexe
    const run = (code) => w.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }], false).catch(() => null);
    const cur = await run(`(() => ({
      otimizado: localStorage.getItem('cfg-otimizado') === '1' ? '1' : '0',
      economia: localStorage.getItem('cfg-economia') === '1' ? '1' : '0',
      ultra: localStorage.getItem('cfg-ultra') === '1' ? '1' : '0',
      sair: !!document.getElementById('ultra-sair'),
      // O jogo só monta a tela do Economia ao carregar (classe modo-economia na página).
      ecoTela: document.documentElement.classList.contains('modo-economia'),
    }))()`);
    if (!cur) return;
    if (bgUltra && !w.ultraByUs && cur.ultra === '0') w.before = { otimizado: cur.otimizado, economia: cur.economia };
    // Gravado como Economia, mas a tela não está no Economia (ex.: saiu do ULTRA pelo botão): precisa recarregar.
    const ecoPendente = want.economia === '1' && want.ultra === '0' && !cur.ecoTela;
    if (cur.otimizado === want.otimizado && cur.economia === want.economia && cur.ultra === want.ultra && !ecoPendente) {
      w.ultraByUs = bgUltra || (w.ultraByUs && want.ultra === '1');
      return;
    }
    // Sair do ULTRA tem botão próprio no jogo: não precisa recarregar.
    // Menos para ir ao Economia: o botão volta para a cena, e o Economia só aparece recarregando.
    if (cur.ultra === '1' && want.ultra === '0' && want.economia === '0' && cur.sair) {
      await run(`(() => { localStorage.setItem('cfg-otimizado', '${want.otimizado}');
        localStorage.setItem('cfg-economia', '${want.economia}');
        document.getElementById('ultra-sair')?.click(); return true; })()`);
      w.ultraByUs = false;
      this.deps.changed();
      return;
    }
    if (!force && Date.now() - w.forcedAt < MODE_RELOAD_GAP) return; // tenta no próximo ciclo
    await run(`(() => { localStorage.setItem('cfg-otimizado', '${want.otimizado}');
      localStorage.setItem('cfg-economia', '${want.economia}');
      localStorage.setItem('cfg-ultra', '${want.ultra}'); return true; })()`);
    w.ultraByUs = bgUltra;
    w.forcedAt = Date.now();
    this.deps.reload(id, false); // o jogo só aplica o modo ao carregar
    this.deps.changed();
  }

  tick() {
    const now = Date.now();
    const s = this.deps.settings();
    for (const [id, w] of this.watches) {
      const mode = this.effective(id, w, now);
      if ((mode === 'ultra' && !w.ultraByUs && this.deps.account(id)?.gameMode !== 'ultra') || (mode !== 'ultra' && w.ultraByUs)) this.apply(id);
    }
    if (now - this.lastAutoReload >= RELOAD_GAP) {
      const list = [...this.watches].map(([id, w]) => ({
        id, mem: this.metrics.byAccount[id]?.mem ?? 0, shown: w.hiddenSince === null, lastInput: w.lastInput, lastRamReload: w.lastRamReload,
      }));
      const pick = ramReloadPick(list, Number(s.ramReloadMb) || 0, now);
      if (pick) {
        const w = this.watches.get(pick);
        w.lastRamReload = now;
        w.loadedAt = now;
        this.lastAutoReload = now;
        this.deps.reload(pick, false, `memória acima de ${s.ramReloadMb} MB (${this.metrics.byAccount[pick]?.mem} MB)`);
        return;
      }
    }
    if (!s.reloadEveryMin || now - this.lastAutoReload < RELOAD_GAP) return;
    const due = [...this.watches]
      .filter(([, w]) => now - w.loadedAt >= s.reloadEveryMin * MIN)
      .filter(([, w]) => w.hiddenSince !== null || now - w.lastInput > USER_IDLE)
      .sort((a, b) => a[1].loadedAt - b[1].loadedAt)[0];
    if (!due) return;
    this.lastAutoReload = now;
    due[1].loadedAt = now;
    this.deps.reload(due[0], !!s.reloadClearCache);
  }

  nextReload(id) {
    const s = this.deps.settings();
    const w = this.watches.get(id);
    return s.reloadEveryMin && w ? w.loadedAt + s.reloadEveryMin * MIN : null;
  }

  inBgUltra(id) {
    return !!this.watches.get(id)?.ultraByUs;
  }

  readMetrics() {
    let mem = 0;
    let cpu = 0;
    const byPid = new Map();
    for (const m of app.getAppMetrics()) {
      const kb = m.memory?.workingSetSize ?? 0;
      mem += kb;
      cpu += m.cpu?.percentCPUUsage ?? 0;
      byPid.set(m.pid, { mem: kb, cpu: m.cpu?.percentCPUUsage ?? 0 });
    }
    const byAccount = {};
    for (const [id, w] of this.watches) {
      if (w.wc.isDestroyed()) continue;
      const pm = byPid.get(w.wc.getOSProcessId());
      if (pm) byAccount[id] = { mem: Math.round(pm.mem / 1024), cpu: Math.round(pm.cpu * 10) / 10 };
    }
    const total = os.totalmem();
    const used = total - os.freemem();
    const pc = { totalMb: Math.round(total / 1048576), usedMb: Math.round(used / 1048576), pct: Math.round((used / total) * 100) };
    this.metrics = { total: { mem: Math.round(mem / 1024), cpu: Math.round(cpu * 10) / 10 }, byAccount, pc };
    const now = Date.now();
    if (pc.pct >= PC_WARN_PCT && now - this.pcWarnAt > PC_WARN_GAP && this.watches.size) {
      this.pcWarnAt = now;
      this.deps.warn?.(`A memória do computador está em ${pc.pct}% (o IdleHub usa ${(this.metrics.total.mem / 1024).toFixed(1).replace('.', ',')} GB). Feche programas ou congele contas.`);
    }
  }
}

module.exports = { Perf, GAME_MODES, RELOAD_CHOICES, RAM_CHOICES, ramReloadPick };
