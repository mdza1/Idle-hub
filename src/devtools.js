'use strict';
// Testes automáticos (--smoke) e preview com dados de exemplo (--demo <pasta>). Não roda no uso normal.
const path = require('node:path');
const fs = require('node:fs');

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

function fakeFarm(ctx, id, i, nick, level) {
  const r = ctx.runtime(ctx.accountById(id));
  r.stats.session.start = Date.now() - (40 + i * 25) * 60_000;
  r.stats.handle({
    t: 'welcome',
    hunts: [{ slug: 'toxi', nome: 'Toxic Toxicroak', area: 'outland', nivel: 150 }, { slug: 'snover', nome: 'Snover', area: 'orre', nivel: 1000 }],
    catalogoBolas: [{ id: 1, nome: 'Ultra Ball', priceGold: 120 }],
    itensNossos: [{ id: 50, name: 'Hyper Potion', npcPrice: 60, category: 'heal' }, { id: 51, name: 'Revive', npcPrice: 300, category: 'revive' }],
    estado: {
      nick, level, gold: 1.4e9 - i * 3e8, diamonds: 9, orbs: 0, xpNivel: 48e6, xpProximo: 105e6,
      huntSlug: i === 0 ? 'snover' : 'toxi', activeId: 1,
      pokemons: [['Charizard', 'Dragapult', 'Metagross', 'Gengar'][i % 4], 'Lucario', 'Garchomp', 'Gardevoir', 'Tyranitar']
        .map((nome, k) => ({ id: k + 1, nome, level: level - 13 - k * 40, hp: 19050, maxHp: 37488 })),
      balls: { 1: 2384 }, items: { 50: 376, 51: i === 3 ? 4 : 212 },
      automation: { ballIds: [1], potionIds: [50], reviveIds: [51], autoBallAteCapturar: true, autoPotion: true, autoRevive: true },
      passe: { ultimo: i % 2 ? Math.floor((Date.now() - 3 * 3600_000) / 86_400_000) : 0 },
    },
  });
  const evs = [];
  for (let k = 0; k < 120 + i * 40; k++) {
    evs.push({ k: 'morte', quem: 'selvagem', xpTreinador: 433851, xpPokemon: 433851, ouro: 2692,
      drops: k % 9 === 0 ? [{ nome: 'Poison Barb', qtd: 2 }] : k % 13 === 0 ? [{ nome: 'Toxic Gland', qtd: 1 }] : [] });
  }
  if (i > 0) {
    evs.push({ k: 'morte', quem: 'selvagem', xp: 1, ouro: 1, drops: [{ nome: 'Sacrifice Bone', qtd: 3 + i }, { itemId: 70000, qtd: i }, { nome: 'Key Fragment', qtd: 2 }] });
    if (i === 2) evs.push({ k: 'morte', quem: 'selvagem', xp: 1, ouro: 1, drops: [{ nome: 'Shiny Stone Fragment', qtd: 1 }] });
  }
  for (let k = 0; k < 30; k++) evs.push({ k: 'cura', itemId: 50 });
  for (const [k, nome] of ['Toxicroak', 'Croagunk', 'Toxicroak', 'Skorupi', 'Drapion', 'Toxicroak', 'Snover'].slice(0, 3 + i).entries())
    evs.push({ k: 'capturado', pokemon: { nome, shiny: i === 2 && k === 1 } });
  evs.push({ k: 'spawn', slot: 1, nome: i === 0 ? 'Snover' : 'Toxicroak', level: i === 0 ? 1000 : 150, hp: 40, maxHp: 100 });
  if (i === 2) evs.push({ k: 'bola', ballId: 1, shiny: true });
  r.stats.handle({ t: 'batalha', ev: evs });
  if (i === 1) r.stats.handle({ t: 'batalha', ev: [{ k: 'marketVendido', descricao: 'Sacrifice Bone x5', valor: 250000, moeda: 'gold' }] });
}

