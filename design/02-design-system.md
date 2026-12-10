# Design system: IdleHub

Versão 2.0. Tema escuro único. Funciona igual no Windows e no Linux: fontes do sistema, ícones SVG locais, nenhum recurso da internet.

Fonte da verdade: os tokens em `src/ui/tokens.css`. O `style.css` só usa `var(--…)` e nunca hex solto.

## 1. Tokens

### Cor

| Token | Valor | Uso | Contraste |
|---|---|---|---|
| `--bg-0` | `#0d1016` | Fundo do app, área atrás do jogo | — |
| `--bg-1` | `#141922` | Barra lateral, barra de topo, seções | — |
| `--bg-2` | `#1b212c` | Tile, cartão, controle | — |
| `--bg-3` | `#242b38` | Hover de linha e controle | — |
| `--line` | `#2b3342` | Bordas e divisórias | — |
| `--line-strong` | `#3a4457` | Borda em hover, trilho do toggle | — |
| `--text` | `#e8ebf1` | Texto principal | 14,9:1 em bg-1 |
| `--text-2` | `#a3abba` | Texto secundário, rótulos | 7,6:1 em bg-1 |
| `--text-3` | `#7f889a` | Dicas, legendas, inativo | 4,9:1 em bg-1 (AA) |
| `--accent` | `#7aa2ff` | Seleção, foco, ação principal | 7,9:1 com `--accent-ink` |
| `--accent-ink` | `#0b1020` | Texto sobre `--accent` | — |
| `--accent-soft` | `rgb(122 162 255 / .14)` | Fundo de item selecionado | — |
| `--ok` | `#3ecf8e` | Online, concluído | 8,6:1 em bg-1 |
| `--warn` | `#f5b041` | Conectando, estoque baixo | 9,6:1 em bg-1 |
| `--bad` | `#ff6b6b` | Parado, erro, remover | 5,9:1 em bg-1 |
| `--rare` | `#f7d046` | Drop raro e shiny (o "ouro" do jogador) | 11:1 em bg-1 |
| `--rare-soft` | `rgb(247 208 70 / .10)` | Fundo de tile raro | — |
| `--brand` | `#ef4b4b` | Só o logo (pokébola) | — |

Regras:
- O dourado (`--rare`) é reservado para drops raros e shinies. Nunca use em botão ou navegação.
- Um item **inativo** usa `--text-3`, não opacidade. Opacidade derruba o contraste abaixo de AA.
- Status nunca depende só da cor: o ponto vem sempre com rótulo ou forma. "Parado" usa um anel vazado.

### Tipografia

Pilha de fontes: `"Segoe UI Variable Text", "Segoe UI", Inter, Cantarell, "Noto Sans", Ubuntu, system-ui, sans-serif`. No Linux cai em Cantarell, Noto Sans ou Ubuntu, que estão presentes nas distros comuns.

Números usam `font-variant-numeric: tabular-nums` sempre.

| Token | Tamanho/altura | Peso | Uso |
|---|---|---|---|
| `--fs-xs` | 12/16 | 500 | Legenda, badge, rótulo de tile |
| `--fs-sm` | 13/18 | 400 | Texto secundário, tabela |
| `--fs-md` | 14/20 | 400 | Corpo, botões |
| `--fs-lg` | 16/22 | 600 | Título de seção |
| `--fs-xl` | 20/26 | 650 | Título de página, valor de tile |
| `--fs-kpi` | 28/32 | 700 | KPI de destaque |

O mínimo é 12 px. Nada de 11 px.

### Espaço, raio, sombra e movimento

| Grupo | Tokens |
|---|---|
| Espaço (base de 4) | `--s-1` 4 · `--s-2` 8 · `--s-3` 12 · `--s-4` 16 · `--s-5` 24 · `--s-6` 32 |
| Raio | `--r-sm` 6 (controle) · `--r-md` 10 (cartão, tile, seção) · `--r-pill` 999 (chip, badge, toggle) |
| Sombra | `--shadow-1` `0 1px 2px rgb(0 0 0 / .3)` (cartão em hover) · `--shadow-2` `0 8px 24px rgb(0 0 0 / .45)` (diálogo, toast, menu) |
| Movimento | `--t-fast` 120 ms · `--t-med` 200 ms · `ease-out`. Com `prefers-reduced-motion`, vai a 0. |

### Medidas do layout

Estas medidas são lidas também por `main.js`, que posiciona as abas do jogo.

| Token | Valor |
|---|---|
| `--sidebar-w` | 232 px |
| `--topbar-h` | 48 px |
| `--cell-head-h` | 32 px |
| `--control-h` | 32 px (alvo mínimo de clique: 28 px) |

## 2. Ícones

- Sprite SVG embutido no `index.html` (`<symbol id="i-…">`).
- Grade de 24 px, traço de 1,75 px, `stroke="currentColor"`, então o ícone herda a cor do texto.
- Uso: `<svg class="i"><use href="#i-grid"/></svg>`, com tamanho de 18 px (`.i`) ou 16 px (`.i-sm`).
- Conjunto: `grid`, `chart`, `calendar`, `target`, `bell`, `settings`, `plus`, `play`, `snow`, `sun`, `expand`, `star`, `refresh`, `volume`, `mute`, `leaf`, `monitor`, `window`, `arrow-up`, `arrow-down`, `key`, `edit`, `trash`, `cpu`, `gem`, `x`, `check`.
- Emojis ficam só no conteúdo vindo do jogo (nomes de item). Eles mudam entre Windows e Linux.

## 3. Componentes

### Botão `.btn`

