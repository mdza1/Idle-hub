'use strict';
// Ícone na bandeja do Windows (perto do relógio): o app continua rodando com a janela fechada.
const { Tray, Menu, nativeImage } = require('electron');

// Emblema de cada skin, desenhado ponto a ponto (coordenadas de -1 a 1, y para baixo).
// Cada forma devolve a cor do ponto ou null (transparente). "edge" é o contorno: com problema numa conta,
// ele fica vermelho ("down") ou laranja ("warn"), igual em todas as skins. Cores em BGR (o Electron usa assim).
const bgr = (hex) => [parseInt(hex.slice(5, 7), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(1, 3), 16)];
const C = {
  ink: bgr('#1e1e1e'), white: bgr('#f2f2f2'), cyan: bgr('#2de2ff'), night: bgr('#1a1236'), wine: bgr('#7c1d2a'), gold: bgr('#e3b24a'),
  coral: bgr('#ff7a4d'), leaf: bgr('#4caf50'), navy: bgr('#0a3550'), teal: bgr('#3ee6c1'), steel: bgr('#2b3035'), yellow: bgr('#ffc400'),
  pink: bgr('#f6a2bb'), petal: bgr('#ffd1df'),
};
// Contorno de espessura uniforme para formas que só sabem dizer "dentro/fora".
const outlined = (inside, x, y, edge, fill, w = 0.14) => (!inside(x, y) ? null : inside(x * (1 + w), y * (1 + w)) ? fill(x, y) : edge);

const EMBLEMS = {
  pokedex: {
    edge: bgr('#e3350d'),
    draw(x, y, edge) {
      const d = Math.hypot(x, y);
      if (d > 1) return null;
      if (d > 0.88) return C.ink;
      if (d < 0.3) return d < 0.19 ? C.white : C.ink;
      if (Math.abs(y) < 0.085) return C.ink;
      return y < 0 ? edge : C.white;
    },
  },
  neon: {
    edge: bgr('#ff2bd6'),
    draw(x, y, edge) {
      const d = Math.abs(x) + Math.abs(y);
      if (d > 1) return null;
      if (d > 0.8) return edge;
      return d < 0.42 ? C.cyan : C.night;
    },
  },
  taverna: {
    edge: C.gold,
    draw(x, y, edge) {
      const shield = (a, b) => b > -0.9 && b < 0.98 && Math.abs(a) < (b < 0.1 ? 0.82 : 0.82 * Math.sqrt(Math.max(0, 1 - ((b - 0.1) / 0.88) ** 2)));
      // espada de ponta para cima: lâmina, guarda, cabo e pomo
      const sword = (a, b) =>
        (b > -0.62 && b < 0.26 && Math.abs(a) < 0.085 * Math.min(1, (b + 0.66) / 0.2)) ||
        (Math.abs(b - 0.31) < 0.06 && Math.abs(a) < 0.34) ||
        (b > 0.3 && b < 0.56 && Math.abs(a) < 0.055) ||
        Math.hypot(a, b - 0.62) < 0.09;
      return outlined(shield, x, y + 0.04, edge, (a, b) => (sword(a, b) ? C.gold : C.wine));
    },
  },
  pomar: {
    edge: bgr('#b8401f'),
    draw(x, y, edge) {
      if (Math.hypot((x - 0.24) / 0.3, (y + 0.72) / 0.14) < 1 && y < -0.6) return C.leaf; // folha
      if (Math.abs(x + 0.02) < 0.06 && y > -0.85 && y < -0.5) return C.steel; // cabinho
      // círculo com um "dente" em cima, onde sai o cabinho
      const apple = (a, b) => Math.hypot(a / 1.1, (b - 0.14) / 0.95) < 0.8 && Math.hypot(a, b + 0.74) > 0.22;
      return outlined(apple, x, y, edge, () => C.coral, 0.12);
    },
  },
  abismo: {
    edge: C.teal,
    draw(x, y, edge) {
      const d = Math.hypot(x, y);
      if (d > 1) return null;
      if (d > 0.86) return edge;
      const ring = Math.abs(Math.hypot(x, y + 0.48) - 0.13) < 0.06;
      const shaft = Math.abs(x) < 0.07 && y > -0.36 && y < 0.6;
      const bar = Math.abs(y + 0.2) < 0.06 && Math.abs(x) < 0.3;
      const arc = Math.abs(Math.hypot(x, y - 0.05) - 0.52) < 0.07 && y > 0.12;
      return ring || shaft || bar || arc ? C.teal : C.navy;
    },
  },
  fabrica: {
    edge: C.steel,
    draw(x, y, edge) {
      // engrenagem amarela de 8 dentes; o furo do meio usa a cor de contorno (fica vermelho/laranja com problema)
      const d = Math.hypot(x, y);
      if (d > (Math.cos(8 * Math.atan2(y, x)) > 0.1 ? 1 : 0.76)) return null;
      if (d < 0.34) return edge;
      return d < 0.42 ? C.steel : C.yellow;
    },
  },
  sakura: {
    edge: bgr('#d95f84'),
    draw(x, y, edge) {
      const flower = (a, b) => {
        for (let k = 0; k < 5; k++) {
          const t = (k * 72 - 90) * (Math.PI / 180);
          if (Math.hypot(a - 0.5 * Math.cos(t), b - 0.5 * Math.sin(t)) < 0.43) return true;
        }
        return Math.hypot(a, b) < 0.5;
      };
      return outlined(flower, x, y, edge, (a, b) => (Math.hypot(a, b) < 0.2 ? C.gold : Math.hypot(a, b) < 0.55 ? C.pink : C.petal), 0.12);
    },
  },
};