// Capturas de exemplo: shiny, nota calculada, nota que chega depois, IV alto no Ultimate e as comuns (que não aparecem).
function fakeCaptures(ctx, pokeId, ultId) {
  const ivs = (hp, atk, def, spAtk, spDef, speed) => ({ hp, atk, def, spAtk, spDef, speed });
  const poke = ctx.runtime(ctx.accountById(pokeId)).stats;
  poke.handle({ t: 'batalha', ev: [
    { k: 'capturado', pokemon: { id: 901, nome: 'Garchomp', level: 62, shiny: false, speciesId: 445, quality: 1.574, potencia: 4, ivs: ivs(27, 31, 22, 14, 25, 30) } },
    { k: 'capturado', paraDepot: true, pokemon: { id: 902, nome: 'Snorlax', level: 48, shiny: true, speciesId: 143, quality: 1.312, potencia: 3, ivs: ivs(30, 26, 21, 12, 28, 9) } },
    { k: 'capturado', pokemon: { id: 903, nome: 'Snover', level: 60, shiny: false, speciesId: 459, quality: 1.597, potencia: 3, ivs: ivs(19, 21, 27, 25, 23, 23) } },
    { k: 'capturado', pokemon: { id: 904, nome: 'Lucario', level: 50, shiny: false, speciesId: 999999 } },
  ] });
  poke.handle({ t: 'estado', estado: { pkMud: [{ id: 904, nome: 'Lucario', nota: 4.12 }] } });
  const ult = ctx.runtime(ctx.accountById(ultId)).stats;
  const mon = (species, shiny, list, extra) => ({ species, name: species.toUpperCase(), level: 1, shiny, ivs: Object.fromEntries(['hp', 'atk', 'def', 'spa', 'spd', 'spe'].map((k, i) => [k, list[i]])), ...extra });
  const report = (m, more) => ({ outcome: 'win', captured: true, capture_ball: 'ultra_ball', foe: { species: m.species, name: m.name, level: 999, shiny: m.shiny }, capture: { mon: m }, ...more });
  ult.handleApi('/api/idle/batch', { ok: true, batch_id: 'demo', encounters: 4, victories: 4, captures: 4, reports: [
    report(mon('umbreon', true, [28, 24, 31, 19, 30, 27], { gender: 'M', nature: 'calm', ability: 'synchronize', speciesTierLabel: 'Rara' })),
    report(mon('tyranitar', false, [31, 29, 26, 18, 24, 25], { gender: 'F', nature: 'adamant', ability: 'sand_stream', speciesTierLabel: 'Épica' }), { auto_sale: { gold: 125000 } }),
    report(mon('pidgey', false, [10, 12, 9, 20, 15, 11], { gender: 'M' })),
    { outcome: 'win', captured: true, foe: { species: 'gyarados', name: 'GYARADOS', level: 500, shiny: true } },
  ] });
}

// Histórico de exemplo dos últimos dias.
function fakeHistory(ctx, ids) {
  for (let d = 1; d <= 6; d++) {
    const t = new Date(Date.now() - d * 86_400_000);
    const key = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    ctx.history.days[key] = Object.fromEntries(ids.map((id, i) => [id, {
      xpTrainer: (900 - d * 40 + i * 60) * 1e6, xpPokemon: (900 - d * 40) * 1e6, gold: (6 + i - d * 0.3) * 1e6, kills: 4000 + i * 300 - d * 90,
      bosses: d % 3, captures: 3 + i, shinySeen: d === 2 && i === 1 ? 1 : 0, shinyCaught: 0,
      rare: i ? { osso: 6 + d, bossToken: 2, fragChave: d % 4 } : {}, onlineMs: (20 + i - d * 0.5) * 3600_000,
    }]));
  }
}