| Variante | Classe | Uso |
|---|---|---|
| Padrão | `.btn` | Ações comuns |
| Principal | `.btn.primary` | Uma por tela: "Adicionar conta", "Descongelar", "Usar esta sessão" |
| Fantasma | `.btn.ghost` | Ações de barra de topo e cabeçalho de célula |
| Perigo | `.btn.danger` | Remover (texto vermelho, fundo vermelho só no hover) |
| Só ícone | `.btn.icon` | Quadrado de 32×32 (ou 28 em `.sm`), sempre com `title` e `aria-label` |

Estados:
- **Hover:** fundo `--bg-3` e borda `--line-strong`.
- **Ativo:** desloca 1 px para baixo.
- **Foco:** anel de 2 px `--accent` com `outline-offset` 2.
- **Desabilitado:** texto `--text-3` e `cursor: default`.
- **Ligado (toggle):** `aria-pressed="true"`, com fundo `--accent-soft` e texto `--accent`.

### Segmentado `.seg`

- Grupo de opções exclusivas, como Navegador/Leve ou Grade/Colunas/Foco.
- O item ligado usa fundo `--accent` e texto `--accent-ink`.
- A altura é `--control-h`.
- Leva `role="group"` e cada botão leva `aria-pressed`.

### Interruptor `.toggle`

- Substitui o checkbox em Configurações: um `<input type="checkbox">` real, estilizado com `appearance: none`.
- Trilho de 36×20 e bolinha de 14. Desligado, o trilho é `--line-strong`; ligado, é `--accent`.
- Linha de opção `.opt`: título (`--fs-md`), descrição (`--fs-sm` em `--text-3`) e o toggle alinhado à direita. A linha inteira é clicável.
- Na tabela de Objetivos fica o checkbox `.check` (18 px, marcado em `--ok`), porque lá é marcar tarefa, não ligar ou desligar uma opção.

### Tile `.tile` e KPI `.kpi`

- **`.tile`:** rótulo `--fs-xs` em `--text-2`, valor `--fs-xl` e dica opcional `--fs-xs` em `--text-3`.
- **`.kpi`:** é o tile de destaque, com valor `--fs-kpi`. Cada painel tem no máximo 3 KPIs, sempre na ordem gold/h, XP/h e raros.
- **`.tile.rare`:** borda e valor em `--rare`, fundo `--rare-soft`.
- **`.tile.zero`:** quando a quantidade é zero, o valor fica em `--text-3` e a borda tracejada. Não usa opacidade.

### Linha de conta `.acc-row` (barra lateral)

- Uma linha de 48 px com: ponto de status, nome (`--fs-md` 600), nível e local (`--fs-xs` `--text-3`), e o ganho/h alinhado à direita.
- Hover em `--bg-3`. A conta selecionada leva fundo `--accent-soft` e uma barra de 3 px `--accent` à esquerda.
- Clicar abre o painel da conta. O ícone `monitor` ou `leaf` aparece pequeno ao lado do nome; `snow` aparece quando a tela está congelada.

### Cartão de conta `.acc-card` (Visão geral e grade leve)

- Cabeçalho: status, nome e um selo do modo.
- Depois, 3 KPIs compactos e uma lista de linhas `.kv` (rótulo à esquerda, valor à direita).
- Por último, os chips de drops raros e os alertas.

### Barra de topo `.topbar`

- Altura `--topbar-h`, fundo `--bg-1`, borda inferior.
- À esquerda: título da página (`--fs-lg`) e subtítulo em `--text-3`.
- À direita: ações da página (`.btn.ghost` e `.seg`).
- Nas telas do jogo e da grade, a barra fica acima das abas do jogo. `main.js` desloca as abas pela altura dela.

### Cabeçalho de célula `.cell-head`

- Altura `--cell-head-h`.
- À esquerda: status, nome e metadados. À direita: botões `.btn.icon.sm.ghost`, que ficam em `--text-3` e passam para `--text` no hover da célula.

### Chip `.chip`

- Pílula de 26 px usada em filtros (Atividade) e em pequenos rótulos.
- O chip ligado usa `--accent-soft` e texto `--accent`.
- O chip de raro (`.chip.rare`) usa texto `--rare` e fundo `--rare-soft`.

### Badge `.badge`

- Pílula de 18 px, `--fs-xs` 700.
- Contagem pendente usa fundo `--warn` e texto `--accent-ink`. Some quando está vazio.

### Status `.status`

- O ponto `.dot` mede 8 px.
- Cores e formas: online `--ok`; conectando `--warn` pulsando (sem animação com reduced-motion); parado com anel vazado `--bad`; desligado em `--text-3`.
- Sempre há um rótulo junto, visível ou em `title` com `aria-label`.

### Banner `.banner`

- Borda à esquerda de 3 px na cor semântica e fundo `--bg-1`.
- Começa com um ícone. Variantes: `info`, `ok`, `warn` e `bad`.

### Toast `.toast`

- Canto inferior direito, `--shadow-2`, some em 2,5 s.
- Mostra "Salvo" ao mudar uma configuração e o resultado de ações.

### Tabela `table.data`

- Cabeçalho em `--fs-xs` `--text-2`, maiúsculo, com tracking de .04em.
- Linhas de 36 px, hover em `--bg-3`, números alinhados à direita (`.n`) e células que não quebram (`white-space: nowrap`).

## 4. Padrões

- **Página:** barra de topo, depois `.page` (padding `--s-5`, largura máxima de 1280) e então seções `.section`.
- **Configurações:** uma `.section` por grupo, com cabeçalho (ícone + título + descrição) e linhas `.opt`.
- **Vazio:** ícone de 32 px em `--text-3`, uma frase e, quando houver, uma ação. Fica centralizado.
- **Foco do teclado:** todo controle mostra o anel `:focus-visible`. `Esc` fecha diálogos. As setas não são necessárias.
