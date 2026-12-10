# Skins

O visual do hub vem de `<html data-skin="…" data-theme="light|dark">`. Cada skin troca **só tokens** (cores, letra, raio, sombras) e o emblema do logo. O layout e os componentes são os mesmos em todas.

| Skin | Para quais jogos | Letra | Raio | Sombra | Emblema |
| --- | --- | --- | --- | --- | --- |
| `pokedex` | Monstrinhos/coleção | Segoe UI | 8/12/18 | bloco sólido deslocado | pokébola |
| `neon` — Arcade Neon (padrão do IdleHub) | Ficção científica, clicker, cyberpunk | Bahnschrift, em caixa alta no logo | 4/6/10 | brilho rosa (ciano no destaque) | losango neon |
| `taverna` — Taverna | RPG de fantasia, heróis, guildas | Georgia (números alinhados) | 3/6/10 | bloco marrom | escudo dourado |
| `pomar` — Pomar | Fazenda, colheita, cozinha | Segoe UI Variable Display | 10/16/24 | sombra suave difusa, sem contorno no cabeçalho | maçã |
| `abismo` — Abismo | Oceano, pesca, piratas | Segoe UI Variable Display | 8/12/18 | sombra profunda, contorno turquesa no destaque, cabeçalho em degradê | âncora |
| `fabrica` — Fábrica | Mineração, indústria, tycoon | Bahnschrift SemiCondensed, em caixa alta | 2/3/4 | bloco sólido, faixa amarela e preta sob o cabeçalho | engrenagem |
| `sakura` — Sakura | Anime, gacha, coleção fofa | Segoe UI Variable Display | 12/18/26 | sombra rosada suave | flor de cerejeira |

Contraste do texto do cabeçalho (`--on-red` sobre `--red`): todas as skins ficam em 4,5:1 ou mais. Pomar e Sakura usam texto escuro no cabeçalho por causa disso.

## Tokens que cada skin define

- **Cores:** `--paper`, `--paper-2`, `--card`, `--card-2`, `--ink`, `--line`, `--shadow-c`, `--muted`, `--dots`, `--red` (cor da marca: cabeçalho e destaques), `--red-d`, `--on-red`, além de semânticas (`--gold`, `--ok`, `--warn`, `--bad` e os fundos `-bg`), `--info-bg`, `--frost-*`, `--xp` e `--focus`. Uma versão clara e uma escura.
- **Forma:** `--font`, `--r-sm`/`--r-md`/`--r-lg`, `--bw`.
- **Profundidade:** `--sh-1`/`--sh-2`/`--sh-3` (níveis), `--sh-hover` (cartão sob o mouse), `--sh-active` (cartão escolhido), `--sh-dialog`.

## Criar uma skin

1. Em `src/ui/skins.css`: um bloco `:root[data-skin="id"]` (forma), um `…[data-theme="light"]` e um `…[data-theme="dark"]` (cores), e as regras do emblema `.ball`.
2. Em `src/main.js`: uma entrada em `SKINS` (`id`, `label`, `desc`, `emblem`, `words`). Ela aparece sozinha em **Ajustes → Aparência → Skin**.
3. Em `src/ui/index.html`: um `<symbol id="i-emb-<id>">` com o emblema (traço de 24×24, cores por token).
4. Prévias: `npx electron . --demo design/skins/<id> --skin <id>` tira as 15 fotos da interface.

## Regras

- Contraste do texto `--ink` sobre `--card` de pelo menos 4,5:1. Os números do farm precisam de algarismos alinhados (`lining-nums tabular-nums`).
- Não usar cor fixa em `style.css`: tudo passa por token, para a skin conseguir trocar.

## Palavras e emblema

Cada skin em `SKINS` (main.js) também traz `emblem` (o ícone `#i-<emblem>` em index.html) e `words`. Na interface, `ic('emblem')` desenha o emblema da skin atual, e o objeto `W` traz as palavras dela (o que faltar vem da Pokédex).

| Palavra | Pokédex | Neon | Taverna | Pomar | Abismo | Fábrica | Sakura |
| --- | --- | --- | --- | --- | --- | --- | --- |
| team | Sua equipe | Seus bots | Seus heróis | Sua fazenda | Sua tripulação | Suas máquinas | Seu grupo |
| player | Treinador | Piloto | Aventureiro | Fazendeiro | Capitão | Gerente | Mestre |
| unit | Pokémon | Unidade | Herói | Ajudante | Tripulante | Máquina | Companheiro |
| enemy | Selvagem | Alvo | Monstro | Praga | Criatura | Jazida | Rival |
| captures | Capturas | Coletas | Saques | Colheitas | Pescados | Extrações | Recrutas |
| shiny / shinies | Shiny / Shinies | Glitch / Glitches | Lendário / Lendários | Dourado / Dourados | Pérola / Pérolas | Minério raro / Minérios raros | Brilhante / Brilhantes |

Os nomes que vêm do jogo (nome do Pokémon, itens como "Boss Token") não mudam: são dados, não texto da interface.

## Pendências

- Cor de fundo da janela por skin: hoje `THEME_BG` em `main.js` usa as cores da Arcade Neon (a padrão); com outra skin, a janela pisca essa cor ao abrir.
