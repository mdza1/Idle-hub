'use strict';
// Testes das regras puras: rode com  node --test test
const test = require('node:test');
const assert = require('node:assert/strict');
const { isTracker, rankHunts, levelEta, canRetake, newerVersion, GameWatch } = require('../src/watch');

test('rastreadores: bloqueia só os da lista', () => {
  assert.equal(isTracker('https://www.google-analytics.com/g/collect'), true);
  assert.equal(isTracker('https://www.googletagmanager.com/gtag/js?id=x'), true);
  assert.equal(isTracker('https://www.facebook.com/tr/?id=1'), true);
  assert.equal(isTracker('https://connect.facebook.net/en_US/fbevents.js'), true);
  assert.equal(isTracker('https://pokeidle.io/app.js'), false);
  assert.equal(isTracker('https://challenges.cloudflare.com/turnstile/v0/api.js'), false);
  assert.equal(isTracker('https://www.facebook.com/pokeidle'), false);
  assert.equal(isTracker('https://notgoogle-analytics.com/x'), false);
  assert.equal(isTracker('não é url'), false);
});

test('melhores hunts: 3 por XP, melhor gold e melhor shiny fora da Outland', () => {
  const rows = [
    { slug: 'a', name: 'A', region: 'outland', xpH: 100, goldH: 1, shinyH: 0.9 },
    { slug: 'b', name: 'B', region: 'kanto', xpH: 90, goldH: 5, shinyH: 0 },
    { slug: 'c', name: 'C', region: 'kanto', xpH: 80, goldH: 2, shinyH: 0.2 },
    { slug: 'd', name: 'D', region: 'johto', xpH: 10, goldH: 3, shinyH: 0.5 },
  ];
  const r = rankHunts(rows, 'b');
  assert.deepEqual(r.map((x) => x.slug), ['a', 'b', 'c', 'd']);
  assert.deepEqual(r[0].tags, ['melhor XP']);
  assert.deepEqual(r[1].tags, ['melhor gold']);
  assert.equal(r[1].current, true);
  assert.deepEqual(r[3].tags, ['melhor shiny']); // a Outland (0,9) não conta
  assert.deepEqual(rankHunts([], null), []);
});

test('próximo nível: falta / XP por hora', () => {
  assert.equal(levelEta({ xpNivel: 50, xpProximo: 150 }, 100), 3600_000);
  assert.equal(levelEta({ xpNivel: 0, xpProximo: 100 }, 0), null);
  assert.equal(levelEta({}, 100), null);
});

test('voltar sozinho: no máximo 3 por hora', () => {
  const now = 10 * 3600_000;
  assert.equal(canRetake([], now), true);
  assert.equal(canRetake([now - 1000, now - 2000], now), true);
  assert.equal(canRetake([now - 1000, now - 2000, now - 3000], now), false);
  assert.equal(canRetake([now - 2 * 3600_000, now - 1000, now - 2000], now), true);
});

test('versão nova', () => {
  assert.equal(newerVersion('0.3.0', '0.2.0'), true);
  assert.equal(newerVersion('v0.2.1', '0.2.0'), true);
  assert.equal(newerVersion('0.2.0', '0.2.0'), false);
  assert.equal(newerVersion('0.10.0', '0.9.9'), true);
  assert.equal(newerVersion('0.1.9', '0.2.0'), false);
});

// Vigia com uma aba falsa: caça parada e "Jogar aqui".
function fakeWatch(screen, settings = {}) {
  const log = { reloads: [], events: [], notes: [], clicks: 0 };
  const acc = { id: 'x', mode: 'browser' };
  const r = { pageLoaded: true, gameOnline: true, stats: { ready: true, profile: { gold: 100 }, place: {} } };
  const wc = {
    isDestroyed: () => false,
    executeJavaScriptInIsolatedWorld: async (_w, [{ code }]) => {
      if (code.includes("'Jogar aqui'")) {
        log.clicks++;
        return true;
      }
      return screen();
    },
    executeJavaScript: async () => ({ ok: false, why: 'sem-hunt' }),
  };
  const w = new GameWatch({
    accounts: () => [acc],
    runtime: () => r,
    wc: () => wc,
    isPokeidle: () => true,
    settings: () => ({ stallReload: true, autoRetakeMin: 5, readHunt: false, ...settings }),
    reload: (_a, why) => log.reloads.push(why),
    event: (_a, t) => log.events.push(t),
    notify: (_a, t) => log.notes.push(t),
    diag: () => {},
  });
  w.stop();
  return { w, r, log };
}

test('caça parada: recarrega depois de 10 min sem o gold mudar, e só avisa na 3ª', async () => {
  const { w, r, log } = fakeWatch(() => ({ state: 'jogando', event: null, hunt: null, vote: false }));
  const t0 = 1_000_000;
  await w.tick(t0);
  await w.tick(t0 + 9 * 60_000);
  assert.equal(log.reloads.length, 0);
  await w.tick(t0 + 10 * 60_000);
  assert.equal(log.reloads.length, 1);
  await w.tick(t0 + 20 * 60_000);
  assert.equal(log.reloads.length, 2);
  await w.tick(t0 + 30 * 60_000);
  assert.equal(log.reloads.length, 2);
  assert.equal(log.notes.length, 1);
  r.stats.profile.gold = 200; // voltou a farmar
  await w.tick(t0 + 31 * 60_000);
  assert.equal(r.watch.stall.tries, 0);
});

test('Jogar aqui: espera os minutos escolhidos e para depois de 3 na hora', async () => {
  const { w, log } = fakeWatch(() => ({ state: 'outra-sessao', event: null, hunt: null, vote: false }), { stallReload: false });
  const t0 = 5_000_000;
  await w.tick(t0);
  assert.equal(log.notes.length, 1); // avisou que abriram em outro lugar
  await w.tick(t0 + 4 * 60_000);
  assert.equal(log.clicks, 0);
  await w.tick(t0 + 5 * 60_000);
  assert.equal(log.clicks, 1);
  await w.tick(t0 + 6 * 60_000);
  await w.tick(t0 + 11 * 60_000);
  await w.tick(t0 + 12 * 60_000);
  await w.tick(t0 + 17 * 60_000);
  assert.equal(log.clicks, 3);
  await w.tick(t0 + 30 * 60_000);
  assert.equal(log.clicks, 3); // parou
  assert.ok(log.notes.some((n) => n.includes('Parei')));
});

test('evento: avisa uma vez quando começa', async () => {
  const ev = { text: '+500% XP · +50% farm', xp: 500, farm: 50, leftSec: 3600 };
  const { w, log, r } = fakeWatch(() => ({ state: 'jogando', event: ev, hunt: 'Numel', vote: true }), { stallReload: false });
  await w.tick(1000);
  await w.tick(31_000);
  assert.equal(log.events.filter((e) => e.startsWith('Evento')).length, 1);
  assert.equal(w.view(r).vote, true);
});
