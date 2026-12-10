'use strict';
// Modo leve: mantém a conta online pelo WebSocket do jogo, sem abrir o navegador.
// Só se identifica ("hello") e responde com "ping"; quem farma é a automação do próprio jogo.
const WebSocket = require('ws');

const BACKOFF_S = [5, 15, 30, 60, 120, 300];
const PING_MS = 25_000;
const SILENCE_MS = 60_000;

// Mensagens frequentes que o painel não usa: nem passam pelo JSON.parse.
const SKIP_PREFIXES = ['{"t":"campo",', '{"t":"chat', '{"t":"pong', '{"t":"mg"', '{"t":"pvp'];

const FATAL = {
  'auth.sessaoInvalida': 'A sessão do jogo venceu. Desligue o modo leve, entre no jogo pela aba e ligue de novo.',
  'auth.precisaLogin': 'A conta não está logada no jogo. Desligue o modo leve e entre no jogo pela aba.',
  'auth.contaBanida': 'O jogo bloqueou esta conta.',
  'auth.contaExcluida': 'Esta conta foi excluída no jogo.',
  'auth.ipBanido': 'O jogo bloqueou esta rede.',
  'auth.provedorBanido': 'O jogo bloqueou este provedor de internet.',
  'login.precisaNick': 'A conta ainda não escolheu um nick. Termine o cadastro pela aba do jogo.',
};
const IP_LIMIT = new Set(['login.limiteOnlineIp', 'login.limiteOnlineIpLista']);

class LightClient {
  constructor({ origin, nick, token, device, userAgent, onMessage, onStatus, onToken }) {
    this.origin = origin;
    this.nick = nick;
    this.token = token;
    this.device = device;
    this.userAgent = userAgent;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.onToken = onToken;
    this.ws = null;
    this.state = 'idle';
    this.stopped = true;
    this.attempt = 0;
    this.retryTimer = null;
    this.ticker = null;
    this.lastMessageAt = 0;
    this.lastPingAt = 0;
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.ticker = setInterval(() => this.tick(), 1000);
    this.connect();
  }

  stop() {
    this.stopped = true;
    clearInterval(this.ticker);
    this.ticker = null;
    this.clearRetry();
    this.close();
    this.setStatus('idle', null);
  }

  // Reconecta já (botão "Tentar de novo").
  restart() {
    if (this.stopped) return;
    this.clearRetry();
    this.close();
    this.attempt = 0;
    this.connect();
  }

  setStatus(state, message = null) {
    this.state = state;
    this.onStatus(state, message);
  }

  connect() {
    if (this.stopped) return;
    if (!this.attempt) this.setStatus('connecting', 'Conectando ao jogo…');
    let ws;
    try {
      ws = new WebSocket(`${this.origin.replace(/^http/, 'ws')}/`, {
        origin: this.origin,
        headers: { 'User-Agent': this.userAgent },
        handshakeTimeout: 20_000,
        maxPayload: 8 * 1024 * 1024,
      });
    } catch (err) {
      this.retry(`Não consegui conectar (${err.message}).`);
      return;
    }
    this.ws = ws;
    this.lastMessageAt = Date.now();

    ws.on('open', () => {
      this.lastMessageAt = Date.now();
      this.send({ t: 'hello', nick: this.nick, token: this.token, delta: 1, dispositivo: this.device });
    });

    ws.on('message', (data, isBinary) => {
      if (ws !== this.ws || isBinary) return;
      this.lastMessageAt = Date.now();
      const text = data.toString();
      if (SKIP_PREFIXES.some((p) => text.startsWith(p))) return;
      let msg;
      try {
        msg = JSON.parse(text);
      } catch {
        return;
      }
      if (msg && typeof msg === 'object') this.handle(msg);
    });

    ws.on('close', (code, reasonBuf) => {
      if (ws !== this.ws) return;
      this.ws = null;
      if (this.stopped || this.state === 'stopped') return;
      const reason = reasonBuf ? reasonBuf.toString() : '';
      if (code === 4001) {
        this.halt('A conta foi aberta em outro lugar (navegador ou celular). Ligue o modo leve de novo quando quiser.');
        return;
      }
      if (code === 4003) {
        this.halt(reason === 'provedor-banido' ? FATAL['auth.provedorBanido'] : FATAL['auth.ipBanido']);
        return;
      }
      this.retry(code >= 4000 ? `O jogo fechou a conexão (${code}${reason ? `: ${reason}` : ''}).` : null);
    });

    ws.on('error', () => {
      // o evento "close" vem logo depois e cuida da reconexão
    });
  }

  handle(msg) {
    switch (msg.t) {
      case 'welcome':
        this.attempt = 0;
        this.setStatus('online', null);
        break;
      case 'sessao.renovada':
        if (typeof msg.token === 'string' && msg.token.length >= 8) {
          this.token = msg.token;
          this.onToken(msg.token);
        }
        return;
      case 'erro': {
        const key = typeof msg.chave === 'string' ? msg.chave : '';
        if (FATAL[key]) {
          this.halt(FATAL[key]);
          return;
        }
        if (IP_LIMIT.has(key)) {
          this.attempt = BACKOFF_S.length - 1;
          this.close();
          this.retry('O jogo chegou ao limite de contas online nesta rede.');
          return;
        }
        break;
      }
      default:
        break;
    }
    this.onMessage(msg);
  }

  tick() {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (now - this.lastMessageAt > SILENCE_MS) {
      this.close();
      this.retry('O jogo parou de responder.');
      return;
    }
    if (now - this.lastPingAt >= PING_MS) {
      this.lastPingAt = now;
      this.send({ t: 'ping' });
    }
  }

  send(obj) {
    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
    } catch {
      // a reconexão resolve
    }
  }

  retry(reason) {
    if (this.stopped || this.retryTimer) return;
    const wait = BACKOFF_S[Math.min(this.attempt, BACKOFF_S.length - 1)];
    this.attempt += 1;
    const when = wait < 60 ? `${wait} s` : `${wait / 60} min`;
    this.setStatus('reconnecting', `${reason ?? 'A conexão caiu.'} Tentando de novo em ${when}.`);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, wait * 1000);
  }

  halt(message) {
    this.clearRetry();
    this.close();
    this.setStatus('stopped', message);
  }

  clearRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    try {
      ws.close(1000, 'ok');
    } catch {
      try {
        ws.terminate();
      } catch {
        // já fechado
      }
    }
  }
}

module.exports = { LightClient };
