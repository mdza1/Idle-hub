'use strict';
// IdleHub — processo principal: janela, abas do jogo por conta, modo leve, painel, avisos e extras.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const {
  app, BrowserWindow, WebContentsView, ipcMain, session, Notification, shell, dialog, powerSaveBlocker, nativeTheme, protocol, net,
} = require('electron');
const sprites = require('./sprites');
sprites.registerScheme(protocol); // sprite:// (imagens dos Pokémon) precisa ser registrado antes do app ficar pronto
let spriteServer = null;
const { readJson, writeJson, removeFile } = require('./store');
const { LightClient } = require('./light');
const { AccountStats } = require('./stats');
const { UltimateStats } = require('./stats-ultimate');
const { scoreText } = require('./captures');
const { loadSpecies } = require('./nota');
const { Recorder } = require('./recorder');
const { Restock } = require('./restock');
const { UltimateAuto } = require('./ultimate-auto');
const { AppTray, appIcon } = require('./tray');
const platform = require('./platform');
const { Perf, GAME_MODES, RELOAD_CHOICES, RAM_CHOICES } = require('./perf');
const { GameWatch, isTracker, TRACKER_FILTER, newerVersion } = require('./watch');
const { History, TICK_MS } = require('./history');
const { Objectives } = require('./objectives');

const GAME = 'https://pokeidle.io';
const GAME_HOST = 'pokeidle.io';
const MAX_ACCOUNTS = 8;
// Jogos prontos na lista. Qualquer outro site https também serve; o painel de farm só existe no pokeidle.io.
// login: chaves do localStorage onde o jogo guarda o login (a 1ª é obrigatória). Com elas dá para
// trazer o login feito no Brave para dentro do IdleHub (o favorito "Copiar sessão" copia só essas chaves).
const GAME_PRESETS = [
  { id: 'pokeidle', label: 'PokeIdle', url: `${GAME}/app`, login: ['sessao'] },
  { id: 'ultimate', label: 'Ultimate PokeIdle', url: 'https://ultimatepokeidle.com/', login: ['pokemmo_token', 'pokemmo_username'] },
];
const THEME_BG = { light: '#f3f0ff', dark: '#0c0a18' }; // fundo da janela antes da página carregar (Arcade Neon, a skin padrão)
// Skins: o visual do hub. Cores, letra e emblema do logo ficam em src/ui/skins.css (por data-skin);
// aqui ficam o nome, o ícone-emblema (#i-<emblem> em index.html) e as palavras de cada tema.
// words: team (título da barra lateral), player (o jogador), unit (quem luta), enemy (o adversário),
// captures (o que se coleta), shiny/shinies (o achado raro). Palavra que faltar usa a da Pokédex.
const SKINS = [
  {
    id: 'pokedex', label: 'Pokédex', desc: 'Contorno grosso e cores de jogo de monstrinhos.', emblem: 'ball',
    words: { team: 'Sua equipe', player: 'Treinador', unit: 'Pokémon', enemy: 'Selvagem', captures: 'Capturas', shiny: 'Shiny', shinies: 'Shinies' },
  },
  {
    id: 'neon', label: 'Arcade Neon', desc: 'Brilho neon para idle de ficção científica e clickers.', emblem: 'emb-neon',
    words: { team: 'Seus bots', player: 'Piloto', unit: 'Unidade', active: 'Unidade ativa', enemy: 'Alvo', captures: 'Coletas', shiny: 'Glitch', shinies: 'Glitches' },
  },
  {
    id: 'taverna', label: 'Taverna', desc: 'Pergaminho, madeira e ouro para RPGs de fantasia.', emblem: 'emb-taverna',
    words: { team: 'Seus heróis', player: 'Aventureiro', unit: 'Herói', enemy: 'Monstro', captures: 'Saques', shiny: 'Lendário', shinies: 'Lendários' },
  },
  {
    id: 'pomar', label: 'Pomar', desc: 'Suave e arredondado para idles de fazenda e colheita.', emblem: 'emb-pomar',
    words: { team: 'Sua fazenda', player: 'Fazendeiro', unit: 'Ajudante', enemy: 'Praga', captures: 'Colheitas', shiny: 'Dourado', shinies: 'Dourados' },
  },
  {
    id: 'abismo', label: 'Abismo', desc: 'Azul profundo para idles de oceano, pesca e piratas.', emblem: 'emb-abismo',
    words: { team: 'Sua tripulação', player: 'Capitão', unit: 'Tripulante', enemy: 'Criatura', captures: 'Pescados', shiny: 'Pérola', shinies: 'Pérolas' },
  },
  {
    id: 'fabrica', label: 'Fábrica', desc: 'Aço e faixa de atenção para mineração, indústria e tycoon.', emblem: 'emb-fabrica',
    words: { team: 'Suas máquinas', player: 'Gerente', unit: 'Máquina', active: 'Máquina ativa', enemy: 'Jazida', captures: 'Extrações', shiny: 'Minério raro', shinies: 'Minérios raros' },
  },
  {
    id: 'sakura', label: 'Sakura', desc: 'Rosa e delicado para idles de anime, gacha e coleção.', emblem: 'emb-sakura',
    words: { team: 'Seu grupo', player: 'Mestre', unit: 'Companheiro', enemy: 'Rival', captures: 'Recrutas', shiny: 'Brilhante', shinies: 'Brilhantes' },
  },
];
const SMOKE = process.argv.includes('--smoke');
const DEMO = process.argv.includes('--demo');
const TEST = SMOKE || DEMO;
// Arquivos de diagnóstico (o que a automação viu na tela, formatos novos de drop): só com IDLEHUB_DEBUG=1.
const DEBUG = process.env.IDLEHUB_DEBUG === '1';
if (SMOKE) app.setPath('userData', path.join(app.getPath('temp'), 'idlehub-smoke'));
if (DEMO) app.setPath('userData', path.join(app.getPath('temp'), 'idlehub-demo'));