async function demo(ctx, outDir) {
  const { win } = ctx;
  const { desktopCapturer } = require('electron');
  const shot = async (name, extra = 1200) => {
    await wait(extra);
    const [w, h] = win.getSize();
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: w, height: h } });
    // Só a janela de teste (pelo id). Nunca procurar pelo nome: isso pegaria a janela real do app, com as suas contas.
    const src = sources.find((s) => s.id === win.getMediaSourceId());
    if (src) fs.writeFileSync(path.join(outDir, name), src.thumbnail.toPNG());
    console.log(`DEMO ${name} ${src ? 'ok' : 'sem janela'} ${JSON.stringify(ctx.handlers.state().selected)}`);
  };
  const names = [['Main', 'Treinador1', 1455, 'browser'], ['ACC2', 'Treinador2', 1189, 'browser'], ['ACC3', 'Treinador3', 1293, 'light'], ['ACC4', 'Treinador4', 980, 'light']];
  const ids = names.map(([n]) => ctx.addAccount(n));
  ids.forEach((id, i) => {
    const [, nick, level, mode] = names[i];
    const acc = ctx.accountById(id);
    if (mode === 'light') {
      ctx.destroyView(acc);
      acc.mode = 'light';
      ctx.runtime(acc).lightStatus = 'online';
    }
    fakeFarm(ctx, id, i, nick, level);
  });
  fakeHistory(ctx, ids);
  ctx.historyTick();
  // Vigia da tela e /hunt de exemplo na primeira conta (modo navegador).
  const now = Date.now();
  ctx.runtime(ctx.accountById(ids[0])).watch = {
    state: 'outra-sessao', event: { text: '+500% XP · +50% farm', xp: 500, farm: 50, leftSec: 11_520, endsAt: now + 11_520_000 }, hunt: 'Numel · Outland 13', vote: true,
    retakes: [now - 600_000], retakeAt: now + 480_000, stall: { gold: 1, at: now, tries: 0 }, huntAt: now,
    huntInfo: {
      at: now, mon: { name: 'Garchomp', level: 1455 }, bonusXp: 2.85, boosts: [{ name: 'Shiny Boost', until: now + 5_400_000 }],
      best: [
        { slug: 'o13', name: 'Outland 13', region: 'outland', xpH: 91_200_000, goldH: 4_800_000, shinyH: 0, tags: ['melhor XP'], current: true },
        { slug: 'o12', name: 'Outland 12', region: 'outland', xpH: 84_100_000, goldH: 4_100_000, shinyH: 0, tags: [], current: false },
        { slug: 'tf', name: 'Torre Fantasma', region: 'kanto', xpH: 40_300_000, goldH: 6_100_000, shinyH: 0.12, tags: ['melhor gold'], current: false },
        { slug: 'sn', name: 'Safari Noturno', region: 'johto', xpH: 22_000_000, goldH: 2_000_000, shinyH: 0.31, tags: ['melhor shiny'], current: false },
      ],
    },
  };
  // Uma conta de outro jogo (só a tela, sem painel de farm).
  const other = ctx.addAccount('Ultimate', 'https://ultimatepokeidle.com/');
  win.setSize(1600, 960);
  win.center();
  win.show();
  const H = ctx.handlers;
  // A demo começa sem contas, como uma primeira abertura: fecha o passo a passo para as fotos.
  await win.webContents.executeJavaScript('document.querySelector("dialog.tutorial")?.close()');
  // --skin <id>: tira as fotos com essa skin (prévias das skins)
  const skinArg = process.argv.indexOf('--skin');
  if (skinArg > 0) H.settings({ skin: process.argv[skinArg + 1] });
  H.settings({ theme: 'light' });
  H.layout('grid');
  await shot('1-grade.png', 12000);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 50; i++) H.state();
  console.log(`DEMO montar o estado: ${(Number(process.hrtime.bigint() - t0) / 5e7).toFixed(1)} ms, ${Math.round(JSON.stringify(H.state()).length / 1024)} KB`);
  H.hide(other, true);
  H.hide(ids[3], true);
  await shot('17-escondidas.png', 2000);
  console.log(`DEMO escondida: aba viva=${!!ctx.rt.get(other).view} lugar=${ctx.rt.get(other).placed}`);
  H.hide(other, false);
  H.hide(ids[3], false);
  await wait(800);
  const where = () => `${ctx.rt.get(ids[0]).placed} | ${ctx.rt.get(other).placed}`;
  console.log(`DEMO na tela: ${where()}`);
  win.minimize();
  await wait(1000);
  console.log(`DEMO minimizado: ${where()}`);
  win.restore();
  await wait(1000);
  console.log(`DEMO restaurado: ${where()}`);
  H.select(other, 'panel');
  await shot('13-outro-jogo.png', 1500);
  H.settings({ theme: 'dark' });
  H.layout('grid');
  await shot('14-grade-escuro.png', 2500);
  H.select(ids[2], 'panel');
  await shot('15-painel-escuro.png', 1500);
  H.settings({ theme: 'light' });
  H.layout('focus');
  await shot('2-foco.png', 2500);
  H.layout('cols');
  await shot('3-colunas.png', 2500);
  await H.freeze(ids[1], true);
  H.layout('grid');
  await shot('4-congelada.png', 2000);
  H.select(null, 'history');
  await shot('5-historico.png');
  H.select(null, 'goals');
  await shot('6-objetivos.png');
  await wait(4000); // lista de espécies (nota)
  fakeCaptures(ctx, ids[0], other);
  H.select(null, 'activity');
  await shot('7-atividade.png');
  const page = (js) => win.webContents.executeJavaScript(js);
  console.log(`DEMO capturas: ${JSON.stringify(H.state().activity.filter((e) => e.mon).map((e) => `${e.kind} ${e.body}`))}`);
  for (const name of ['Umbreon', 'Garchomp']) {
    await page(`[...document.querySelectorAll('.cap-row')].find((b) => b.textContent.includes('${name}'))?.click()`);
  }
  await shot('18-captura-aberta.png');
  await page('document.querySelector(\'[data-activity="caught"]\').click()');
  await shot('19-filtro-capturas.png');
  await page('document.querySelectorAll(\'.cap-row[aria-expanded="true"]\').forEach((b) => b.click())');
  console.log(`DEMO abertas depois de fechar: ${await page('document.querySelectorAll(".cap-det").length')}`);
  await page('document.querySelector(\'[data-activity="all"]\').click()');
  await page('document.querySelector(".cap-row").click()');
  H.select(other, 'panel');
  await shot('20-captura-no-painel.png', 1500);
  H.select(null, 'overview');
  await shot('11-visao-geral.png');
  H.select(ids[2], 'panel');
  await shot('12-painel-conta.png');
  H.select(ids[0], 'panel');
  await shot('21-vigia-e-hunt.png', 1500);
  win.webContents.executeJavaScript('document.querySelector("#stage").scrollTop = 520');
  await shot('22-melhores-hunts.png', 800);
  win.webContents.executeJavaScript('document.querySelector("#stage").scrollTop = 0');
  // barra lateral recolhida (só os anéis); as abas do jogo se ajustam sozinhas
  H.settings({ sidebarMini: true });
  H.select(null, 'grid');
  await shot('16-barra-recolhida.png', 2500);
  H.settings({ sidebarMini: false });
  H.select(null, 'settings');
  await shot('8-configuracoes.png');
  await win.webContents.executeJavaScript('document.querySelector("#stage").scrollTop = [...document.querySelectorAll("#stage h2")].find((h) => h.textContent.includes("Desempenho"))?.offsetTop - 20');
  await shot('23-configuracoes-vigia.png', 800);
  win.webContents.executeJavaScript('document.querySelector("#stage").scrollTop = 99999');
  await shot('9-configuracoes-2.png');
  H.report(true);
  await wait(1500);
  const { BrowserWindow } = require('electron');
  const rep = BrowserWindow.getAllWindows().find((w) => w !== win);
  if (rep) {
    rep.setBounds({ x: 40, y: 40, width: 360, height: 560 });
    await wait(1200);
    const img = await rep.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, '10-relatorio-flutuante.png'), img.toPNG());
    console.log('DEMO 10-relatorio-flutuante.png ok');
  }
  ctx.quit();
}

