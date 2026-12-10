'use strict';
// Imagens dos Pokémon e itens (ícones do PokéSprite: https://github.com/msikma/pokesprite).
// A interface pede "sprite://img/<caminho>"; o IdleHub procura o arquivo nesta ordem:
//   1. pasta sprites/ do projeto (cópia local, funciona sem internet; criada por scripts/get-sprites.js)
//   2. cache na pasta de dados (sprites/)
//   3. jsDelivr (CDN do GitHub do PokéSprite), uma vez só; depois fica no cache
// As imagens são © Nintendo/Creatures/GAME FREAK: o projeto não as distribui, só busca para quem usa.
const fs = require('fs');
const path = require('path');

const CDN = 'https://cdn.jsdelivr.net/gh/msikma/pokesprite@master/';
const SAFE = /^(pokemon-gen8\/(regular|shiny)\/[a-z0-9-]+|items\/[a-z0-9-]+\/[a-z0-9-]+)\.png$/;

// "Mr. Mime" → "mrmime", "Nidoran♀" → "nidoranf", "リザードン" fica igual.
const norm = (s) =>
  String(s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/♀/g, 'f')
    .replace(/♂/g, 'm')
    .replace(/[^a-z0-9぀-ヿ㐀-鿿]/g, '');

let data = null;
function load() {
  if (data) return data;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'sprite-names.json'), 'utf8'));
    data = { names: raw.names ?? {}, files: new Set(raw.files ?? []), noShiny: new Set(raw.noShiny ?? []), items: raw.items ?? {} };
  } catch {
    data = { names: {}, files: new Set(), noShiny: new Set(), items: {} };
  }
  return data;
}

// Formas: "Alolan Vulpix", "Vulpix de Alola", "Mega Charizard X", "CHARIZARD-GMAX"…
const FORMS = [
  [/\b(alolan?|alola)\b/, 'alola'],
  [/\b(galarian|galar)\b/, 'galar'],
  [/\b(hisuian|hisui)\b/, 'hisui'],
  [/\b(gigantamax|gmax)\b/, 'gmax'],
];

function monSlug(mon) {
  const d = load();
  for (const raw of [mon?.species, mon?.name]) {
    if (!raw) continue;
    let text = String(raw).toLowerCase().replace(/[-_]/g, ' ');
    let form = null;
    for (const [re, f] of FORMS) {
      if (re.test(text)) {
        form = f;
        text = text.replace(re, ' ');
      }
    }
    const mega = text.match(/\bmega\b(?:.*\b([xy])\b)?/);
    if (mega) {
      form = mega[1] ? `mega-${mega[1]}` : 'mega';
      text = text.replace(/\bmega\b/, ' ').replace(/\b[xy]\b/, ' ');
    }
    text = text.replace(/\b(de|da|do|shiny)\b/g, ' ');
    const base = d.names[norm(text)] ?? d.names[norm(raw)];
    if (!base) continue;
    return form && d.files.has(`${base}-${form}`) ? `${base}-${form}` : base;
  }
  return null;
}

// Caminho da imagem de um Pokémon ({ name, species?, shiny? }) ou null se não achar.
function monPath(mon) {
  const slug = monSlug(mon);
  if (!slug) return null;
  const shiny = !!mon.shiny && !load().noShiny.has(slug);
  return `pokemon-gen8/${shiny ? 'shiny' : 'regular'}/${slug}.png`;
}

// Nomes do IdleHub e do jogo em português que não batem com os nomes em inglês.
const ITEM_ALIAS = {
  pocao: 'potion', superpocao: 'superpotion', hiperpocao: 'hyperpotion', pocaomaxima: 'maxpotion', reviver: 'revive',
  revivemaximo: 'maxrevive', pokebola: 'pokeball', grandebola: 'greatball', fragshinystone: 'shinystone',
  fragmentoshinystone: 'shinystone', osso: 'rarebone', doceraro: 'rarecandy',
};
function itemPath(name) {
  const d = load();
  let k = norm(name);
  k = ITEM_ALIAS[k] ?? k;
  const p = d.items[k] ?? d.items[k.replace(/s$/, '')];
  return p ? `items/${p}.png` : null;
}

const spriteUrl = (p) => (p ? `sprite://img/${p}` : null);

// ---------- protocolo sprite:// ----------
function registerScheme(protocol) {
  protocol.registerSchemesAsPrivileged([{ scheme: 'sprite', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
}

function serve({ protocol, net, cacheDir, localDir, log = () => {} }) {
  const pending = new Map();
  async function file(rel) {
    if (!SAFE.test(rel)) return null;
    for (const dir of [localDir, cacheDir]) {
      const f = path.join(dir, ...rel.split('/'));
      if (fs.existsSync(f)) return f;
    }
    if (!pending.has(rel)) {
      pending.set(rel, (async () => {
        try {
          const res = await net.fetch(CDN + rel);
          if (!res.ok) return null;
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 200_000 || buf.subarray(1, 4).toString() !== 'PNG') return null;
          const f = path.join(cacheDir, ...rel.split('/'));
          fs.mkdirSync(path.dirname(f), { recursive: true });
          fs.writeFileSync(f, buf);
          return f;
        } catch (e) {
          log(`sprite ${rel}: ${e.message}`);
          return null;
        } finally {
          setTimeout(() => pending.delete(rel), 60_000); // não tenta de novo a toda hora o que falhou
        }
      })());
    }
    return pending.get(rel);
  }
  protocol.handle('sprite', async (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''));
    const f = await file(rel);
    if (!f) return new Response('', { status: 404 });
    return new Response(fs.readFileSync(f), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=31536000' } });
  });
  return { file };
}

module.exports = { norm, monSlug, monPath, itemPath, spriteUrl, registerScheme, serve };
