'use strict';
// perf.js usa o Electron só para medir: aqui testamos a regra de escolha, sem abrir o app.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const realLoad = Module._load;
Module._load = (req, ...rest) => (req === 'electron' ? { app: { getAppMetrics: () => [] } } : realLoad(req, ...rest));
const { ramReloadPick } = require('../src/perf');
Module._load = realLoad;

test('memória: recarrega a conta mais pesada acima do limite', () => {
  const now = 10_000_000;
  const list = [
    { id: 'a', mem: 900, shown: false },
    { id: 'b', mem: 1500, shown: false },
    { id: 'c', mem: 1300, shown: false },
  ];
  assert.equal(ramReloadPick(list, 1200, now), 'b');
  assert.equal(ramReloadPick(list, 0, now), null); // desligado
  assert.equal(ramReloadPick(list, 2000, now), null);
});

test('memória: pula a conta recarregada há pouco e a que você está usando', () => {
  const now = 10_000_000;
  const list = [
    { id: 'b', mem: 1500, shown: false, lastRamReload: now - 10 * 60_000 },
    { id: 'c', mem: 1300, shown: true, lastInput: now - 30_000 },
    { id: 'd', mem: 1250, shown: true, lastInput: now - 10 * 60_000 },
  ];
  assert.equal(ramReloadPick(list, 1200, now), 'd');
});
