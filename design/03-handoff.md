# Handoff: redesign do IdleHub 2.0

Baseado em `01-critica.md` (o que mudar) e `02-design-system.md` (tokens e componentes). O stack é Electron 45 com HTML, CSS e JS puros, sem framework. A UI fica em `src/ui/`; o posicionamento das abas do jogo, em `src/main.js`.

## Visão geral

O jogador abre o IdleHub para conferir, de relance, se as 4 contas estão online e quanto estão rendendo, e às vezes para mexer no jogo de uma conta. Por isso o redesign:

- prioriza status e ganho/h;
- tira ruído da barra lateral;
- padroniza todos os controles;
- usa só recursos que existem no Windows e no Linux.

## Estrutura (todas as telas)

```
┌──────────────┬─────────────────────────────────────────────┐
│ ● IdleHub    │ Título da página     subtítulo   [ações]    │  topbar  --topbar-h 48
│──────────────│─────────────────────────────────────────────│
│ ▦ Todas      │                                             │
│ ▤ Visão geral│                                             │
│ ▥ Histórico  │            conteúdo / abas do jogo          │
│ ◎ Objetivos 3│                                             │
│ ♪ Atividade  │                                             │
│ CONTAS     + │                                             │
│ ● Main  482k │                                             │
│ ● ACC2  394k │                                             │
│ ● ACC3  357k │                                             │
│ ● ACC4  336k │                                             │
│──────────────│                                             │
│ ⚙ CPU 4% 2,4G│                                             │
│ ▢ Relatório  │                                             │
│ ⚙ Config.    │                                             │
└──────────────┴─────────────────────────────────────────────┘
 --sidebar-w 232
```

### Contrato com `main.js`

`main.js` posiciona as abas nativas do jogo (`WebContentsView`) por cima do HTML. As medidas precisam bater com o CSS:

| Constante em `main.js` | Valor | Token CSS |
|---|---|---|
| `SIDEBAR` | 232 | `--sidebar-w` |
| `TOPBAR` (nova) | 48 | `--topbar-h` |
| `GRID_HEADER` | 32 | `--cell-head-h` |
| `GRID_GAP` | 8 | `--s-2` |

- **Tela do jogo:** a aba fica em `x = SIDEBAR`, `y = TOPBAR`, com largura `w − SIDEBAR` e altura `h − TOPBAR`.
- **Grade:** a área útil vai de `y = TOPBAR`. Cada célula começa em `TOPBAR + cell.y`, e a aba vai abaixo do cabeçalho da célula.
- **Fonte das medidas:** `snapshot()` envia `layoutMetrics {sidebar, topbar, cellHead}`. O CSS é a referência visual; se alguém mudar o CSS, precisa mudar as constantes também. Um comentário nos dois lugares avisa isso.

## Barra lateral

| Elemento | Especificação |
|---|---|
| Logo | Pokébola SVG de 20 px (`--brand`) e "IdleHub" em `--fs-lg`. Altura 48, alinhada à barra de topo. |
| Navegação | `.nav`: ícone `.i` + texto `--fs-md`, altura 36, raio `--r-sm`. Ativo: fundo `--accent-soft`, texto e ícone `--accent`. Hover: `--bg-3`. |
| Título "CONTAS" | `--fs-xs`, maiúsculo, `--text-3`. Botão `+` (`.btn.icon.sm.ghost`) à direita, que some quando já há 4 contas. |
| Linha de conta | `.acc-row` de 48 px. Linha 1: status, nome e ganho/h à direita (`--fs-sm`, tabular). Linha 2: "nv 1455 · Outland" (`--fs-xs` `--text-3`). Selecionada: `--accent-soft` com barra de 3 px à esquerda. Clicar abre o **Painel**. |
| Lista | Rolagem só quando não cabe. Com 4 contas a 48 px dá 192 px, então cabe sem rolar em 720 px de altura. |
| Rodapé | Fixo e separado por uma linha: consumo (`cpu` + texto `--fs-xs`), Relatório flutuante (ligado: `aria-pressed`) e Configurações. |

## Barra de topo por página

| Página | Título | Subtítulo | Ações (à direita) |
|---|---|---|---|
| Todas as contas | Todas as contas | "4 online · 1,6 mi gold/h" | Segmentado Grade/Colunas/Foco, "Congelar todas"/"Descongelar todas" |
| Visão geral | Visão geral | "Sessão de 1 h 55" | — |
| Painel da conta | Nome da conta | nick · local · RAM | "Abrir jogo" (navegador), segmentado Navegador/Leve |
| Jogo | Nome da conta | local | "Painel", Recarregar, Som, Congelar, Tamanho −/+ |
| Histórico | Histórico e horas | "Últimos 30 dias" | Seletor de conta |
| Objetivos | Objetivos | "Horário de Brasília" | — |
| Atividade | Atividade | "Desde que o IdleHub abriu" | — |
| Configurações | Configurações | — | — |

