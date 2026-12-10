'use strict';
// Dados de exemplo e utilidades comuns às 3 previews de design.
const D = {
  accounts: [
    { id: 'main', name: 'Main', nick: 'Treinador1', level: 1455, xpPct: 62, mode: 'browser', status: 'online', frozen: false, place: 'Orre · Snover', area: 'Orre',
      goldH: 481_900, xpH: 77_600_000, gold: 812_400_000, kills: 1240, captures: 3, shiny: [0, 0], profit: 321_200, ram: 283, cpu: 3,
      rare: { 'Boss Token': 0, 'Frag. de Chave': 0, 'Osso': 0 }, session: '1 h 40', color: '#ef4b4b',
      spark: [410, 430, 455, 470, 440, 480, 495, 470, 478, 490, 485, 482] },
    { id: 'acc2', name: 'ACC2', nick: 'Treinador2', level: 1189, xpPct: 31, mode: 'browser', status: 'online', frozen: true, place: 'Outland · Toxicroak', area: 'Outland',
      goldH: 394_200, xpH: 63_600_000, gold: 455_000_000, kills: 1610, captures: 0, shiny: [0, 0], profit: 428_900, ram: 252, cpu: 0,
      rare: { 'Boss Token': 1, 'Frag. de Chave': 2, 'Osso': 4 }, session: '1 h 05', color: '#4f8cff',
      spark: [360, 372, 380, 390, 401, 388, 395, 399, 392, 397, 390, 394] },
    { id: 'acc3', name: 'ACC3', nick: 'Treinador3', level: 1293, xpPct: 46, mode: 'light', status: 'online', frozen: false, place: 'Outland · Toxicroak', area: 'Outland',
      goldH: 357_600, xpH: 57_600_000, gold: 538_400_000, kills: 2020, captures: 0, shiny: [0, 0], profit: 536_600, ram: 0, cpu: 0,
      rare: { 'Boss Token': 2, 'Frag. de Chave': 2, 'Frag. Shiny Stone': 1, 'Osso': 5 }, session: '1 h 30', color: '#3ecf8e',
      spark: [300, 320, 330, 345, 350, 352, 360, 355, 349, 358, 361, 357] },
    { id: 'acc4', name: 'ACC4', nick: 'Treinador4', level: 980, xpPct: 78, mode: 'light', status: 'warn', frozen: false, place: 'Outland · Toxicroak', area: 'Outland',
      goldH: 336_100, xpH: 54_200_000, gold: 644_300_000, kills: 2410, captures: 1, shiny: [1, 0], profit: 644_300, ram: 0, cpu: 0,
      rare: { 'Boss Token': 3, 'Frag. de Chave': 2, 'Osso': 6 }, session: '1 h 55', color: '#f7b731',
      alert: 'Poucas revives: 4', spark: [340, 338, 331, 336, 340, 333, 329, 335, 338, 334, 337, 336] },
  ],
  days: [
    ['Hoje', 312_400_000, 1_900_000, 724, '9 h 40', { 'Osso': 15, 'Boss Token': 6, 'Frag. de Chave': 6 }],
    ['Ontem', 3_800_000_000, 28_800_000, 17_440, '84 h', { 'Osso': 21, 'Boss Token': 6, 'Frag. de Chave': 3 }],
    ['seg 07/12', 3_600_000_000, 27_600_000, 17_080, '82 h', { 'Osso': 24, 'Boss Token': 6, 'Frag. de Chave': 6 }],
    ['dom 06/12', 3_500_000_000, 26_400_000, 16_720, '80 h', { 'Osso': 27, 'Boss Token': 6 }],
    ['sáb 05/12', 3_300_000_000, 25_200_000, 16_360, '78 h', { 'Osso': 30, 'Boss Token': 6 }],
    ['sex 04/12', 3_200_000_000, 24_000_000, 16_000, '76 h', { 'Osso': 33, 'Boss Token': 6, 'Frag. de Chave': 3 }],
    ['qui 03/12', 3_000_000_000, 22_800_000, 15_640, '74 h', { 'Osso': 36, 'Boss Token': 6 }],
  ],
  activity: [
    ['13:56', 'ACC4', 'rare', 'Drop raro', '2× Frag. de Chave'],
    ['13:55', 'ACC4', 'rare', 'Drop raro', '3× Boss Token'],
    ['13:51', 'ACC4', 'low', 'Estoque baixo', 'Poucas revives: 4'],
    ['13:48', 'ACC2', 'sale', 'Venda no mercado', 'Sacrifice Bone ×5 por 250.000 gold'],
    ['13:40', 'ACC3', 'rare', 'Drop raro', 'Frag. Shiny Stone'],
    ['13:31', 'ACC3', 'rare', 'Drop raro', '5× Osso'],
    ['13:12', 'ACC4', 'shiny', 'Shiny apareceu', 'Shiny Toxicroak!'],
  ],
  goals: [
    ['Resgatar o passe de batalha', 'em 9 h 14', [false, true, false, true], true],
    ['Girar a roleta grátis do Prey', 'em 3 h 14', [false, false, false, false]],
    ['Capturar espécies novas', 'em 9 h 14', [true, false, false, false]],
    ['Inscrever no Raid', 'em 5 dias', [false, false, false, false]],
  ],
  usage: { cpu: 6, ram: '2,3 GB' },
};

const short = (n) => {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(1).replace('.', ',')} bi`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(1).replace('.', ',')} mi`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(1).replace('.', ',')} mil`;
  return Math.round(n).toLocaleString('pt-BR');
};
const fmt = (n) => Math.round(n).toLocaleString('pt-BR');
const rareSum = (a) => Object.values(a.rare).reduce((x, y) => x + y, 0);
const totals = () => D.accounts.reduce((t, a) => ({
  goldH: t.goldH + a.goldH, xpH: t.xpH + a.xpH, rare: t.rare + rareSum(a), online: t.online + (a.status !== 'off' ? 1 : 0), gold: t.gold + a.gold,
}), { goldH: 0, xpH: 0, rare: 0, online: 0, gold: 0 });

// Linha simples em SVG (sparkline / área).
function spark(values, { w = 120, h = 32, stroke = 'currentColor', fill = 'none', width = 2 } = {}) {
  const min = Math.min(...values), max = Math.max(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 3 - ((v - min) / (max - min || 1)) * (h - 6)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const area = fill !== 'none' ? `<path d="${d}L${w},${h}L0,${h}Z" fill="${fill}" stroke="none"/>` : '';
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block">${area}<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// Imitação da tela do jogo (as previews não carregam o jogo de verdade).
function game(acc, { big = false } = {}) {
  return `<div class="pv-game ${big ? 'big' : ''}"><div class="pv-game-hud"><span>${acc.nick}</span><span>nv ${fmt(acc.level)}</span><span>${acc.area}</span></div>
    <div class="pv-game-scene"><div class="pv-mon you"></div><div class="pv-vs">VS</div><div class="pv-mon wild"></div></div>
    <div class="pv-game-bar"><i style="width:${acc.xpPct}%"></i></div><div class="pv-game-menu"><b></b><b></b><b></b><b></b><b></b></div></div>`;
}

const initial = (a) => (a.name === 'Main' ? 'M' : a.name.slice(-1));
const screen = new URLSearchParams(location.search).get('screen') || 'grid';