async function smoke(ctx) {
  const { win } = ctx;
  const ok = await win.webContents.executeJavaScript('!!document.querySelector("#app") && typeof window.idlehub === "object"');
  console.log(`SMOKE ui=${ok} accounts=${ctx.accounts().length}`);
  if (process.argv.includes('--full')) {
    const a = ctx.addAccount('Teste A');
    const b = ctx.addAccount('Teste B');
    const view = ctx.rt.get(a).view.webContents;
    await new Promise((res) => {
      view.once('did-finish-load', res);
      view.once('did-fail-load', res);
    });
    console.log(`SMOKE tab url=${view.getURL()}`);
    for (const page of ['grid', 'history', 'goals', 'activity', 'settings', 'overview']) {
      ctx.handlers.select(null, page);
      await wait(300);
      const len = await win.webContents.executeJavaScript('document.querySelector("#stage").innerText.length');
      console.log(`SMOKE page ${page} chars=${len}`);
    }
    for (const l of ['grid', 'cols', 'focus']) {
      ctx.handlers.layout(l);
      await wait(200);
      console.log(`SMOKE layout ${l} A=${JSON.stringify(ctx.rt.get(a).view.getBounds())}`);
    }
    await ctx.handlers.freeze(a, true);
    console.log(`SMOKE frozen shown=${ctx.rt.get(a).shown} snapshot=${!!ctx.rt.get(a).snapshot}`);
    await ctx.handlers.freeze(a, false);
    ctx.handlers.goal('prey', a, true);
    console.log(`SMOKE goal prey=${ctx.handlers.state().goals.tasks.find((t) => t.id === 'prey').done[a]}`);
    ctx.handlers.report(true);
    await wait(1500);
    console.log(`SMOKE report open=${ctx.handlers.state().reportOpen}`);
    ctx.handlers.report(false);
    await ctx.setMode(b, 'light');
    console.log(`SMOKE light status=${ctx.accountState(ctx.accountById(b)).status}`);
    await wait(5500);
    console.log(`SMOKE metrics=${JSON.stringify(ctx.handlers.state().metrics)} A=${JSON.stringify(ctx.accountState(ctx.accountById(a)).metrics)}`);
    // Login trazido do navegador numa conta de outro jogo (token falso, só testa a gravação).
    const u = ctx.addAccount('Teste U', 'https://ultimatepokeidle.com/');
    const fake = JSON.stringify({ site: 'ultimatepokeidle.com', items: { pokemmo_token: 'token-de-teste-123', pokemmo_username: 'teste_u' } });
    const who = await ctx.importSession(u, fake);
    const { BrowserWindow } = require('electron');
    const check = new BrowserWindow({ show: false, webPreferences: { session: ctx.rt.get(u).view.webContents.session } });
    await check.loadURL('https://ultimatepokeidle.com/robots.txt').catch(() => {});
    const saved = await check.webContents.executeJavaScript("localStorage.getItem('pokemmo_token') + '|' + localStorage.getItem('pokemmo_username')");
    check.destroy();
    let wrong = '';
    try {
      await ctx.importSession(u, JSON.stringify({ site: 'pokeidle.io', items: { sessao: '{"nick":"x","token":"12345678"}' } }));
    } catch (err) {
      wrong = err.message;
    }
    const bm = await win.webContents.executeJavaScript('bookmarklet()');
    let bmOk = true;
    try {
      new Function(bm.replace(/^javascript:/, '')); // eslint-disable-line no-new-func
    } catch {
      bmOk = false;
    }
    console.log(`SMOKE import who=${who} saved=${saved} wrongSite="${wrong}" bookmarklet=${bmOk} len=${bm.length}`);
    // Levar/trazer contas: exporta, apaga a conta do Ultimate e traz de volta com o login.
    // O jogo de verdade apaga um login falso ao abrir, então a aba fica fechada durante o teste.
    const storage = async (acc, code) => {
      const w = new BrowserWindow({ show: false, webPreferences: { session: ctx.sessionOf(acc) } });
      await w.loadURL('https://ultimatepokeidle.com/robots.txt').catch(() => {});
      const v = await w.webContents.executeJavaScript(code);
      w.destroy();
      return v;
    };
    ctx.destroyView(ctx.accountById(u));
    await storage(ctx.accountById(u), "localStorage.setItem('pokemmo_token', 'token-de-teste-123'); localStorage.setItem('pokemmo_username', 'teste_u'); true");
    const file = require('path').join(ctx.app.getPath('temp'), 'idlehub-smoke-contas.json');
    const out = await ctx.exportAccountsTo(file);
    await ctx.removeAccount(u);
    const back = await ctx.importAccountsFrom(file, { open: false });
    const again = await ctx.importAccountsFrom(file, { open: false });
    const u2 = ctx.accounts().find((x) => x.name === 'Teste U');
    const saved2 = await storage(u2, "localStorage.getItem('pokemmo_token')");
    require('fs').rmSync(file, { force: true });
    console.log(`SMOKE transfer total=${out.total} withLogin=${out.withLogin} added=${back.added.join('+')} again=${again.added.length}/${again.skipped.length} token=${saved2}`);
    await ctx.removeAccount(u2.id);
    await ctx.removeAccount(a);
    await ctx.removeAccount(b);
  }
  setTimeout(() => ctx.quit(), 500);
}

function run(ctx) {
  const start = () => {
    if (process.argv.includes('--demo')) {
      const out = process.argv[process.argv.indexOf('--demo') + 1];
      demo(ctx, out).catch((err) => {
        console.log(`DEMO erro ${err.stack}`);
        ctx.quit();
      });
    } else {
      smoke(ctx).catch((err) => {
        console.log(`SMOKE erro ${err.stack}`);
        ctx.quit();
      });
    }
  };
  ctx.win.webContents.once('did-finish-load', start);
}

module.exports = { run };
