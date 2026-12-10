'use strict';
// Gravador de ações (Ultimate PokeIdle e pokeidle.io): enquanto ligado, anota o que você faz na aba do jogo
// — cada clique (qual botão, texto, posição), teclas de atalho, campos de número/seleção —
// junto com os pedidos que o jogo manda ao servidor e uma foto pequena da tela a cada clique.
// Serve para estudarmos as rotinas e automatizar as básicas depois.
// Nunca grava: senhas, textos digitados (chat, login), cabeçalhos ou tokens.
// Arquivos: <dados do app>\gravacoes\<conta>-<data>\acoes.jsonl + fotos\*.jpg

const fs = require('node:fs');
const path = require('node:path');

const WORLD = 1717; // mundo isolado: o script do jogo não enxerga o gravador
const MAX_SHOTS = 600;
const SHOT_GAP_MS = 1200;

// Roda dentro da página (mundo isolado, mesmo DOM). Junta os eventos em window.__phRec.
const PAGE_SCRIPT = `(() => {
  window.__phRec = window.__phRec || [];
  if (window.__phRecOn) return true;
  window.__phRecOn = true;
  if (window.__phRecInstalled) { window.__phRec.push({ at: Date.now(), k: 'start', url: location.pathname + location.hash }); return true; }
  window.__phRecInstalled = true;
  const T = (s, n = 70) => (s || '').replace(/\\s+/g, ' ').trim().slice(0, n);
  const desc = (el) => {
    if (!el || el.nodeType !== 1) return null;
    const cls = typeof el.className === 'string' ? el.className.split(/\\s+/).filter(Boolean).slice(0, 4).join('.') : '';
    return { tag: el.tagName.toLowerCase(), id: el.id || undefined, cls: cls || undefined,
      text: T(el.getAttribute('data-i18n-fallback') || (/^(INPUT|TEXTAREA)$/.test(el.tagName) ? '' : el.innerText)) || undefined,
      title: T(el.getAttribute('title') || el.getAttribute('aria-label') || el.getAttribute('alt')) || undefined };
  };
  const pathOf = (el) => {
    const out = [];
    for (let e = el, i = 0; e && e.nodeType === 1 && i < 8; e = e.parentElement, i++) {
      if (e.id) out.push('#' + e.id);
      else if (i < 3 && typeof e.className === 'string' && e.className) out.push('.' + e.className.split(/\\s+/)[0]);
    }
    return out.join(' < ');
  };
  const push = (o) => { if (window.__phRecOn && window.__phRec.length < 2000) window.__phRec.push({ at: Date.now(), ...o }); };
  const openDialogs = () => [...document.querySelectorAll('[role=dialog], dialog[open], .modal.show, [class*=modal]:not([hidden])')]
    .filter((d) => d.offsetParent !== null).slice(0, 3).map((d) => T(d.querySelector('h1,h2,h3,[class*=title]')?.innerText || d.id || d.className, 50)).filter(Boolean);
  document.addEventListener('click', (ev) => {
    const el = ev.target;
    const btn = el.closest && el.closest('button, a, [role=button], [onclick], label, li, [data-action], [data-tab]');
    push({ k: 'click', x: Math.round(ev.clientX), y: Math.round(ev.clientY), vw: innerWidth, vh: innerHeight,
      el: desc(el), btn: btn && btn !== el ? desc(btn) : undefined, path: pathOf(btn || el), canvas: el.tagName === 'CANVAS' || undefined, dialogs: openDialogs() });
  }, true);
  document.addEventListener('change', (ev) => {
    const el = ev.target;
    if (!el || !el.tagName) return;
    const t = (el.type || '').toLowerCase();
    let value;
    if (t === 'checkbox' || t === 'radio') value = el.checked;
    else if (el.tagName === 'SELECT' || t === 'number' || t === 'range') value = String(el.value).slice(0, 40);
    else value = t === 'password' ? '[senha]' : '[texto]';
    push({ k: 'change', el: desc(el), name: el.name || undefined, type: t || el.tagName.toLowerCase(), value, path: pathOf(el) });
  }, true);
  document.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return; // não grava digitação
    if (ev.repeat) return;
    push({ k: 'key', key: ev.key, ctrl: ev.ctrlKey || undefined, shift: ev.shiftKey || undefined });
  }, true);
  let lastUrl = location.href;
  setInterval(() => { if (location.href !== lastUrl) { lastUrl = location.href; push({ k: 'nav', url: location.pathname + location.hash }); } }, 1000);
  push({ k: 'start', url: location.pathname + location.hash, vw: innerWidth, vh: innerHeight });
  return true;
})()`;

const DRAIN = `(() => { const q = window.__phRec || []; window.__phRec = []; return q; })()`;

