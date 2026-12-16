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
  // Uma conta de outro jogo (só a tela, sem painel de farm).
  const other = ctx.addAccount('Ultimate', 'https://ultimatepokeidle.com/');
  win.setSize(1600, 960);
  win.center();
  win.show();
  const H = ctx.handlers;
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
  H.select(null, 'activity');
  await shot('7-atividade.png');
  H.select(null, 'overview');
  await shot('11-visao-geral.png');
  H.select(ids[2], 'panel');
  await shot('12-painel-conta.png');
  // barra lateral recolhida (só os anéis); as abas do jogo se ajustam sozinhas
  H.settings({ sidebarMini: true });
  H.select(null, 'grid');
  await shot('16-barra-recolhida.png', 2500);
  H.settings({ sidebarMini: false });
  H.select(null, 'settings');
  await shot('8-configuracoes.png');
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