// Uma cópia só do app: abrir de novo só traz a janela para a frente.
if (!TEST && !app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// O jogo deve continuar rodando com a janela minimizada ou a aba escondida.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

// ---------- configurações ----------

const DEFAULT_SETTINGS = {
  notify: { 'shiny-seen': true, 'shiny-caught': true, 'good-caught': false, rare: true, sale: true, pm: true, low: true, down: true, faint: false },
  sound: true,
  closeToTray: true,
  openAtLogin: false,
  startHidden: false,
  startPaused: false, // abrir com todas as contas em pausa (Ajustes → Aplicativo)
  sidebarMini: false, // barra lateral recolhida (só os anéis com o Pokémon de cada conta)
  sprites: true, // mostrar as imagens dos Pokémon e itens
  preventSleep: true,
  reloadEveryMin: 0,
  reloadClearCache: false,
  autoUltra: false,
  blockTrackers: true, // bloquear rastreadores de anúncio e estatística nas páginas dos jogos
  ramReloadMb: 1200, // recarregar a conta que passar disso, em MB (0 = nunca)
  stallReload: true, // pokeidle.io: recarregar quando o gold para de subir por 10 min
  autoRetakeMin: 0, // pokeidle.io: clicar em "Jogar aqui" sozinho depois de N min (0 = não)
  readHunt: true, // pokeidle.io: ler o ranking e os bônus da extensão /hunt (se ela estiver instalada)
  tutorialDone: false, // passo a passo da primeira abertura já visto
  theme: 'system', // system | light | dark
  skin: 'neon', // visual: uma das SKINS (Arcade Neon é a padrão do IdleHub)
  layout: 'grid', // grid | cols | focus
  focusId: null,
  extensions: [], // [{ path, name }]
  report: { open: false, bounds: null },
};

function loadSettings() {
  const saved = readJson('settings.json', {});
  const s = { ...DEFAULT_SETTINGS, ...saved };
  s.notify = { ...DEFAULT_SETTINGS.notify, ...(saved.notify ?? {}) };
  s.report = { ...DEFAULT_SETTINGS.report, ...(saved.report ?? {}) };
  if (!Array.isArray(s.extensions)) s.extensions = [];
  // Quem já usa o app (já tem contas) não vê o passo a passo da primeira abertura.
  if (saved.tutorialDone === undefined && readJson('accounts.json', []).length) s.tutorialDone = true;
  return s;
}

let win = null;
let reportWin = null;
let tray = null;
let quitting = false;
let sleepBlocker = null;
let settings = loadSettings();
let accounts = readJson('accounts.json', []);
for (const a of accounts) if (!cleanUrl(a.url)) a.url = GAME_PRESETS[0].url; // contas antigas eram todas do pokeidle
let viewRects = {}; // id -> área (em px da janela) onde a interface quer a aba daquela conta
// page: game | panel | overview | grid | history | goals | activity | settings
let selected = accounts.length > 1 ? { id: null, page: 'grid' } : { id: accounts[0]?.id ?? null, page: accounts.length ? 'game' : 'overview' };
const rt = new Map(); // id -> estado em memória da conta
let trackersBlocked = 0; // rastreadores barrados desde que o app abriu
const EMPTY_CATALOG = new Map();
const history = new History();
const objectives = new Objectives();

// Só aceita endereço https válido; devolve o endereço limpo ou null.
function cleanUrl(v) {
  try {
    const raw = String(v ?? '').trim();
    const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (u.protocol !== 'https:' || !u.hostname.includes('.')) return null;
    return u.href;
  } catch {
    return null;
  }
}
function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
const isPokeidle = (acc) => hostOf(acc.url) === GAME_HOST || hostOf(acc.url).endsWith(`.${GAME_HOST}`);
const ULTIMATE_HOST = 'ultimatepokeidle.com';
// Automação do Ultimate por conta: entrar sozinho (JOGAR AGORA) e ligar o Auto Hunt (padrão: ligados).
// Diária e Expedição foram tiradas a pedido do usuário (10/12): só esses dois cliques. Ficam sempre desligadas,
// mesmo em contas que tinham ligado antes.
const ultAutoOf = (acc) => ({
  enter: acc.ultAuto?.enter ?? true,
  hunt: acc.ultAuto?.hunt ?? true,
  panel: acc.ultAuto?.panel ?? true,
  daily: false,
  expedition: false,
});
const isUltimate = (acc) => hostOf(acc.url) === ULTIMATE_HOST;
// Ultimate: quanto tempo sem lote de caça conta como "parado". Pedido do usuário: 40 s.
// Se o jogo costuma mandar os lotes mais espaçados que isso, espera 2,5× o intervalo normal
// (mediana dos últimos lotes), para não recarregar uma conta que está caçando.
// Visto em 10/12: o servidor do Ultimate processa 1 ação a cada 5 s (action_interval_ms) em lotes de 36,
// ou seja, um lote a cada ~3 min caçando normal. Por isso "parado" é o intervalo típico medido + 1 min
// (mín. 40 s, máx. 8 min) e, enquanto não mediu 3 intervalos, 4 min (antes eram 7).
const HUNT_STALL_MS = 40_000;
// Visto em outro PC (10/12): depois de um lote de 36, o próximo às vezes passa de 200 s, e o limite
// "intervalo típico + 1 min" (~203 s) recarregava o jogo a cada 6 min sem a caça ter parado (logo depois
// do recarregamento chegavam 12 batalhas que o servidor já tinha feito). Agora: 2× o típico + 1 min, nunca menos de 4 min.
const HUNT_UNKNOWN_MS = 5 * 60_000;
const HUNT_MIN_MS = 4 * 60_000;
function huntWindow(r) {
  const g = [...(r.batchGaps ?? [])].sort((a, b) => a - b);
  if (g.length < 3) return HUNT_UNKNOWN_MS;
  const typical = g[Math.floor(g.length / 2)];
  return Math.min(10 * 60_000, Math.max(HUNT_STALL_MS, HUNT_MIN_MS, typical * 2 + 60_000));
}
// Para RECARREGAR o jogo, só depois de 15 min sem nenhum lote. Em outro PC (10/12) o jogo estava normal na tela
// (Auto Hunt ligado) e mesmo assim os lotes paravam por 4-5 min; recarregar a cada 5-6 min tirava a conta do jogo.
// Se a caça travar de verdade, perde no máximo 15 min. (O aviso no painel continua usando huntWindow.)
const HUNT_RELOAD_MS = 15 * 60_000;
const reloadWindow = (r) => Math.max(huntWindow(r), HUNT_RELOAD_MS);
const secs = (ms) => (ms < 120_000 ? `${Math.round(ms / 1000)} segundos` : `${Math.round(ms / 60_000)} minutos`);
// pokeidle.io: resgatar o passe de batalha sozinho (padrão: ligado).
const autoPasseOf = (acc) => acc.autoPasse ?? true;
// pokeidle.io: repor Ultra Ball e poção sozinho (padrão: ligado, pedido do usuário em 10/12).
const restockOf = (acc) => ({ balls: acc.restock?.balls ?? true, potions: acc.restock?.potions ?? true });
// Cada jogo com painel tem o seu leitor de mensagens; os outros sites ficam com um painel vazio.
const makeStats = (acc, saved) =>
  isUltimate(acc) ? new UltimateStats(saved, (ev) => onGameEvent(acc.id, ev)) : new AccountStats(saved, (ev) => onGameEvent(acc.id, ev));
function gameOf(acc) {
  const host = hostOf(acc.url);
  const preset = GAME_PRESETS.find((g) => hostOf(g.url) === host);
  return { url: acc.url, host, label: preset?.label ?? host, pokeidle: isPokeidle(acc), ultimate: isUltimate(acc), farm: isPokeidle(acc) || isUltimate(acc), login: preset?.login ?? null };
}
const themeNow = () => (settings.theme === 'light' || settings.theme === 'dark' ? settings.theme : nativeTheme.shouldUseDarkColors ? 'dark' : 'light');

const saveAccounts = () => writeJson('accounts.json', accounts);
const saveSettings = () => writeJson('settings.json', settings);
const accountById = (id) => accounts.find((a) => a.id === id);

const perf = new Perf({
  account: accountById,
  settings: () => settings,
  reload: (id, clearCache, why) => reloadAccount(id, clearCache, why),
  changed: () => pushState(),
  warn: (text) => systemNotice('Memória do computador', text),
});

// Aviso do sistema que não é de uma conta (ex.: memória do PC).
function systemNotice(title, body) {
  diag(null, `AVISO ${title}: ${body}`);
  if (TEST || !settings.notify.low || !Notification.isSupported()) return;
  new Notification({ title, body, silent: true }).show();
}

// ---------- contas ----------

function runtime(acc) {
  let r = rt.get(acc.id);
  if (r) return r;
  r = {
    view: null,
    shown: false,
    light: null,
    lightStatus: 'idle',
    lightMessage: null,
    pageLoaded: false,
    pageError: null,
    wsIds: new Set(),
    gameOnline: false,
    events: [],
    captures: readJson(`capturas-${acc.id}.json`, []), // capturas boas (ficam guardadas ao fechar)
    capturesSaved: true,
    stats: null,
    snapshot: null,
    snapshotAt: 0,
    recordWanted: false, // gravador de ações ligado (sobrevive a recarregar a aba)
    recorder: null,
  };
  r.stats = makeStats(acc, readJson(`session-${acc.id}.json`, null));
  rt.set(acc.id, r);
  return r;
}

const partitionOf = (acc) => `persist:idlehub-${acc.id}`;

function sessionOf(acc) {
  const ses = session.fromPartition(partitionOf(acc));
  if (!ses.__idlehubReady) {
    ses.__idlehubReady = true;
    // O user agent fica o original (com "Electron"). Fingir ser o Chrome faz a verificação da Cloudflare
    // (Turnstile) falhar, porque o resto do navegador não bate com o Chrome.
    // Sites de jogo não pedem câmera, microfone, localização etc.: só o básico é liberado.
    const ALLOWED = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write']);
    ses.setPermissionRequestHandler((_wc, permission, done) => done(ALLOWED.has(permission)));
    ses.setPermissionCheckHandler((_wc, permission) => ALLOWED.has(permission));
    // Rastreadores de anúncio e estatística (Google Analytics, Hotjar, pixel do Facebook…): menos rede e CPU.
    // Só os endereços da lista passam por aqui; o login e o captcha da Cloudflare não são tocados.
    ses.webRequest.onBeforeRequest({ urls: TRACKER_FILTER }, (details, done) => {
      const block = !!settings.blockTrackers && isTracker(details.url);
      if (block) trackersBlocked++;
      done({ cancel: block });
    });
    for (const ext of settings.extensions) loadExtensionInto(ses, ext.path);
  }
  return ses;
}

function addAccount(name, url) {
  if (accounts.length >= MAX_ACCOUNTS) throw new Error(`O limite é de ${MAX_ACCOUNTS} contas.`);
  const site = url === undefined || url === null ? GAME_PRESETS[0].url : cleanUrl(url);
  if (!site) throw new Error('Endereço inválido. Use o endereço do jogo, por exemplo https://ultimatepokeidle.com');
  const acc = {
    id: crypto.randomUUID().slice(0, 8),
    name: (String(name ?? '').trim() || `Conta ${accounts.length + 1}`).slice(0, 30),
    url: site,
    mode: 'browser',
    muted: true,
    zoom: 1,
    frozen: false,
    gameMode: null,
  };
  accounts.push(acc);
  saveAccounts();
  refreshSpecies();
  selected = { id: acc.id, page: 'game' };
  ensureView(acc);
  layout();
  return acc.id;
}

// Atributos das espécies, para calcular a nota das capturas do pokeidle.io (baixa no máximo uma vez por dia).
let speciesJob = null;
function refreshSpecies() {
  if (speciesJob || !accounts.some(isPokeidle)) return;
  speciesJob = loadSpecies((u) => net.fetch(u), (t) => diag(null, t))
    .catch((e) => diag(null, `espécies do pokeidle: ${e.message}`))
    .finally(() => {
      speciesJob = null;
    });
}

async function removeAccount(id) {
  const acc = accountById(id);
  if (!acc) return;
  const r = runtime(acc);
  r.light?.stop();
  destroyView(acc);
  rt.delete(id);
  accounts = accounts.filter((a) => a.id !== id);
  saveAccounts();
  removeFile(`session-${id}.json`);
  removeFile(`capturas-${id}.json`);
  removeFile(`ultimate-rotinas-${id}.json`);
  history.forget(id);
  try {
    await sessionOf(acc).clearStorageData();
  } catch {
    // perfil já limpo
  }
  if (settings.focusId === id) settings.focusId = null;
  if (selected.id === id) selected = accounts.length > 1 ? { id: null, page: 'grid' } : { id: accounts[0]?.id ?? null, page: accounts.length ? 'game' : 'overview' };
  layout();
}

function moveAccount(id, delta) {
  const i = accounts.findIndex((a) => a.id === id);
  const j = i + Math.sign(Number(delta) || 0);
  if (i < 0 || j < 0 || j >= accounts.length || i === j) return;
  [accounts[i], accounts[j]] = [accounts[j], accounts[i]];
  saveAccounts();
  layout();
}

// ---------- aba do jogo (modo navegador) ----------

function ensureView(acc) {
  const r = runtime(acc);
  if (r.paused) return null; // conta em pausa não abre o jogo nem conecta
  if (r.view || acc.mode !== 'browser') return r.view;
  const view = new WebContentsView({
    webPreferences: { session: sessionOf(acc), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  const wc = view.webContents;
  // Tamanho inicial mesmo escondida: sem isso a página fica 0×0 até aparecer na tela
  // (o jogo não desenha os botões e a automação não acha onde clicar).
  view.setBounds({ x: 0, y: 0, width: 1280, height: 800 });
  wc.setAudioMuted(!!acc.muted);
  // O Google não deixa entrar por navegador embutido: em vez da tela de erro, mostra o login pelo navegador.
  const isGoogleLogin = (url) => {
    try {
      return new URL(url).hostname === 'accounts.google.com';
    } catch {
      return false;
    }
  };
  const blockGoogle = (e, url) => {
    if (!isGoogleLogin(url)) return;
    e.preventDefault();
    askGoogleImport(acc.id);
  };
  wc.on('will-navigate', blockGoogle);
  wc.on('will-redirect', blockGoogle);
  const home = hostOf(acc.url);
  wc.setWindowOpenHandler(({ url }) => {
    if (isGoogleLogin(url)) {
      askGoogleImport(acc.id);
      return { action: 'deny' };
    }
    // Discord e afins abrem numa janela com o mesmo perfil; links do próprio jogo vão para o navegador.
    // Só http(s): um site nunca pode mandar o Windows abrir arquivo, programa ou protocolo estranho.
    const host = hostOf(url);
    const sameSite = host === home || host.endsWith(`.${home}`);
    if (/^https:\/\//.test(url) && !sameSite) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 720,
          autoHideMenuBar: true,
          webPreferences: { session: sessionOf(acc), contextIsolation: true, sandbox: true, nodeIntegration: false },
        },
      };
    }
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('did-finish-load', () => {
    if (r.zoomNow) wc.setZoomFactor(r.zoomNow);
    r.pageLoaded = true;
    r.pageError = null;
    pushState();
  });
  // Só uma navegação da página principal conta como "abrindo" (iframes e anúncios não).
  wc.on('did-start-navigation', (details, _url, isInPlace, isMainFrame) => {
    const main = details?.isMainFrame ?? isMainFrame;
    const same = details?.isSameDocument ?? isInPlace;
    if (main && !same) {
      r.pageLoaded = false;
      r.skipGap = true; // o próximo intervalo entre lotes inclui o recarregamento: não conta na média
    }
  });
  wc.on('did-fail-load', (_e, code, desc, _url, isMain) => {
    if (!isMain || code === -3) return; // -3: carregamento cancelado (normal)
    r.pageError = `Não consegui abrir o site (${desc}).`;
    pushState();
  });
  wc.on('render-process-gone', (_e, details) => {
    r.gameOnline = false;
    notifyDown(acc, `A aba do jogo travou (${details.reason}). Recarregando…`);
    setTimeout(() => {
      if (r.view === view && !wc.isDestroyed()) wc.reload();
    }, 3000);
  });
  if (isPokeidle(acc)) {
    tapGameSocket(acc, wc);
    if (r.recordWanted) r.recorder = new Recorder(app.getPath('userData'), acc.name, wc);
  } else if (isUltimate(acc)) {
    tapUltimate(acc, wc);
    if (r.recordWanted) r.recorder = new Recorder(app.getPath('userData'), acc.name, wc);
    if (!TEST) {
      r.auto = new UltimateAuto(
        wc,
        () => ultAutoOf(acc),
        (text, kind) => {
          diag(acc, `automação: ${text}`);
          if (kind === 'reload') {
            // Recarregar quando a caça trava é rotina e resolve sozinho: só entra na lista da conta.
            // Avisa (notificação) só se a caça não voltar nem depois de 3 recarregamentos seguidos.
            r.stallReloads = (r.stallReloads ?? 0) + 1;
            if (r.stallReloads >= 3) {
              r.stallReloads = 0;
              notifyDown(acc, 'A caça não voltou nem recarregando 3 vezes seguidas. Confira a conta.');
            } else onGameEvent(acc.id, { kind: 'auto', text });
          } else if (kind === 'down') notifyDown(acc, text);
          else onGameEvent(acc.id, { kind: 'auto', text });
        },
        DEBUG ? path.join(app.getPath('userData'), 'ultimate-auto.log') : null,
        () => Date.now() - (r.lastBatchAt ?? 0) < reloadWindow(r),
        path.join(app.getPath('userData'), `ultimate-rotinas-${acc.id}.json`),
        () => reloadWindow(r),
        // O servidor disse há menos de 3 min que a caça está ativa: não clicar no Auto Hunt (o clique desligaria).
        () => !!r.serverHunt?.active && Date.now() - r.serverHunt.at < 3 * 60_000,
      );
      r.auto.onStall = () => stallSnapshot(acc, wc);
      r.ultSince = Date.now();
    }
  }
  perf.attach(acc.id, wc, false);
  r.view = view;
  r.shown = false;
  wc.loadURL(acc.url);
  return view;
}

async function reloadAccount(id, clearCache = false, why = null) {
  const acc = accountById(id);
  const wc = acc && rt.get(id)?.view?.webContents;
  if (!wc || wc.isDestroyed()) return;
  diag(acc, `recarregando a aba${clearCache ? ' (limpando cache)' : ''}${why ? `: ${why}` : ''}`);
  if (why) onGameEvent(id, { kind: 'auto', text: `Recarreguei a conta: ${why}.` });
  if (clearCache) await wc.session.clearCache().catch(() => {});
  wc.reload();
}

function askGoogleImport(id) {
  selected = { id, page: 'panel' };
  layout();
  win?.webContents.send('google-login', id);
}

// Recebe a sessão copiada do navegador normal e grava no perfil da conta.
// Aceita o formato novo do favorito ({ site, items: { chave: valor } }) e o antigo do pokeidle ({ nick, token }).
async function importSession(id, text) {
  const acc = accountById(id);
  if (!acc) throw new Error('Conta não encontrada.');
  const game = gameOf(acc);
  if (!game.login) throw new Error('Para este site o IdleHub não sabe trazer o login. Entre pela própria tela do jogo.');
  const bad = 'Isso não parece o login do jogo. Use o favorito “Copiar sessão” com o jogo aberto e logado.';
  let parsed;
  try {
    parsed = JSON.parse(String(text ?? '').trim());
  } catch {
    throw new Error(bad);
  }
  let items;
  if (parsed && typeof parsed.site === 'string' && parsed.items && typeof parsed.items === 'object') {
    if (parsed.site.replace(/^www\./, '') !== game.host) throw new Error(`Esse login é do ${parsed.site}, mas esta conta é do ${game.host}.`);
    items = {};
    for (const k of game.login) if (typeof parsed.items[k] === 'string' && parsed.items[k].length <= 20_000) items[k] = parsed.items[k];
  } else if (game.pokeidle && parsed && typeof parsed.nick === 'string' && typeof parsed.token === 'string') {
    items = { sessao: JSON.stringify(parsed) }; // favorito antigo
  }
  if (!items || !items[game.login[0]] || items[game.login[0]].length < 8) throw new Error(bad);
  let nick;
  if (game.pokeidle) {
    let sess = null;
    try {
      sess = JSON.parse(items.sessao);
    } catch {
      sess = null;
    }
    if (!sess || typeof sess.nick !== 'string' || typeof sess.token !== 'string' || sess.token.length < 8 || sess.nick.length > 40) throw new Error(bad);
    nick = sess.nick;
  } else {
    nick = (items[game.login[1]] ?? '').slice(0, 40) || 'sua conta';
  }
  const dup = accounts.find((a) => a.id !== id && gameOf(a).host === game.host && (a.loginName ?? runtime(a).stats.profile.nick)?.toLowerCase() === nick.toLowerCase());
  if (dup && nick !== 'sua conta') throw new Error(`O login ${nick} já está na conta “${dup.name}”.`);
  await withGameStorage(
    acc,
    `(() => { const it = ${JSON.stringify(items)}; for (const [k, v] of Object.entries(it)) localStorage.setItem(k, v); return true; })()`,
  );
  acc.loginName = nick;
  saveAccounts();
  const r = runtime(acc);
  if (acc.mode === 'light') {
    r.light?.stop();
    r.light = null;
    acc.mode = 'browser';
    await setMode(id, 'light');
  } else {
    if (r.view) r.view.webContents.loadURL(acc.url);
    else ensureView(acc);
    selected = { id, page: 'game' };
    layout();
  }
  return nick;
}

// ---------- levar as contas para outro computador ----------
// Os cookies não servem (o Windows criptografa com a chave do usuário), mas o login dos jogos fica no
// localStorage, que dá para copiar. O arquivo leva, por conta: nome, site, ajustes e as chaves de login
// (só as da lista GAME_PRESETS.login, mais o id do aparelho no pokeidle). É como uma senha: o aviso na tela diz isso.
const TRANSFER_KIND = 'idlehub-contas';
const transferKeys = (acc) => {
  const game = gameOf(acc);
  return game.login ? [...game.login, ...(game.pokeidle ? ['id-dispositivo'] : [])] : [];
};

async function exportAccountsTo(file) {
  const list = [];
  for (const acc of accounts) {
    const keys = transferKeys(acc);
    let login = {};
    if (keys.length) {
      try {
        const read = `(() => { const o = {}; for (const k of ${JSON.stringify(keys)}) { const v = localStorage.getItem(k); if (v !== null) o[k] = v; } return o; })()`;
        login = (await withGameStorage(acc, read)) ?? {};
        // Às vezes a primeira leitura volta vazia (a aba estava gravando ao mesmo tempo): tenta de novo.
        if (!Object.keys(login).length) {
          await new Promise((res) => setTimeout(res, 1500));
          login = (await withGameStorage(acc, read)) ?? {};
        }
      } catch (err) {
        console.warn(`[levar contas] não li o login de ${acc.name}: ${err.message}`);
        login = {};
      }
    }
    list.push({
      name: acc.name,
      url: acc.url,
      mode: acc.mode,
      muted: acc.muted,
      zoom: acc.zoom,
      gameMode: acc.gameMode ?? null,
      loginName: acc.loginName ?? null,
      ultAuto: acc.ultAuto ?? null,
      autoPasse: acc.autoPasse ?? null,
      restock: acc.restock ?? null,
      login,
    });
  }
  fs.writeFileSync(file, JSON.stringify({ kind: TRANSFER_KIND, v: 1, at: new Date().toISOString(), accounts: list }, null, 1));
  return { total: list.length, withLogin: list.filter((a) => Object.keys(a.login).length).length };
}

async function importAccountsFrom(file, { open = true } = {}) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    data = null;
  }
  if (!data || data.kind !== TRANSFER_KIND || !Array.isArray(data.accounts)) throw new Error('Esse arquivo não é um arquivo de contas do IdleHub (o que o botão "Levar contas" cria).');
  const added = [];
  const skipped = [];
  for (const item of data.accounts.slice(0, MAX_ACCOUNTS)) {
    const url = cleanUrl(item?.url);
    const name = String(item?.name ?? '').trim().slice(0, 30);
    if (!url || !name) continue;
    const host = hostOf(url);
    const loginName = typeof item.loginName === 'string' ? item.loginName.slice(0, 40) : null;
    const same = accounts.find((a) => hostOf(a.url) === host && (a.name === name || (loginName && a.loginName?.toLowerCase() === loginName.toLowerCase())));
    if (same) {
      skipped.push(`${name} (já existe)`);
      continue;
    }
    if (accounts.length >= MAX_ACCOUNTS) {
      skipped.push(`${name} (limite de ${MAX_ACCOUNTS} contas)`);
      continue;
    }
    const acc = {
      id: crypto.randomUUID().slice(0, 8),
      name,
      url,
      mode: 'browser',
      muted: item.muted !== false,
      zoom: Number.isFinite(item.zoom) ? Math.min(2, Math.max(0.5, item.zoom)) : 1,
      frozen: false,
      gameMode: item.gameMode && GAME_MODES[item.gameMode] ? item.gameMode : null,
    };
    if (loginName) acc.loginName = loginName;
    if (item.ultAuto && typeof item.ultAuto === 'object') acc.ultAuto = Object.fromEntries(['enter', 'hunt', 'daily', 'expedition'].filter((k) => typeof item.ultAuto[k] === 'boolean').map((k) => [k, item.ultAuto[k]]));
    if (typeof item.autoPasse === 'boolean') acc.autoPasse = item.autoPasse;
    if (item.restock && typeof item.restock === 'object') acc.restock = Object.fromEntries(['balls', 'potions'].filter((k) => typeof item.restock[k] === 'boolean').map((k) => [k, item.restock[k]]));
    // Só grava as chaves de login conhecidas daquele jogo, nada mais do arquivo.
    const login = {};
    for (const k of transferKeys(acc)) if (typeof item.login?.[k] === 'string' && item.login[k].length <= 20_000) login[k] = item.login[k];
    accounts.push(acc);
    saveAccounts();
    if (Object.keys(login).length) {
      await withGameStorage(acc, `(() => { const it = ${JSON.stringify(login)}; for (const [k, v] of Object.entries(it)) localStorage.setItem(k, v); return true; })()`).catch(() => {});
    }
    if (!open) {
      // (só nos testes: não abre o jogo)
    } else if (item.mode === 'light' && isPokeidle(acc) && login.sessao) await setMode(acc.id, 'light').catch(() => ensureView(acc));
    else ensureView(acc);
    added.push(name);
  }
  selected = accounts.length > 1 ? { id: null, page: 'grid' } : { id: accounts[0]?.id ?? null, page: 'game' };
  layout();
  return { added, skipped };
}

async function exportAccounts() {
  if (!accounts.length) throw new Error('Não há contas para levar.');
  const res = await dialog.showSaveDialog(win, {
    title: 'Salvar as contas para levar a outro computador',
    defaultPath: path.join(app.getPath('documents'), 'idlehub-contas.json'),
    filters: [{ name: 'Contas do IdleHub', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePath) return null;
  const out = await exportAccountsTo(res.filePath);
  return { ...out, file: res.filePath };
}

async function importAccounts() {
  const res = await dialog.showOpenDialog(win, {
    title: 'Escolha o arquivo de contas (idlehub-contas.json)',
    properties: ['openFile'],
    filters: [{ name: 'Contas do IdleHub', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return importAccountsFrom(res.filePaths[0]);
}

// A conexão do pokeidle cai e volta sozinha com frequência (recarregar a aba, o servidor reconectar,
// a mesma conta aberta em outro lugar). Antes o IdleHub avisava "conta desconectada" a cada queda,
// mesmo quando voltava em segundos. Agora só avisa se não voltar em 90 s, ou se cair 4+ vezes em 15 min.
const WS_GRACE_MS = 90_000;
function wsDown(acc, r) {
  const t = Date.now();
  r.wsClosedAt = t;
  r.wsDrops = [...(r.wsDrops ?? []).filter((x) => t - x < 15 * 60_000), t];
  diag(acc, `conexão do jogo fechou (${r.wsDrops.length} queda(s) em 15 min)`);
  clearTimeout(r.downTimer);
  r.downTimer = setTimeout(() => {
    r.downTimer = null;
    if (r.wsIds.size || !r.view || accountById(acc.id)?.mode !== 'browser') return;
    notifyDown(acc, 'A conexão da aba com o jogo caiu e não voltou em 1 minuto e meio. Tente recarregar a conta.');
  }, WS_GRACE_MS);
  if (r.wsDrops.length >= 4 && t - (r.flapWarnAt ?? 0) > 30 * 60_000) {
    r.flapWarnAt = t;
    notifyDown(acc, `A conexão com o jogo caiu ${r.wsDrops.length} vezes em 15 minutos. Se esta conta estiver aberta em outro lugar (Brave, celular), feche lá.`);
  }
}

// Diagnóstico da caça travada do Ultimate: foto da tela e o texto visível de cada parte da página
// (o jogo roda num iframe), em <dados do app>\diagnostico-fotos. Guarda as 30 mais recentes.
async function stallSnapshot(acc, wc) {
  if (wc.isDestroyed()) return;
  const dir = path.join(app.getPath('userData'), 'diagnostico-fotos');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
  const name = `${acc.name.replace(/[^\w-]+/g, '_')}-${stamp}`;
  try {
    const img = await wc.capturePage();
    if (!img.isEmpty()) fs.writeFileSync(path.join(dir, `${name}.jpg`), img.resize({ width: Math.min(1280, img.getSize().width) }).toJPEG(70));
  } catch {
    // sem foto
  }
  const texts = [];
  for (const f of wc.mainFrame.framesInSubtree) {
    try {
      const t = await f.executeJavaScript(`(() => {
        const vis = (el) => el && el.offsetParent !== null;
        const dialogs = [...document.querySelectorAll('[role=dialog], dialog[open], .modal, [class*=modal], [class*=popup], [class*=overlay]')]
          .filter(vis).map((d) => d.innerText.replace(/\\s+/g, ' ').trim().slice(0, 300)).filter(Boolean).slice(0, 5);
        return { url: location.pathname, vis: document.visibilityState, focus: document.hasFocus(), dialogs,
          body: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 800) };
      })()`, true);
      texts.push(t);
    } catch {
      // frame que não deixou ler
    }
  }
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(texts, null, 1));
  diag(acc, `caça travada: foto e texto salvos em diagnostico-fotos\\${name}`);
  const old = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort();
  for (const f of old.slice(0, Math.max(0, old.length - 30))) {
    fs.rmSync(path.join(dir, f), { force: true });
    fs.rmSync(path.join(dir, f.replace(/\.jpg$/, '.json')), { force: true });
  }
}

// Para o diagnóstico: a janela do IdleHub e a aba da conta estão na tela?
function screenState(r) {
  if (!win || win.isDestroyed()) return 'sem janela';
  const w = win.isMinimized() ? 'janela minimizada' : !win.isVisible() ? 'janela escondida' : ghost ? 'janela invisível (bandeja)' : win.isFocused() ? 'janela em foco' : 'janela aberta sem foco';
  return `${w}, conta ${r.shown ? 'na tela' : 'fora da tela'}`;
}

// Registro de diagnóstico (sempre ligado, pequeno): quedas de conexão, lotes do Ultimate, recarregamentos e avisos.
// Fica em <dados do app>\diagnostico.log (e diagnostico.1.log, o anterior); serve para entendermos problemas depois.
const DIAG_MAX = 1024 * 1024;
let diagFile = null;
function diag(acc, text) {
  if (TEST) return;
  try {
    diagFile ??= path.join(app.getPath('userData'), 'diagnostico.log');
    let size = 0;
    try {
      size = fs.statSync(diagFile).size;
    } catch {
      size = 0;
    }
    if (size > DIAG_MAX) fs.renameSync(diagFile, diagFile.replace(/\.log$/, '.1.log'));
    const at = new Date().toLocaleString('pt-BR');
    fs.appendFileSync(diagFile, `${at} ${acc ? `[${acc.name}] ` : ''}${text}\n`);
  } catch {
    // diagnóstico nunca pode atrapalhar
  }
}

// Escuta as mensagens do WebSocket do jogo pela própria aba (só leitura), para o painel.
function tapGameSocket(acc, wc) {
  const r = runtime(acc);
  try {
    wc.debugger.attach('1.3');
  } catch {
    return;
  }
  // Só interessam as mensagens do WebSocket: não guarda na memória o conteúdo das imagens e arquivos baixados.
  wc.debugger.sendCommand('Network.enable', { maxResourceBufferSize: 1_000_000, maxTotalBufferSize: 2_000_000 }).catch(() => {});
  wc.debugger.on('message', (_e, method, params) => {
    if (method === 'Network.webSocketCreated') {
      try {
        if (new URL(params.url).hostname.endsWith(GAME_HOST)) {
          r.wsIds.add(params.requestId);
          r.stats.reset();
          if (r.downTimer) {
            clearTimeout(r.downTimer);
            r.downTimer = null;
            diag(acc, `conexão do jogo voltou em ${Math.round((Date.now() - (r.wsClosedAt ?? Date.now())) / 1000)} s`);
          } else diag(acc, 'conexão do jogo aberta');
        }
      } catch {
        // URL estranha: ignora
      }
    } else if (method === 'Network.webSocketFrameSent' && r.wsIds.has(params.requestId)) {
      r.recorder?.ws('envio', params.response?.payloadData);
    } else if (method === 'Network.webSocketFrameReceived' && r.wsIds.has(params.requestId)) {
      r.gameOnline = true;
      const text = params.response?.payloadData;
      r.recorder?.ws('recebido', text);
      if (typeof text !== 'string' || text.length > 2_000_000 || text.startsWith('{"t":"campo",')) return;
      try {
        r.stats.handle(JSON.parse(text));
      } catch {
        // mensagem que não é JSON
      }
    } else if (method === 'Network.webSocketClosed' && r.wsIds.has(params.requestId)) {
      r.wsIds.delete(params.requestId);
      if (!r.wsIds.size) {
        r.gameOnline = false;
        if (accountById(acc.id)?.mode === 'browser') wsDown(acc, r);
      }
    }
  });
}

// Ultimate PokeIdle: lê (só leitura) as respostas que o jogo recebe do servidor, para o painel.
// Lidas: resultado da caça automática, gold atual e perfil. Login (/api/auth/) nunca é lido.
// Drops em formato ainda não visto vão para <dados do app>\estudo-ultimate.jsonl (pequeno), para conferirmos.
const ULTIMATE_PATHS = ['/api/idle/batch', '/api/home/me', '/api/account/trainer-profile', '/api/character/summary'];
const STUDY_MAX = 2 * 1024 * 1024;
function tapUltimate(acc, wc) {
  const r = runtime(acc);
  const file = path.join(app.getPath('userData'), 'estudo-ultimate.jsonl');
  const pending = new Map();
  const study = (obj) => {
    let size = 0;
    try {
      size = fs.statSync(file).size;
    } catch {
      size = 0;
    }
    if (DEBUG && size < STUDY_MAX) fs.appendFile(file, `${JSON.stringify({ t: Date.now(), acc: acc.name, ...obj })}\n`, () => {});
  };
  try {
    wc.debugger.attach('1.3');
  } catch {
    return;
  }
  wc.debugger.sendCommand('Network.enable', { maxResourceBufferSize: 8_000_000, maxTotalBufferSize: 32_000_000 }).catch(() => {});
  wc.debugger.on('message', async (_e, method, p) => {
    try {
      if (method === 'Network.requestWillBeSent') {
        const u = new URL(p.request.url);
        if (!u.hostname.endsWith(ULTIMATE_HOST) || !u.pathname.startsWith('/api/')) return;
        const panel = ULTIMATE_PATHS.some((x) => u.pathname.startsWith(x)) || u.pathname.startsWith('/api/idle/sessions/current');
        if (panel || r.recorder) pending.set(p.requestId, { where: u.pathname, full: u.pathname + u.search, method: p.request.method, body: p.request.postData, panel });
      } else if (method === 'Network.responseReceived' && pending.has(p.requestId)) {
        pending.get(p.requestId).status = p.response.status;
      } else if (method === 'Network.loadingFinished' && pending.has(p.requestId)) {
        const req = pending.get(p.requestId);
        const where = req.where;
        pending.delete(p.requestId);
        const res = await wc.debugger.sendCommand('Network.getResponseBody', { requestId: p.requestId }).catch(() => null);
        const text = res && !res.base64Encoded ? res.body : null;
        r.recorder?.api(req.method, req.full, req.body, req.status, text);
        if (!req.panel || !text || text.length > 8_000_000) return;
        const data = JSON.parse(text);
        if (where.startsWith('/api/idle/sessions/current')) {
          // Diagnóstico: o servidor diz se a caça está ativa e se está "suspensa" (fora de primeiro plano).
          const fg = data?.session?.foreground_batch ?? data?.foreground_batch ?? {};
          const now = `ativa=${data?.active === true && data?.session?.active !== false} suspensa=${fg.suspended === true}`;
          r.serverHunt = { active: data?.active === true && data?.session?.active !== false, at: Date.now() };
          if (now !== r.idleState) {
            r.idleState = now;
            diag(acc, `servidor: caça ${now}${fg.suspended_at ? ` (desde ${fg.suspended_at})` : ''} · ${screenState(r)}`);
          }
          return;
        }
        r.stats.handleApi(where, data);
        for (const [type, c] of Object.entries(r.stats.captureShapes ?? {})) {
          if (c.logged) continue;
          c.logged = true;
          diag(acc, `formato da captura ${type}: ivs=${c.ivs ? 'sim' : 'NÃO'} · ${c.text}`);
        }
        if (where.startsWith('/api/idle/batch')) {
          r.gameOnline = true;
          if (Array.isArray(data.reports) && data.reports.length) {
            const now = Date.now();
            const gap = r.lastBatchAt ? now - r.lastBatchAt : null;
            if (gap !== null && gap < 10 * 60_000 && !r.skipGap) r.batchGaps = [...(r.batchGaps ?? []), gap].slice(-15);
            r.skipGap = false;
            r.lastBatchAt = now;
            if (r.stallReloads) diag(acc, `caça voltou depois de ${r.stallReloads} recarregamento(s)`);
            r.stallReloads = 0;
            diag(acc, `lote de caça: ${data.reports.length} batalhas${gap !== null ? `, ${Math.round(gap / 1000)} s depois do anterior` : ''} (recarrega após ${Math.round(reloadWindow(r) / 60_000)} min sem lote) · ${screenState(r)}`);
          }
          const odd = (Array.isArray(data.reports) ? data.reports : [])
            .map((x) => x?.overworld_feed)
            .filter((f) => f && ((Array.isArray(f.drops) && f.drops.length) || f.egg || f.halloweenCandy))
            .map((f) => ({ drops: f.drops, egg: f.egg, candy: f.halloweenCandy }));
          if (odd.length || data.legendary_item_announcements?.length || data.shiny_announcements?.length) {
            study({ kind: 'drops', odd: odd.slice(0, 20), legendary: data.legendary_item_announcements, shiny: data.shiny_announcements });
          }
        }
      } else if (method === 'Network.loadingFailed') {
        pending.delete(p.requestId);
      }
    } catch {
      // resposta que não é JSON: ignora
    }
  });
}
function destroyView(acc) {
  const r = rt.get(acc.id);
  if (!r?.view) return;
  const view = r.view;
  r.view = null;
  r.shown = false;
  r.zoomNow = null;
  r.recorder?.stop();
  r.recorder = null;
  clearTimeout(r.downTimer);
  r.downTimer = null;
  r.auto?.stop();
  r.auto = null;
  r.wsIds.clear();
  r.gameOnline = false;
  try {
    win?.contentView.removeChildView(view);
  } catch {
    // não estava na janela
  }
  if (!view.webContents.isDestroyed()) view.webContents.close();
}

// ---------- congelar tela ----------

async function setFrozen(id, value) {
  const acc = accountById(id);
  if (!acc) return;
  const r = runtime(acc);
  if (value && r.view && !r.view.webContents.isDestroyed()) {
    try {
      const img = await r.view.webContents.capturePage();
      if (!img.isEmpty()) {
        r.snapshot = `data:image/jpeg;base64,${img.toJPEG(70).toString('base64')}`;
        r.snapshotAt = Date.now();
      }
    } catch {
      // sem foto: fica só o aviso
    }
  }
  acc.frozen = !!value;
  saveAccounts();
  layout();
}

// ---------- modo leve ----------

// Lê ou grava o localStorage do jogo no perfil da conta, sem abrir o jogo de verdade.
async function withGameStorage(acc, script) {
  const helper = new BrowserWindow({ show: false, webPreferences: { session: sessionOf(acc), contextIsolation: true, sandbox: true } });
  try {
    // Qualquer página do mesmo domínio enxerga o mesmo localStorage; robots.txt é leve.
    await helper.loadURL(`${new URL(acc.url).origin}/robots.txt`).catch(() => {});
    return await helper.webContents.executeJavaScript(script, true);
  } finally {
    helper.destroy();
  }
}

async function readGameSession(acc) {
  return withGameStorage(acc, `(() => ({ sessao: localStorage.getItem('sessao'), device: localStorage.getItem('id-dispositivo') }))()`);
}

async function writeGameToken(acc, nick, token) {
  const data = JSON.stringify({ nick, token });
  await withGameStorage(
    acc,
    `(() => { const s = JSON.parse(localStorage.getItem('sessao') || 'null');
      if (s && s.nick === ${JSON.stringify(nick)}) { s.token = ${JSON.stringify(token)}; localStorage.setItem('sessao', JSON.stringify(s)); }
      else localStorage.setItem('sessao', ${JSON.stringify(data)}); return true; })()`,
  );
}

// Conta "em pausa": não conecta, não abre o jogo e não reconecta sozinha (botão ⏸ de cada conta).
// Com o ajuste startPaused, o IdleHub já abre com TODAS em pausa, porque a mesma conta pode estar rodando
// em outro computador (ex.: no trabalho, 24/7); você liga na mão (Conectar) só as deste computador.
// O estado fica só na memória: pausar não é salvo, ao abrir de novo vale o ajuste.
function pauseAccount(id) {
  const acc = accountById(id);
  if (!acc) return;
  const r = runtime(acc);
  if (r.paused) return;
  r.paused = true;
  r.light?.stop();
  r.light = null;
  r.lightStatus = 'idle';
  r.lightMessage = null;
  destroyView(acc);
  r.stats.reset();
  diag(acc, 'conta pausada (não conecta até você mandar)');
  layout();
  pushState();
}

async function resumeAccount(id) {
  const acc = accountById(id);
  if (!acc) return;
  const r = runtime(acc);
  if (!r.paused) return;
  r.paused = false;
  diag(acc, 'conta retomada (conectando)');
  if (acc.mode === 'light' && isPokeidle(acc)) {
    acc.mode = 'browser'; // setMode só age quando o modo muda
    await setMode(acc.id, 'light');
  } else {
    acc.mode = 'browser';
    ensureView(acc);
  }
  layout();
  pushState();
}

function togglePause(id) {
  const acc = accountById(id);
  if (!acc) return;
  return runtime(acc).paused ? resumeAccount(id) : pauseAccount(id);
}

async function setMode(id, mode) {
  const acc = accountById(id);
  if (!acc || (mode !== 'browser' && mode !== 'light') || acc.mode === mode) return;
  if (mode === 'light' && !isPokeidle(acc)) throw new Error('O modo leve só existe para o pokeidle.io.');
  const r = runtime(acc);
  // Trocar de modo com a conta pausada só anota a escolha: ela só conecta quando você clicar em Conectar.
  if (r.paused) {
    acc.mode = mode;
    saveAccounts();
    layout();
    pushState();
    return;
  }
  if (mode === 'light') {
    // A aba precisa fechar antes: o jogo só aceita uma conexão por conta.
    destroyView(acc);
    acc.mode = 'light';
    saveAccounts();
    r.stats.reset();
    r.lightStatus = 'connecting';
    r.lightMessage = 'Lendo a sessão do jogo…';
    layout();
    let stored;
    try {
      stored = await readGameSession(acc);
    } catch (err) {
      stored = null;
      r.lightMessage = `Não consegui ler a sessão (${err.message}).`;
    }
    if (acc.mode !== 'light') return;
    let sess = null;
    try {
      const parsed = JSON.parse(stored?.sessao ?? 'null');
      if (parsed && typeof parsed.nick === 'string' && typeof parsed.token === 'string' && parsed.token.length >= 8) sess = parsed;
    } catch {
      sess = null;
    }
    if (!sess) {
      r.lightStatus = 'stopped';
      r.lightMessage = 'Esta conta não está logada no jogo. Volte ao modo navegador, entre no jogo e ligue o modo leve de novo.';
      pushState();
      return;
    }
    let device = stored.device;
    if (!device || !/^[a-zA-Z0-9-]{8,64}$/.test(device)) device = crypto.randomUUID();
    r.light = new LightClient({
      origin: GAME,
      nick: sess.nick,
      token: sess.token,
      device,
      userAgent: sessionOf(acc).getUserAgent(),
      onMessage: (msg) => r.stats.handle(msg),
      onStatus: (state, message) => {
        const before = r.lightStatus;
        r.lightStatus = state;
        r.lightMessage = message;
        if ((state === 'stopped' || (state === 'reconnecting' && before === 'online')) && message) notifyDown(acc, message);
        pushState();
      },
      onToken: (token) => {
        writeGameToken(acc, sess.nick, token).catch(() => {});
      },
    });
    r.light.start();
  } else {
    r.light?.stop();
    r.light = null;
    r.lightStatus = 'idle';
    r.lightMessage = null;
    r.stats.reset();
    acc.mode = 'browser';
    saveAccounts();
    ensureView(acc);
  }
  layout();
}

// ---------- extensões do Chrome ----------

function extensionsApi(ses) {
  return ses.extensions ?? ses; // Electron novo: ses.extensions; antigo: na própria sessão
}

async function loadExtensionInto(ses, dir) {
  try {
    return await extensionsApi(ses).loadExtension(dir, { allowFileAccess: true });
  } catch (err) {
    console.warn(`[extensões] não carregou ${dir}: ${err.message}`);
    return null;
  }
}

async function addExtension() {
  const res = await dialog.showOpenDialog(win, {
    title: 'Escolha a pasta da extensão (a que tem o manifest.json)',
    properties: ['openDirectory'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const dir = res.filePaths[0];
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  } catch {
    throw new Error('Essa pasta não tem um manifest.json. Escolha a pasta da versão da extensão.');
  }
  if (settings.extensions.some((e) => e.path === dir)) return null;
  let name = String(manifest.name ?? path.basename(dir));
  if (name.startsWith('__MSG_')) name = path.basename(path.dirname(dir));
  settings.extensions.push({ path: dir, name: name.slice(0, 60) });
  saveSettings();
  for (const acc of accounts) await loadExtensionInto(sessionOf(acc), dir);
  // As abas abertas precisam recarregar para a extensão entrar.
  for (const acc of accounts) reloadAccount(acc.id);
  pushState();
  return name;
}

function removeExtension(dir) {
  settings.extensions = settings.extensions.filter((e) => e.path !== dir);
  saveSettings();
  for (const acc of accounts) {
    const api = extensionsApi(sessionOf(acc));
    for (const ext of api.getAllExtensions?.() ?? []) if (ext.path === dir) api.removeExtension(ext.id);
    reloadAccount(acc.id);
  }
  pushState();
}

// ---------- avisos ----------

const EVENT_TEXT = {
  'shiny-seen': (e) => ['✨ Shiny apareceu!', e.name ? `Um ${e.name} shiny apareceu.` : 'Um shiny apareceu.'],
  'shiny-caught': (e) => ['✨ Shiny capturado!', `${e.name ? `${e.name} shiny` : 'Um shiny'} foi capturado${scoreText(e.mon) ? ` (${scoreText(e.mon)})` : ''}.`],
  'good-caught': (e) => ['⭐ Boa captura!', `${e.name ?? 'Pokémon'} com ${scoreText(e.mon)}.`],
  rare: (e) => ['💎 Drop raro!', `${e.qty > 1 ? `${e.qty}× ` : ''}${e.name}`],
  sale: (e) => ['💰 Venda no mercado', `${e.text} vendido por ${e.value.toLocaleString('pt-BR')} ${e.gems ? 'gemas' : 'gold'}.`],
  pm: (e) => [`✉️ Mensagem de ${e.from}`, e.text],
  low: (e) => ['🎒 Estoque baixo', e.text],
  faint: (e) => ['💀 Pokémon desmaiou', e.name ? `${e.name} desmaiou.` : 'Seu Pokémon desmaiou.'],
  down: (e) => [e.title ?? '⚠️ Conta desconectada', e.text],
  auto: (e) => ['🤖 Automação', e.text],
};

// O Ultimate para de caçar se a janela some de verdade (o jogo fica "em segundo plano").
// Então, com conta do Ultimate aberta, "fechar" deixa a janela invisível, fora da barra e sem pegar cliques.
let ghost = false;
const windowSeen = () => !!win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && !ghost;
const ultimateRunning = () => accounts.some((a) => isUltimate(a) && rt.get(a.id)?.view);
function hideToTray() {
  if (!win || win.isDestroyed()) return;
  if (!ultimateRunning()) {
    win.hide();
    return;
  }
  ghost = true;
  win.setOpacity(0);
  win.setSkipTaskbar(true);
  win.setIgnoreMouseEvents(true);
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.showInactive();
  win.blur();
  layout(); // tira os jogos da vista: na bandeja não precisam desenhar
}

function showWindow() {
  if (!win) return;
  tray?.shiny(false);
  if (ghost) {
    ghost = false;
    win.setIgnoreMouseEvents(false);
    win.setSkipTaskbar(false);
    win.setOpacity(1);
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  layout();
}

// ---------- imagens (PokéSprite, ver sprites.js) ----------
// Caminho da imagem de um aviso: o Pokémon do shiny/desmaio ou o item do drop.
function eventImage(ev) {
  if (!settings.sprites || !ev?.name) return null;
  if (ev.kind === 'shiny-seen' || ev.kind === 'shiny-caught') return sprites.monPath({ name: ev.name, species: ev.mon?.species, shiny: true });
  if (ev.kind === 'good-caught') return sprites.monPath({ name: ev.name, species: ev.mon?.species });
  if (ev.kind === 'faint') return sprites.monPath({ name: ev.name });
  if (ev.kind === 'rare') return sprites.itemPath(ev.name);
  return null;
}

// Aviso do sistema, com a foto do Pokémon quando há (baixa a imagem se ainda não tiver; no máximo 3 s de espera).
async function showNotice(img, opts, wire) {
  if (img && spriteServer) {
    const file = await Promise.race([spriteServer.file(img), new Promise((r) => setTimeout(() => r(null), 3000))]).catch(() => null);
    if (file) opts.icon = file;
  }
  const n = new Notification(opts);
  wire(n);
  n.show();
}

// Acrescenta "img" (sprite://…) aos Pokémon e itens que a interface mostra.
function withSprites(stats) {
  if (!settings.sprites) return stats;
  const mon = (m) => (m ? { ...m, img: sprites.spriteUrl(sprites.monPath(m)) } : m);
  const item = (d) => ({ ...d, img: sprites.spriteUrl(sprites.itemPath(d.name ?? d.label)) });
  return {
    ...stats,
    active: mon(stats.active),
    wild: mon(stats.wild),
    team: Array.isArray(stats.team) ? stats.team.map(mon) : stats.team,
    caught: Array.isArray(stats.caught) ? stats.caught.map(mon) : stats.caught,
    drops: Array.isArray(stats.drops) ? stats.drops.map(item) : stats.drops,
    rare: Array.isArray(stats.rare) ? stats.rare.map(item) : stats.rare,
    bag: Array.isArray(stats.bag) ? stats.bag.map(item) : stats.bag,
  };
}

const MAX_CAPTURES = 100; // guardadas por conta
const newest = (a, b) => b.at - a.at;

function onGameEvent(id, ev) {
  const acc = accountById(id);
  if (!acc) return;
  const r = runtime(acc);
  const [title, body] = EVENT_TEXT[ev.kind]?.(ev) ?? [ev.kind, ''];
  const img = eventImage(ev);
  const item = { at: Date.now(), kind: ev.kind, title, body, img: sprites.spriteUrl(img) };
  if (ev.mon) {
    r.captures.unshift({ ...item, id: crypto.randomUUID().slice(0, 8), mon: ev.mon });
    r.captures.length = Math.min(r.captures.length, MAX_CAPTURES);
    r.capturesSaved = false;
  } else {
    r.events.unshift(item);
    r.events.length = Math.min(r.events.length, 100);
  }
  if (!settings.notify[ev.kind] || TEST) return;
  const label = r.stats.profile.nick ? `${acc.name} (${r.stats.profile.nick})` : acc.name;
  if (ev.kind === 'shiny-seen' || ev.kind === 'shiny-caught') tray?.shiny(!win?.isFocused());
  if (Notification.isSupported()) showNotice(img, { title: `${title} — ${label}`, body, silent: true }, (n) => {
    n.on('click', () => {
      selected = { id, page: acc.mode === 'browser' && ev.kind === 'pm' ? 'game' : 'panel' };
      showWindow();
      layout();
    });
  });
  if (settings.sound) win?.webContents.send('sound', ev.kind);
}

// ---------- passe de batalha (pokeidle.io) ----------
// O jogo resgata o passe mandando {"t":"passe.resgatar"} pelo WebSocket (visto na gravação de 10/12).
// Modo leve: o IdleHub manda essa mesma mensagem. Modo navegador: clica nos botões do jogo,
// como você faria (abre o passe, clica no prêmio pronto, "Incrível!" e fecha).
const PASSE_WORLD = 4646;
const PASSE_RETRY_MS = 10 * 60_000;
const PASSE_CLICKS = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = document.querySelector('#btn-passe');
  if (!btn) return 'sem-botao';
  if (!btn.classList.contains('tem-premio')) return 'nada';
  btn.click();
  let card = null;
  for (let i = 0; i < 24 && !card; i++) { await wait(250); card = document.querySelector('#ps-estrada .ps-cartao.pronto'); }
  if (!card) { document.querySelector('#modal-fechar')?.click(); return 'sem-cartao'; }
  card.click();
  for (let i = 0; i < 24; i++) {
    await wait(250);
    const ok = document.querySelector('#ps-abrir-ok');
    if (ok && ok.offsetParent !== null) { ok.click(); break; }
  }
  await wait(500);
  document.querySelector('#modal-fechar')?.click();
  return 'ok';
})()`;

function passeTick() {
  if (TEST) return;
  const now = Date.now();
  for (const acc of accounts) {
    if (!isPokeidle(acc) || !autoPasseOf(acc)) continue;
    const r = runtime(acc);
    const s = r.stats;
    if (!s.ready || s.passeUltimo === null || s.passeDone(now)) continue; // ainda sem dados, ou já pegou hoje
    if (now - (r.passeTryAt ?? 0) < PASSE_RETRY_MS) continue;
    if (acc.mode === 'light') {
      if (!r.light || r.lightStatus !== 'online') continue;
      r.passeTryAt = now;
      r.light.send({ t: 'passe.resgatar' });
    } else {
      const wc = r.view?.webContents;
      if (!wc || wc.isDestroyed() || !r.gameOnline || r.recordWanted) continue; // não mexe enquanto você grava
      r.passeTryAt = now;
      wc.executeJavaScriptInIsolatedWorld(PASSE_WORLD, [{ code: PASSE_CLICKS }]).catch(() => {});
    }
  }
}

// ---------- mandar mensagens ao jogo (pokeidle.io) ----------
// Modo leve: pela conexão do próprio IdleHub. Modo navegador: pela conexão da página do jogo —
// o IdleHub "pega" o WebSocket do jogo na próxima mensagem que ele mandar (o ping sai a cada poucos segundos).
const WS_HOOK = `(() => {
  if (!window.__phWsHook) {
    window.__phWsHook = true;
    const orig = WebSocket.prototype.send;
    WebSocket.prototype.send = function (d) {
      try { if (String(this.url).includes('pokeidle.io')) window.__phWs = this; } catch {}
      return orig.call(this, d);
    };
  }
  return !!(window.__phWs && window.__phWs.readyState === 1);
})()`;
async function gameSend(acc, obj) {
  const r = runtime(acc);
  if (acc.mode === 'light') {
    if (!r.light || r.lightStatus !== 'online') return false;
    r.light.send(obj);
    return true;
  }
  const wc = r.view?.webContents;
  if (!wc || wc.isDestroyed() || !r.gameOnline) return false;
  const code = `(() => { const w = window.__phWs; if (!w || w.readyState !== 1) return false; w.send(${JSON.stringify(JSON.stringify(obj))}); return true; })()`;
  try {
    if (!(await wc.executeJavaScript(WS_HOOK))) return false;
    return (await wc.executeJavaScript(code)) === true;
  } catch {
    return false;
  }
}

const restock = new Restock({
  enabled: (acc, key) => restockOf(acc)[key],
  stats: (acc) => runtime(acc).stats,
  send: gameSend,
  event: (acc, text) => {
    onGameEvent(acc.id, { kind: 'auto', text });
    pushState();
  },
});
// Vigia das contas do pokeidle.io (tela, evento, caça parada, "Jogar aqui", /hunt): ver watch.js.
const watch = new GameWatch({
  accounts: () => (TEST ? [] : accounts),
  runtime,
  wc: (acc) => rt.get(acc.id)?.view?.webContents ?? null,
  isPokeidle,
  settings: () => settings,
  reload: (acc, why) => reloadAccount(acc.id, false, why),
  event: (acc, text) => {
    onGameEvent(acc.id, { kind: 'auto', text });
    pushState();
  },
  notify: (acc, text) => notifyDown(acc, text, '⚠️ Confira a conta'),
  diag,
});

// Aviso de versão nova: lê o package.json do GitHub a cada 6 h. Não baixa nem instala nada.
const UPDATE_SOURCE = 'mdza1/Idle-hub'; // repositório do IdleHub no GitHub
let updateInfo = null;
async function checkUpdate() {
  if (!UPDATE_SOURCE || TEST) return;
  try {
    const res = await net.fetch(`https://raw.githubusercontent.com/${UPDATE_SOURCE}/main/package.json`, { cache: 'no-store' });
    if (!res.ok) return;
    const version = String((await res.json())?.version ?? '');
    updateInfo = newerVersion(version, app.getVersion()) ? { version, url: `https://github.com/${UPDATE_SOURCE}` } : null;
    pushState();
  } catch (e) {
    diag(null, `aviso de versão: ${e.message}`);
  }
}

function restockTick() {
  if (TEST) return;
  for (const acc of accounts) {
    if (!isPokeidle(acc)) continue;
    const r = runtime(acc);
    const online = acc.mode === 'light' ? r.lightStatus === 'online' : r.gameOnline && !r.recordWanted;
    if (!online) continue;
    restock.tick(acc).catch(() => {});
  }
}

const lastDownAt = new Map();
function notifyDown(acc, text, title = null) {
  const now = Date.now();
  if (now - (lastDownAt.get(acc.id) ?? 0) < 60_000) return;
  lastDownAt.set(acc.id, now);
  diag(acc, `AVISO ${title ?? 'conta desconectada'}: ${text}`);
  onGameEvent(acc.id, { kind: 'down', text, title });
}

// ---------- janela e layout ----------

// Largura (em pixels do jogo) que cabe na área: abaixo disso o jogo esconde os painéis laterais.
const FOCUS_WIDTH = 1900;
const GRID_WIDTH = 1400;
const BIG_WIDTH = 1600;
let viewKey = '';

function applyZoom(acc, width, base) {
  const r = rt.get(acc.id);
  const wc = r?.view?.webContents;
  if (!wc || wc.isDestroyed()) return;
  const factor = Math.min(2, Math.max(0.25, Math.round((width / base) * (acc.zoom || 1) * 100) / 100));
  if (r.zoomNow === factor) return;
  r.zoomNow = factor;
  wc.setZoomFactor(factor);
}

// A interface mede onde cada jogo deve aparecer (grade, colunas, foco ou tela cheia) e manda as áreas;
// aqui só posicionamos as abas. Assim o visual pode mudar sem mexer em contas de pixels no main.
function placeViews() {
  if (!win || win.isDestroyed()) return;
  // Janela na bandeja (invisível) ou minimizada: ninguém está vendo, então nenhum jogo precisa desenhar.
  const seen = SMOKE || windowSeen();
  for (const a of accounts) {
    const r = rt.get(a.id);
    const view = r?.view;
    if (!view) continue;
    const rect = a.frozen || !seen ? null : viewRects[a.id];
    // Só mexe na aba quando o lugar dela muda (reposicionar à toa faz o jogo redesenhar).
    const place = rect ? `${rect.x},${rect.y},${rect.w},${rect.h}` : isUltimate(a) ? 'fora da vista' : 'fora da janela';
    const moved = r.placedView !== view || r.placed !== place;
    if (rect) {
      if (moved) {
        win.contentView.addChildView(view);
        view.setBounds({ x: rect.x, y: rect.y, width: rect.w, height: rect.h });
      }
      applyZoom(a, rect.w, rect.kind === 'full' ? FOCUS_WIDTH : rect.kind === 'big' ? BIG_WIDTH : GRID_WIDTH);
    } else if (isUltimate(a)) {
      // O Ultimate só avança a caça com a aba dentro da janela: fica nela, mas fora da vista. Ali ele desenha
      // ~1 quadro/s em vez de 60 e caça no mesmo ritmo (diagnóstico: 411 s por lote fora, 412 s na tela).
      // Se já esteve na tela, mantém o tamanho e o zoom que tinha: o jogo não precisa se rearrumar na ida nem na volta.
      if (moved) {
        const was = r.placedView === view ? view.getBounds() : null;
        const keep = was && was.width >= 300 && was.height >= 200;
        win.contentView.addChildView(view, 0);
        view.setBounds({ x: -4000, y: 0, width: keep ? was.width : 1280, height: keep ? was.height : 800 });
        if (!keep) applyZoom(a, 1280, GRID_WIDTH);
      }
    } else if (moved) {
      try {
        win.contentView.removeChildView(view);
      } catch {
        // já fora
      }
    }
    r.placedView = view;
    r.placed = place;
    r.shown = !!rect;
    perf.visibility(a.id, !!rect);
  }
}

// Esconder a conta da grade: ela continua rodando, só não ocupa espaço nem desenha a tela.
function setHidden(id, value) {
  const acc = accountById(id);
  if (!acc) return;
  acc.hidden = !!value;
  saveAccounts();
  diag(acc, value ? 'conta escondida da grade (continua rodando)' : 'conta de volta à grade');
  layout();
}

function setViewRects(rects) {
  const clean = {};
  if (rects && typeof rects === 'object') {
    for (const [id, v] of Object.entries(rects)) {
      if (!accountById(id) || !v) continue;
      const n = (x) => Math.max(0, Math.round(Number(x) || 0));
      const rect = { x: n(v.x), y: n(v.y), w: n(v.w), h: n(v.h), kind: ['full', 'big'].includes(v.kind) ? v.kind : 'cell' };
      if (rect.w >= 40 && rect.h >= 40) clean[id] = rect;
    }
  }
  viewRects = clean;
  placeViews();
}

function layout() {
  if (!win || win.isDestroyed()) return;
  // Trocou de página: esconde as abas até a interface mandar as áreas novas.
  const key = `${selected.page}:${selected.id}:${settings.layout}:${settings.focusId}`;
  if (key !== viewKey) {
    viewKey = key;
    viewRects = {};
  }
  placeViews();
  pushState();
}

function accountState(acc) {
  const r = runtime(acc);
  const stats = r.stats.view(EMPTY_CATALOG);
  let status;
  const game = gameOf(acc);
  if (r.paused) status = 'paused';
  else if (acc.mode === 'light') status = r.lightStatus;
  else if (game.ultimate && r.view && !r.pageError) {
    // Ultimate: só conta como online se chegou resultado de caça há pouco; sem nada há 40 s (ou mais, se os lotes forem espaçados) = parado.
    const last = Math.max(r.lastBatchAt ?? 0, r.ultSince ?? 0);
    const w = huntWindow(r);
    status = Date.now() - (r.lastBatchAt ?? 0) < w ? 'online' : Date.now() - last > w ? 'stopped' : 'loading';
  } else if (!game.pokeidle) status = r.pageError ? 'stopped' : r.pageLoaded ? 'online' : r.view ? 'loading' : 'idle';
  else status = r.gameOnline ? 'online' : r.view ? 'loading' : 'idle';
  return {
    id: acc.id,
    name: acc.name,
    game,
    loginName: acc.loginName ?? null,
    ultAuto: isUltimate(acc) ? ultAutoOf(acc) : null,
    autoPasse: isPokeidle(acc) ? autoPasseOf(acc) : null,
    restock: isPokeidle(acc) ? { ...restockOf(acc), job: restock.status(acc) } : null,
    watch: isPokeidle(acc) ? watch.view(r) : null,
    recording: r.recordWanted ? { clicks: r.recorder?.count ?? 0, since: r.recorder?.startedAt ?? null } : null,
    mode: acc.mode,
    muted: !!acc.muted,
    zoom: acc.zoom || 1,
    frozen: !!acc.frozen,
    hidden: !!acc.hidden,
    gameMode: acc.gameMode ?? null,
    bgUltra: perf.inBgUltra(acc.id),
    nextReload: perf.nextReload(acc.id),
    snapshotAt: acc.frozen ? r.snapshotAt : 0,
    metrics: perf.metrics.byAccount[acc.id] ?? null,
    status,
    message: r.paused
      ? 'Em pausa: clique em Conectar para a conta entrar no jogo. (Não reconecta sozinha, para não brigar com a mesma conta aberta em outro computador.)'
      : (acc.mode === 'light' ? r.lightMessage : r.pageError
        ?? (isUltimate(acc) && status === 'stopped' ? `Sem caçar há mais de ${secs(huntWindow(r))} (Auto Hunt desligado ou conexão caiu). O IdleHub tenta recarregar sozinho.` : null)),
    stats: withSprites(stats),
    events: [...r.captures.slice(0, 20), ...r.events.slice(0, 20)].sort(newest).slice(0, 20),
  };
}

function activity() {
  // As capturas têm espaço próprio: muitos avisos comuns não empurram um shiny para fora da lista.
  const all = [];
  const caught = [];
  for (const acc of accounts) {
    const r = rt.get(acc.id);
    const tag = { account: acc.name, accountId: acc.id };
    for (const e of r?.events ?? []) all.push({ ...e, ...tag });
    for (const e of r?.captures ?? []) caught.push({ ...e, ...tag });
  }
  return [...all.sort(newest).slice(0, 200), ...caught.sort(newest).slice(0, 100)].sort(newest);
}

function onlineIds() {
  return accounts.filter((a) => accountState(a).status === 'online').map((a) => a.id);
}

function snapshot() {
  const states = accounts.map(accountState);
  const autoDone = Object.fromEntries(states.filter((s) => s.stats.passeDone).map((s) => [s.id, ['passe']]));
  return {
    selected,
    settings: { ...settings, reloadChoices: RELOAD_CHOICES, ramChoices: RAM_CHOICES, retakeChoices: RETAKE_CHOICES, gameModes: Object.keys(GAME_MODES) },
    trackersBlocked,
    update: updateInfo,
    version: app.getVersion(),
    theme: themeNow(),
    presets: GAME_PRESETS,
    skins: SKINS,
    platform: platform.info(),
    max: MAX_ACCOUNTS,
    accounts: states,
    metrics: { ...perf.metrics.total, pc: perf.metrics.pc },
    history: history.view(30),
    goals: objectives.view(accounts.map((a) => a.id), autoDone),
    activity: activity(),
    reportOpen: !!reportWin,
  };
}

let bgNow = null;
// Atualização de rotina (a cada 2 s). Sem ninguém olhando (bandeja ou minimizado, sem relatório aberto), só a cada 10 s.
let idleTicks = 0;
function routinePush() {
  if (!TEST && !reportWin && !windowSeen() && ++idleTicks % 5) return;
  pushState();
}
function pushState() {
  const s = snapshot();
  const bg = THEME_BG[s.theme];
  if (bg !== bgNow) {
    bgNow = bg;
    win?.setBackgroundColor(bg);
    reportWin?.setBackgroundColor(bg);
  }
  if (win && !win.isDestroyed()) win.webContents.send('state', s);
  if (reportWin && !reportWin.isDestroyed()) reportWin.webContents.send('state', s);
  updateTray(s);
  updateSleepBlock(s);
}

function updateTray(s) {
  if (!tray) return;
  const total = s.accounts.length;
  const online = s.accounts.filter((a) => a.status === 'online').length;
  const down = s.accounts.some((a) => a.status === 'stopped' || a.status === 'reconnecting');
  tray.update(total ? `${online} de ${total} contas online` : 'Nenhuma conta', down ? 'down' : online < total ? 'warn' : 'ok');
}

// Impede o PC de suspender enquanto alguma conta estiver online.
function updateSleepBlock(s) {
  const want = settings.preventSleep && s.accounts.some((a) => a.status === 'online');
  if (want && sleepBlocker === null) sleepBlocker = powerSaveBlocker.start('prevent-app-suspension');
  else if (!want && sleepBlocker !== null) {
    powerSaveBlocker.stop(sleepBlocker);
    sleepBlocker = null;
  }
}

// As janelas da interface têm acesso aos comandos do IdleHub: nunca podem sair dos arquivos do app.
// Links viram navegador externo (só http/https); qualquer outra navegação é bloqueada.
function lockToApp(w) {
  const wc = w.webContents;
  wc.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) e.preventDefault();
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createWindow(hidden) {
  win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 900,
    minHeight: 560,
    title: 'IdleHub',
    icon: appIcon(64, 'ok', settings.skin),
    backgroundColor: THEME_BG[themeNow()],
    autoHideMenuBar: true,
    show: !hidden && !SMOKE,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  lockToApp(win);
  win.on('resize', placeViews); // a interface mede de novo sozinha e manda as áreas
  for (const ev of ['show', 'hide', 'minimize', 'restore']) win.on(ev, layout);
  win.on('close', (e) => {
    // Fechar só esconde: as contas continuam rodando na bandeja.
    if (!quitting && settings.closeToTray && tray) {
      e.preventDefault();
      hideToTray();
    }
  });
  win.on('closed', () => {
    win = null;
  });
}

// ---------- relatório flutuante ----------

function toggleReport(open = !reportWin) {
  if (!open) {
    reportWin?.close();
    return;
  }
  if (reportWin) {
    reportWin.show();
    return;
  }
  const b = settings.report.bounds;
  reportWin = new BrowserWindow({
    width: b?.width ?? 360,
    height: b?.height ?? 520,
    x: b?.x,
    y: b?.y,
    minWidth: 280,
    minHeight: 200,
    title: 'IdleHub · Relatório',
    icon: appIcon(64, 'ok', settings.skin),
    alwaysOnTop: true,
    autoHideMenuBar: true,
    minimizable: false,
    maximizable: false,
    backgroundColor: THEME_BG[themeNow()],
    show: !SMOKE,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  reportWin.loadFile(path.join(__dirname, 'ui', 'report.html'));
  lockToApp(reportWin);
  const remember = () => {
    if (reportWin && !reportWin.isDestroyed()) {
      settings.report.bounds = reportWin.getBounds();
      saveSettings();
    }
  };
  reportWin.on('moved', remember);
  reportWin.on('resized', remember);
  reportWin.on('closed', () => {
    reportWin = null;
    settings.report.open = false;
    saveSettings();
    pushState();
  });
  settings.report.open = true;
  saveSettings();
  pushState();
}

// ---------- iniciar com o Windows ----------

function applyLoginItem() {
  if (TEST) return;
  platform.setOpenAtLogin(!!settings.openAtLogin);
}

// ---------- IPC ----------

const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const RETAKE_CHOICES = [0, 5, 10, 15, 30, 60];
const PAGES = ['game', 'panel', 'overview', 'grid', 'history', 'goals', 'activity', 'settings'];

const handlers = {
  state: () => snapshot(),
  add: (name, url) => addAccount(name, url),
  views: (rects) => setViewRects(rects),
  setGame: async (id, url) => {
    const acc = accountById(id);
    const site = cleanUrl(url);
    if (!acc) return;
    if (!site) throw new Error('Endereço inválido.');
    acc.url = site;
    saveAccounts();
    const r = runtime(acc);
    if (!isPokeidle(acc) && acc.mode === 'light') await setMode(id, 'browser');
    destroyView(acc); // a aba nova escuta (ou não) o jogo conforme o site
    r.stats = makeStats(acc, null);
    r.pageError = null;
    ensureView(acc);
    layout();
  },
  remove: (id) => removeAccount(id),
  move: (id, delta) => moveAccount(id, delta),
  rename: (id, name) => {
    const acc = accountById(id);
    if (!acc) return;
    acc.name = String(name ?? '').trim().slice(0, 30) || acc.name;
    saveAccounts();
    pushState();
  },
  select: (id, page) => {
    if (id !== null && !accountById(id)) return;
    selected = { id, page: pick(page, PAGES, 'game') };
    if (id) ensureView(accountById(id));
    layout();
  },
  layout: (mode) => {
    settings.layout = pick(mode, ['grid', 'cols', 'focus'], 'grid');
    saveSettings();
    selected = { id: null, page: 'grid' };
    layout();
  },
  focusOn: (id) => {
    if (!accountById(id)) return;
    accountById(id).hidden = false; // deixar grande também traz de volta
    saveAccounts();
    settings.focusId = id;
    settings.layout = 'focus';
    saveSettings();
    selected = { id: null, page: 'grid' };
    layout();
  },
  mode: (id, mode) => setMode(id, mode),
  pause: (id) => togglePause(id),
  retry: (id) => {
    const acc = accountById(id);
    if (!acc) return;
    const r = runtime(acc);
    if (acc.mode === 'light') {
      if (r.light && r.lightStatus !== 'stopped') r.light.restart();
      else {
        // parado por erro: refaz do zero (relê a sessão)
        r.light?.stop();
        r.light = null;
        acc.mode = 'browser';
        setMode(id, 'light');
      }
    } else reloadAccount(id);
  },
  // Liga/desliga o gravador de ações (Ultimate PokeIdle e pokeidle.io, modo navegador).
  record: (id, on) => {
    const acc = accountById(id);
    if (!acc || !(isUltimate(acc) || isPokeidle(acc))) throw new Error('O gravador só funciona nas contas do pokeidle.io e do Ultimate PokeIdle.');
    if (on && acc.mode === 'light') throw new Error('Mude a conta para o modo Navegador para gravar.');
    const r = runtime(acc);
    if (on && !r.recordWanted) {
      r.recordWanted = true;
      const view = ensureView(acc);
      if (view && !r.recorder) r.recorder = new Recorder(app.getPath('userData'), acc.name, view.webContents);
    } else if (!on && r.recordWanted) {
      r.recordWanted = false;
      const dir = r.recorder?.dir;
      r.recorder?.stop();
      r.recorder = null;
      pushState();
      return dir ?? null;
    }
    pushState();
    return r.recorder?.dir ?? null;
  },
  ultAuto: (id, key, value) => {
    const acc = accountById(id);
    if (!acc || !isUltimate(acc) || !['enter', 'hunt', 'panel'].includes(key)) return;
    acc.ultAuto = { ...ultAutoOf(acc), [key]: !!value };
    saveAccounts();
    pushState();
  },
  autoPasse: (id, value) => {
    const acc = accountById(id);
    if (!acc || !isPokeidle(acc)) return;
    acc.autoPasse = !!value;
    saveAccounts();
    if (value) {
      runtime(acc).passeTryAt = 0;
      passeTick();
    }
    pushState();
  },
  restock: (id, key, value) => {
    const acc = accountById(id);
    if (!acc || !isPokeidle(acc) || !['balls', 'potions'].includes(key)) return;
    acc.restock = { ...restockOf(acc), [key]: !!value };
    saveAccounts();
    pushState();
  },
  openRecordings: () => {
    const dir = path.join(app.getPath('userData'), 'gravacoes');
    fs.mkdirSync(dir, { recursive: true });
    shell.openPath(dir);
  },
  mute: (id) => {
    const acc = accountById(id);
    if (!acc) return;
    acc.muted = !acc.muted;
    saveAccounts();
    rt.get(id)?.view?.webContents.setAudioMuted(acc.muted);
    pushState();
  },
  zoom: (id, delta) => {
    const acc = accountById(id);
    if (!acc) return;
    acc.zoom = Math.min(2, Math.max(0.5, Math.round(((acc.zoom || 1) + Number(delta || 0)) * 10) / 10));
    saveAccounts();
    layout();
  },
  hide: (id, value) => setHidden(id, value),
  freeze: (id, value) => setFrozen(id, value),
  freezeAll: async (value) => {
    for (const a of accounts) if (a.mode === 'browser' && !!a.frozen !== !!value) await setFrozen(a.id, value);
  },
  snapshotOf: (id) => rt.get(id)?.snapshot ?? null,
  gameMode: (id, mode) => {
    const acc = accountById(id);
    if (!acc) return;
    acc.gameMode = mode && GAME_MODES[mode] ? mode : null;
    saveAccounts();
    perf.apply(id, true);
    pushState();
  },
  resetSession: (id) => {
    const acc = accountById(id);
    if (!acc) return;
    runtime(acc).stats.resetSession();
    runtime(acc).events = [];
    pushState();
  },
  settings: (patch) => {
    if (patch && typeof patch === 'object') {
      for (const k of ['sound', 'closeToTray', 'startHidden', 'startPaused', 'preventSleep', 'reloadClearCache', 'autoUltra', 'sidebarMini', 'sprites', 'blockTrackers', 'stallReload', 'readHunt', 'tutorialDone']) {
        if (typeof patch[k] === 'boolean') settings[k] = patch[k];
      }
      if (typeof patch.openAtLogin === 'boolean') {
        settings.openAtLogin = patch.openAtLogin;
        applyLoginItem();
      }
      if (['system', 'light', 'dark'].includes(patch.theme)) settings.theme = patch.theme;
      if (SKINS.some((s) => s.id === patch.skin) && patch.skin !== settings.skin) {
        settings.skin = patch.skin;
        // O emblema da skin vira o ícone da janela, do relatório e da bandeja, na hora.
        const icon = appIcon(64, 'ok', settings.skin);
        for (const w of [win, reportWin]) if (w && !w.isDestroyed()) w.setIcon(icon);
        tray?.setSkin(settings.skin);
      }
      if (patch.reloadEveryMin !== undefined) settings.reloadEveryMin = pick(Number(patch.reloadEveryMin), RELOAD_CHOICES, 0);
      if (patch.ramReloadMb !== undefined) settings.ramReloadMb = pick(Number(patch.ramReloadMb), RAM_CHOICES, 1200);
      if (patch.autoRetakeMin !== undefined) settings.autoRetakeMin = pick(Number(patch.autoRetakeMin), RETAKE_CHOICES, 0);
      if (patch.notify && typeof patch.notify === 'object') {
        for (const [k, v] of Object.entries(patch.notify)) if (k in settings.notify) settings.notify[k] = !!v;
      }
      saveSettings();
    }
    pushState();
  },
  goal: (taskId, id, value) => {
    if (!accountById(id)) return;
    objectives.toggle(String(taskId), id, !!value);
    pushState();
  },
  report: (open) => toggleReport(typeof open === 'boolean' ? open : undefined),
  addExtension: () => addExtension(),
  removeExtension: (dir) => removeExtension(String(dir)),
  importSession: (id, text) => importSession(id, text),
  exportAccounts: () => exportAccounts(),
  importAccounts: () => importAccounts(),
  openGameExternal: (id) => shell.openExternal(accountById(id)?.url ?? `${GAME}/app`),
  googleHelp: (id) => askGoogleImport(id),
  show: () => showWindow(),
  testNotify: () => onGameEvent(accounts[0]?.id, { kind: 'shiny-seen', name: 'Teste' }),
};
// O relatório flutuante só pode ler e pedir para abrir a janela principal.
const REPORT_ALLOWED = new Set(['state', 'show', 'select', 'report']);

ipcMain.handle('call', async (event, name, args) => {
  const fromMain = event.sender === win?.webContents;
  const fromReport = event.sender === reportWin?.webContents;
  if (!fromMain && !(fromReport && REPORT_ALLOWED.has(name))) throw new Error('origem inválida');
  const fn = handlers[name];
  if (!fn) throw new Error(`comando desconhecido: ${name}`);
  const result = await fn(...(Array.isArray(args) ? args : []));
  if (fromReport && name === 'select') showWindow();
  return result;
});

// ---------- ciclo de vida ----------

function saveSessions() {
  for (const acc of accounts) {
    const r = rt.get(acc.id);
    if (!r) continue;
    writeJson(`session-${acc.id}.json`, r.stats.session);
    if (!r.capturesSaved) {
      writeJson(`capturas-${acc.id}.json`, r.captures);
      r.capturesSaved = true;
    }
  }
}

function historyTick() {
  const online = new Set(onlineIds());
  for (const acc of accounts) {
    const r = rt.get(acc.id);
    if (r) history.tick(acc.id, r.stats.session, online.has(acc.id));
  }
}

function quitApp() {
  quitting = true;
  app.quit();
}

app.on('second-instance', () => showWindow());

app.whenReady().then(() => {
  if (platform.IS_LINUX) {
    app.setDesktopName('idlehub.desktop'); // liga a janela ao atalho do menu (ícone certo na barra de tarefas)
    platform.installIcon(appIcon(256));
  } else app.setAppUserModelId('IdleHub');
  // Versão instalada: "abrir com o Windows" passa a apontar para o IdleHub.exe instalado.
  if (app.isPackaged && settings.openAtLogin && !TEST) platform.setOpenAtLogin(true);
  // Fixa o formato das contas antigas.
  for (const acc of accounts) {
    acc.frozen ??= false;
    acc.gameMode ??= null;
  }
  spriteServer = sprites.serve({ protocol, net, cacheDir: path.join(app.getPath('userData'), 'sprites'), localDir: path.join(__dirname, '..', 'sprites'), log: (t) => diag(null, t) });
  refreshSpecies();
  setInterval(refreshSpecies, 3600_000);
  const startHidden = process.argv.includes('--hidden') && settings.startHidden;
  createWindow(startHidden);
  // Abriu escondido com o Windows: quando as abas existirem, passa para o modo invisível (o Ultimate continua caçando).
  if (startHidden && !SMOKE) setTimeout(() => !win?.isVisible() && hideToTray(), 15_000);
  if (!TEST) tray = new AppTray({ onShow: showWindow, onReport: () => toggleReport(true), onQuit: quitApp, skin: settings.skin });
  applyLoginItem();
  // Ajustes → "Abrir com as contas em pausa": a mesma conta pode estar rodando em outro computador
  // (ex.: no trabalho, 24/7). Aí nenhuma conecta sozinha; você liga na mão (Conectar) só as deste computador.
  // Desligado: cada conta conecta sozinha, no modo dela (Leve ou Navegador), como ao clicar em Conectar.
  for (const acc of accounts) runtime(acc).paused = true;
  if (!settings.startPaused && !TEST) for (const acc of accounts) resumeAccount(acc.id).catch((e) => diag(acc, `não conectou ao abrir: ${e.message}`));
  layout();
  nativeTheme.on('updated', () => pushState()); // tema "do sistema" acompanha o Windows/Linux
  if (settings.report.open && !TEST) toggleReport(true);
  setInterval(routinePush, 2000);
  setInterval(saveSessions, 30_000);
  setInterval(historyTick, TICK_MS);
  setInterval(passeTick, 60_000);
  setInterval(restockTick, 1500);
  checkUpdate();
  setInterval(checkUpdate, 6 * 3600_000);

  if (TEST) {
    require('./devtools').run({
      win, app, accounts: () => accounts, rt, handlers, addAccount, removeAccount, runtime, destroyView, accountById,
      accountState, setMode, importSession, readGameSession, history, historyTick, quit: quitApp,
      exportAccountsTo, importAccountsFrom, sessionOf,
    });
  }
});

app.on('before-quit', () => {
  quitting = true;
  saveSessions();
  historyTick();
  history.save();
  perf.stop();
  watch.stop();
  for (const r of rt.values()) r.light?.stop();
  tray?.destroy();
});

app.on('window-all-closed', () => {
  if (!tray) app.quit();
});