const SECRET_KEYS = /password|passwd|^pass$|pwd|senha|token|secret|auth|cookie|session|captcha|turnstile|e-?mail|phone|telefone|cpf|ip_?addr|^ip$/i;
function scrub(v, depth = 0) {
  if (depth > 6) return '…';
  if (Array.isArray(v)) return v.slice(0, 30).map((x) => scrub(x, depth + 1));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v).slice(0, 60)) out[k] = SECRET_KEYS.test(k) ? '[oculto]' : scrub(x, depth + 1);
    return out;
  }
  if (typeof v === 'string' && v.length > 300) return `${v.slice(0, 300)}…`;
  return v;
}
function bodyOf(text, max) {
  if (typeof text !== 'string' || !text) return undefined;
  try {
    const s = JSON.stringify(scrub(JSON.parse(text)));
    return s.length > max ? `${s.slice(0, max)}…[+${s.length - max}]` : s;
  } catch {
    return `[${text.length} bytes não-JSON]`;
  }
}

class Recorder {
  constructor(baseDir, accName, wc) {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})/, '$1-');
    this.dir = path.join(baseDir, 'gravacoes', `${accName.replace(/[^\w-]+/g, '_')}-${stamp}`);
    fs.mkdirSync(path.join(this.dir, 'fotos'), { recursive: true });
    this.file = path.join(this.dir, 'acoes.jsonl');
    this.wc = wc;
    this.count = 0;
    this.shots = 0;
    this.lastShot = 0;
    this.startedAt = Date.now();
    this.timer = setInterval(() => this.drain(), 700);
    this.onLoad = () => this.inject();
    wc.on('did-finish-load', this.onLoad);
    this.inject();
    this.write({ k: 'gravacao-iniciada' });
  }

  write(o) {
    fs.appendFile(this.file, `${JSON.stringify({ t: Date.now(), ...o })}\n`, () => {});
  }

  inject() {
    if (this.wc.isDestroyed()) return;
    this.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: PAGE_SCRIPT }]).catch(() => {});
    this.write({ k: 'pagina-carregada', url: this.wc.getURL().split('?')[0] });
  }

  async drain() {
    if (this.wc.isDestroyed()) return this.stop();
    let list = [];
    try {
      list = await this.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: DRAIN }]);
    } catch {
      return;
    }
    for (const ev of Array.isArray(list) ? list : []) {
      const o = { ...ev, t: ev.at };
      delete o.at;
      if (ev.k === 'click') {
        this.action(ev.at);
        this.count += 1;
        o.n = this.count;
        o.foto = await this.shot(this.count);
      }
      fs.appendFile(this.file, `${JSON.stringify(o)}\n`, () => {});
    }
  }

  async shot(n) {
    const now = Date.now();
    if (this.shots >= MAX_SHOTS || now - this.lastShot < SHOT_GAP_MS) return undefined;
    this.lastShot = now;
    try {
      const img = await this.wc.capturePage();
      if (img.isEmpty()) return undefined;
      const small = img.resize({ width: Math.min(960, img.getSize().width) });
      const name = `${String(n).padStart(4, '0')}.jpg`;
      fs.writeFile(path.join(this.dir, 'fotos', name), small.toJPEG(60), () => {});
      this.shots += 1;
      return name;
    } catch {
      return undefined;
    }
  }

  // Pedidos ao servidor (chamado pelo leitor de rede do main.js).
  api(method, urlPath, reqBody, status, resBody) {
    if (urlPath.startsWith('/api/auth/')) return this.write({ k: 'api', method, path: '/api/auth/… (login, não gravado)', status });
    this.write({ k: 'api', method, path: urlPath, status, req: bodyOf(reqBody, 2000), res: bodyOf(resBody, 3000) });
  }

  // Mensagens do WebSocket (pokeidle.io). As enviadas são sempre gravadas. As recebidas são muitas
  // (batalha o tempo todo), então só entram as que chegam perto de uma ação sua (clique ou envio)
  // e as que falam do passe. "campo" (posição da batalha) nunca entra.
  ws(dir, text) {
    if (typeof text !== 'string' || !text || text.startsWith('{"t":"campo",')) return;
    const now = Date.now();
    if (dir === 'envio') {
      this.action(now);
      return this.write({ k: 'ws', dir, msg: bodyOf(text, 2000) });
    }
    const item = { t: now, k: 'ws', dir, msg: bodyOf(text, 3000) };
    if (now <= (this.wsUntil ?? 0) || text.includes('"passe"')) return fs.appendFile(this.file, `${JSON.stringify(item)}\n`, () => {});
    this.recent = (this.recent ?? []).filter((x) => now - x.t < 3000).concat(item).slice(-40);
  }

  // Depois de uma ação: grava o que chegou logo antes dela e abre uma janela de 6 s.
  action(at) {
    for (const x of this.recent ?? []) if (x.t >= at - 1500) fs.appendFile(this.file, `${JSON.stringify(x)}\n`, () => {});
    this.recent = [];
    this.wsUntil = Math.max(this.wsUntil ?? 0, at + 6000);
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    if (!this.wc.isDestroyed()) {
      this.wc.off('did-finish-load', this.onLoad);
      this.wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: 'window.__phRecOn = false; true' }]).catch(() => {});
    }
    this.write({ k: 'gravacao-parada', cliques: this.count, minutos: Math.round((Date.now() - this.startedAt) / 60000) });
  }
}

module.exports = { Recorder };