// Desenha o emblema da skin em memória, com bordas suaves (4x4 amostras por pixel).
// O losango neon (padrão) também vira o ícone do app e do instalador (scripts/make-icon.js).
// Estrela rosa de 4 pontas no canto de cima (shiny apareceu), com contorno escuro.
const STAR = { pink: bgr('#ff5ad1'), dark: bgr('#3a1030') };
function starAt(x, y) {
  const f = Math.sqrt(Math.abs(x - 0.55)) + Math.sqrt(Math.abs(y + 0.55));
  if (f > 0.7) return null;
  return f > 0.52 ? STAR.dark : STAR.pink;
}

function appIconBitmap(size = 32, status = 'ok', skin = 'neon', star = false) {
  const em = EMBLEMS[skin] ?? EMBLEMS.neon;
  const top = status === 'down' ? bgr('#f03c3c') : status === 'warn' ? bgr('#f5aa28') : em.edge;
  const buf = Buffer.alloc(size * size * 4);
  const S = 4;
  const pad = size >= 64 ? size * 0.03 : 0.5;
  const r = size / 2 - pad;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let b = 0, g = 0, rr = 0, a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const x = (px + (sx + 0.5) / S - size / 2) / r;
          const y = (py + (sy + 0.5) / S - size / 2) / r;
          const col = (star && starAt(x, y)) || em.draw(x, y, top);
          if (!col) continue;
          b += col[0];
          g += col[1];
          rr += col[2];
          a++;
        }
      }
      if (!a) continue;
      const i = (py * size + px) * 4;
      buf[i] = Math.round(b / a);
      buf[i + 1] = Math.round(g / a);
      buf[i + 2] = Math.round(rr / a);
      buf[i + 3] = Math.round((a / (S * S)) * 255);
    }
  }
  return buf;
}

function appIcon(size = 32, status = 'ok', skin = 'neon', star = false) {
  const buf = appIconBitmap(size, status, skin, star);
  for (let i = 0; i < buf.length; i += 4) {
    // O Electron espera alfa pré-multiplicado.
    const a = buf[i + 3] / 255;
    buf[i] = Math.round(buf[i] * a);
    buf[i + 1] = Math.round(buf[i + 1] * a);
    buf[i + 2] = Math.round(buf[i + 2] * a);
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

class AppTray {
  constructor({ onShow, onReport, onQuit, skin = 'neon' }) {
    this.skin = skin;
    this.onShow = onShow;
    this.onReport = onReport;
    this.onQuit = onQuit;
    this.status = null;
    this.tray = new Tray(appIcon(32, 'ok', skin));
    this.tray.setToolTip('IdleHub');
    this.tray.on('click', () => this.onShow());
    this.update('IdleHub', 'ok');
  }

  update(label, level) {
    if (!this.tray || this.tray.isDestroyed()) return;
    if (level !== this.status) {
      this.status = level;
      this.tray.setImage(appIcon(32, level, this.skin));
    }
    // No Linux (AppIndicator) trocar o menu a toda hora pisca o ícone: só refaz quando o texto muda.
    if (label === this.label) return;
    this.label = label;
    this.tray.setToolTip(`IdleHub · ${label}`);
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Abrir o IdleHub', click: () => this.onShow() },
        { label: 'Relatório flutuante', click: () => this.onReport() },
        { type: 'separator' },
        { label, enabled: false },
        { type: 'separator' },
        { label: 'Sair (desliga todas as contas)', click: () => this.onQuit() },
      ]),
    );
  }

  // Troca o emblema ao mudar de skin (sem reiniciar).
  setSkin(skin) {
    if (skin === this.skin || !this.tray || this.tray.isDestroyed()) return;
    this.skin = skin;
    this.draw(!!this.blink);
  }

  draw(star = false) {
    if (this.tray && !this.tray.isDestroyed()) this.tray.setImage(appIcon(32, this.status ?? 'ok', this.skin, star));
  }

  // Shiny apareceu: a estrelinha pisca até você abrir o IdleHub (shiny(false)).
  shiny(on) {
    if (!!on === !!this.blink) return;
    clearInterval(this.blink);
    this.blink = null;
    if (on) {
      let lit = true;
      this.blink = setInterval(() => this.draw((lit = !lit)), 700);
    }
    this.draw(!!on);
  }

  destroy() {
    clearInterval(this.blink);
    if (this.tray && !this.tray.isDestroyed()) this.tray.destroy();
  }
}

module.exports = { AppTray, appIcon, appIconBitmap };