## Telas

### Todas as contas (grade, colunas e foco)

- Cada célula tem `.cell-head` de 32 px: status, nome em 600, "nv · gold/h" em `--text-3` (some se a célula tiver menos de 520 px de largura).
- As ações ficam em `.btn.icon.sm.ghost`: congelar `snow`/`sun`, foco `star` (só no layout Foco e só nas pequenas), abrir grande `expand` e painel `chart`.
- **Conta leve:** a célula mostra o cartão leve:
  - 3 KPIs (gold/h, XP/h, abates);
  - os drops raros como tiles `.tile.rare` ou `.tile.zero`;
  - a mensagem de erro em banner `warn`.
- **Congelada:** a imagem congelada fica em tons de cinza a 55% de brilho, com um cartão central: ícone `snow`, "Tela congelada", a dica e o botão `.btn.primary` "Descongelar".
- **Sem contas:** estado vazio com o ícone `grid`, "Adicione sua primeira conta" e `.btn.primary` "+ Adicionar conta".

### Painel da conta

1. Banners de estado: erro, modo leve, congelada, esperando, mochila.
2. **Linha de KPIs:** 3 `.kpi` com Gold/h, XP treinador/h e Drops raros (total). O raro usa a cor `--rare`.
3. Seção "Conta": tiles de nível (com barra de XP), gold, diamantes, orbs, pokémon ativo (HP) e selvagem (HP).
4. Seção "Sessão de farm · 1 h 05", com `.btn.ghost.sm` "Zerar" no cabeçalho, e os tiles secundários.
5. Seção "Drops raros": tiles raros. Os que não caíram neste lugar ficam `zero`.
6. Três colunas: Outros drops (tabela), Mochila (tabela com chip "auto") e Últimos avisos (lista).
7. Seção "Ajustes desta conta": modo gráfico (select), tamanho −/+, ordem ↑/↓, destaque no Foco, Entrar com Google, Renomear e Remover (`danger`, no fim e à direita).

Motivo da ordem: o jogador olha primeiro "está rendendo?". A configuração da conta é rara, então vai para o fim.

### Visão geral

- Linha de 5 KPIs agregados: contas online, gold/h somado, XP/h somado, raros na sessão e uso do IdleHub.
- Grade de `.acc-card`, com colunas de no mínimo 300 px.

### Histórico e horas

- 6 tiles: XP, gold e horas de hoje e dos últimos 7 dias.
- Tabela `table.data` "Por dia" e, ao lado, "Horas hoje por conta".
- Os drops raros de cada dia aparecem como chips `.chip.rare`, sem quebra no meio do nome.

### Objetivos

- Uma tabela por lista (Diárias e Semanais). Na primeira coluna, a tarefa com chip "auto" quando se marca sozinha. Na segunda, o prazo em `--text-3`. Depois, uma coluna `.check` por conta.
- Linha com todas as contas concluídas: texto em `--text-3` e ícone `check` `--ok`.
- Ao lado, "Próximos horários" em linhas `.kv`, com o tempo restante em destaque.

### Atividade

- Chips de filtro. Lista com hora (`--fs-xs` `--text-3`), um chip com o nome da conta, ícone do tipo, título em 600 e corpo.
- Raros em `--rare` e problemas em `--warn`.
- O vazio depende do filtro: "Nenhum drop raro ainda".

### Configurações

- Seções com cabeçalho (ícone, título e descrição de uma linha): **Avisos e sons**, **Aplicativo**, **Desempenho** e **Extensões**.
- Cada opção é uma linha `.opt` com toggle. Ao mudar, aparece o toast "Salvo".
- **Aplicativo** muda o texto conforme o sistema:
  - Windows: "Iniciar com o Windows" e "ícone perto do relógio".
  - Linux: "Iniciar junto com o computador" e "ícone na bandeja do sistema".
  - O texto vem de `state.platform`.
- **Extensões:** o caminho de exemplo também muda conforme o sistema (veja a seção Linux).

### Relatório flutuante

- Usa os mesmos tokens. O cabeçalho tem os totais em 3 KPIs pequenos; abaixo vem um cartão compacto por conta.
- Clicar num cartão abre o painel da conta na janela principal.

## Estados e interações

| Elemento | Estado | Comportamento |
|---|---|---|
| Qualquer controle | Foco pelo teclado | Anel de 2 px `--accent`, `outline-offset` 2 |
| `.acc-row` | Hover / selecionada | `--bg-3` / `--accent-soft` com barra |
| `.btn` | Ativo | `translateY(1px)` |
| Toggle | Mudança | A bolinha desliza em `--t-med` e aparece o toast "Salvo" |
| Status "conectando" | — | O ponto pulsa a cada 1,2 s (some com reduced-motion) |
| Toast | Aparece / some | Sobe 8 px e faz fade em `--t-med`, some após 2,5 s |
| Diálogo | Abre | Fundo escuro; `Esc` fecha; o foco vai no primeiro campo |

## Conteúdo e casos extremos

- **Nome da conta:** máximo de 30 caracteres. Truncado com reticências na barra lateral e no cabeçalho de célula, com `title` mostrando o nome completo.
- **Números:** formato pt-BR curto (`1,6 mi`, `482 mil`), sempre tabulares.
- **Sem dados ainda:** os tiles mostram "—" e não "0".
- **Conta parada:** o ponto fica vazado `--bad` e aparece um banner `bad` com a mensagem e o botão "Reconectar".
- **Janela mínima (900×560):** a grade fica no mínimo 1 coluna; as colunas de três viram uma só abaixo de 900 px de conteúdo.

## Acessibilidade

- Ordem de foco: navegação → contas → rodapé → barra de topo → conteúdo.
- Botões só com ícone levam `aria-label` e `title`. Grupos segmentados levam `role="group"` e `aria-pressed`.
- O ponto de status leva `role="img"` e `aria-label` com o nome do estado.
- `prefers-reduced-motion` desliga pulso, fade e deslize.

## Linux

### O que já funciona sem mudar nada

O Electron é multiplataforma, e estas peças funcionam igual:

- janelas, abas do jogo e partições;
- notificações (libnotify);
- `powerSaveBlocker`, que usa o D-Bus de inibição do logind;
- o cliente leve (`ws`);
- dados em `~/.config/IdleHub`.

### O que muda

| Item | Windows | Linux | Onde |
|---|---|---|---|
| Iniciar com o sistema | `app.setLoginItemSettings` | Não existe no Linux: grava ou apaga `~/.config/autostart/idlehub.desktop` | `main.js` → `src/platform.js` |
| Bandeja | Clique abre a janela | AppIndicator: o clique pode não disparar, então o menu precisa ter "Abrir" (já tem). Sem tooltip; o status vai para a 1ª linha do menu. GNOME precisa da extensão "AppIndicator". | `tray.js` |
| Fonte | Segoe UI | Cantarell, Noto Sans ou Ubuntu (pela pilha do token) | `tokens.css` |
| Ícones | Emojis | SVG (igual nos dois) | `index.html` |
| Iniciador | `IdleHub.cmd` | `idlehub.sh` + atalho `.desktop` no menu de apps | raiz |
| Instalação | Electron baixado à mão | `npm install` normal, que baixa o binário Linux | `scripts/install-linux.sh` |
| Sandbox do Chromium | — | Ubuntu 23.10+ bloqueia user namespaces (AppArmor). O script avisa e mostra o comando para dar SUID ao `chrome-sandbox`, **sem** usar `--no-sandbox` | `install-linux.sh` |
| Extensões do Brave | `%LOCALAPPDATA%\BraveSoftware\…` | `~/.config/BraveSoftware/Brave-Browser/Default/Extensions/<id>/<versão>` | Configurações |
| Abrir jogo no Brave (login Google) | `shell.openExternal` | O mesmo; abre no navegador padrão | — |
| Wayland | — | Funciona. Se a bandeja não aparecer, rodar com `--ozone-platform=x11` (opção no `idlehub.sh`) | `idlehub.sh` |

### Entregáveis Linux

1. `src/platform.js`: `setOpenAtLogin(on)`, `platformInfo()` (nome do sistema e caminho de extensões do Brave para mostrar na UI).
2. `idlehub.sh`: inicia o Electron do `node_modules` e repassa os argumentos (aceita `IDLEHUB_X11=1`).
3. `scripts/install-linux.sh`:
   - confere o Node 18+;
   - roda `npm install`;
   - checa a sandbox;
   - cria `~/.local/share/applications/idlehub.desktop` e o ícone PNG em `~/.local/share/icons`.
4. Seção "Linux" no `README.md`.
5. Opcional depois: AppImage com electron-builder.
