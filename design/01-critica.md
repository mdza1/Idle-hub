# Crítica de design: IdleHub (v1)

Base: as 10 telas da versão da época (não incluídas) e o código em `src/ui/`. Usuário: um jogador que deixa 4 contas do pokeidle farmando e consulta o app de relance. Fase: refinamento (as funções já existem; falta polimento).

## Impressão geral

O app já faz tudo o que precisa, mas parece um painel técnico, não um app de jogador. O maior ganho está em três frentes:

- deixar o estado de cada conta legível de relance;
- organizar a barra lateral;
- dar uma identidade visual própria em vez do "cinza-azulado genérico".

## Usabilidade

| Problema | Gravidade | Recomendação |
|---|---|---|
| A barra lateral mistura navegação, contas, consumo e ações. Com 4 contas a lista vira uma caixa com rolagem dentro da barra (print 7). | 🔴 Crítico | Contas compactas em uma linha cada (status, nome, nível, ganho/h), sem os botões "Jogo/Painel" (clicar na linha abre). Navegação em ícone + texto curto. Consumo e ações vão para um rodapé fixo. |
| "Jogo" e "Painel" são duas abas por conta repetidas 4 vezes: 8 botões iguais competindo. | 🟡 Moderado | Um clique na conta abre o painel. O jogo abre por um botão "Abrir jogo" no topo do painel e pelo ⤢ na grade. |
| No modo leve o botão "Jogo" aparece desabilitado sem explicação visível. | 🟢 Menor | Some com o botão. O selo 🍃 já diz que não há aba. |
| A seleção de layout (Grade/Colunas/Foco) fica escondida embaixo de "Todas as contas" e só aparece nessa tela. | 🟡 Moderado | Levar para uma barra de topo da própria tela de grade, junto com "Congelar todas" e "Relatório flutuante". |
| Não existe barra de topo: título, ações e contexto de cada página ficam soltos dentro do conteúdo. | 🟡 Moderado | Barra de topo fixa (44 px) com título da página e ações da página à direita. |
| A grade mostra o jogo das contas em navegador e números das contas leves: alturas e densidades diferentes no mesmo quadro. | 🟡 Moderado | Cartão de conta leve com hierarquia própria: grande "gold/h", linha de XP/h, abates e drops raros em chips. |
| Na grade, o cabeçalho de cada célula tem 3 a 4 botões com borda do mesmo peso do nome. | 🟢 Menor | Botões-ícone sem borda (aparecem no hover), nome em destaque. |
| Configurações é uma lista longa de checkboxes nativos azuis do Windows. | 🟡 Moderado | Interruptores (toggles) próprios, seções com ícone e descrição curta. |
| Não há feedback ao salvar uma configuração. | 🟢 Menor | Toast curto "Salvo" no rodapé. |

## Hierarquia visual

- **O que chama atenção primeiro:** na grade, o fundo azul quadriculado do jogo. Isso está certo, porque o jogo é o conteúdo. Fora da grade, o primeiro a chamar atenção são os emojis da navegação, não os números.
- **Fluxo de leitura:** os tiles têm o mesmo peso. "Gold/h" e "Abates" disputam com "Desmaios".
- **Ênfase:** o valor que o jogador mais quer ver (ganho por hora e drops raros) não se destaca dos outros.
- **Correção:** uma "linha de destaque" por conta com 3 KPIs grandes (gold/h, XP/h, raros). Os outros números ficam em tiles menores e mais apagados.

## Consistência

| Elemento | Problema | Correção |
|---|---|---|
| Cores | `#3a4355` e `#0b0e13` aparecem fixos no CSS. O branco dos botões ativos é `white` puro. | Tudo vira token. |
| Raio | 6, 8, 10, 12 e 14 px misturados sem regra. | 3 raios: 6 (controle), 10 (cartão), 999 (chip/pílula). |
| Espaçamento | Valores soltos (6, 8, 10, 12, 14, 18, 22 px). | Escala de 4 px: 4, 8, 12, 16, 24, 32. |
| Tipografia | 5 tamanhos sem nome, "Segoe UI" fixo (não existe no Linux). | Escala nomeada (12/13/14/16/20/28) e pilha de fontes multiplataforma. |
| Botões | `.btn`, `.tabs button`, `.mini-seg button`, `.chips button`, `.cell-head button`, `.seg button`: 6 estilos para a mesma coisa. | 1 componente de botão com variantes (primary, ghost, danger, icon) e 1 de grupo segmentado. |
| Ícones | Emojis coloridos que mudam de aparência entre Windows e Linux. | Ícones SVG monocromáticos (traço de 1,75 px) num único sprite local. |

## Acessibilidade

- **Contraste:**
  - `--muted #8b93a3` sobre `--panel #181d26` dá ≈ 5,6:1. Passa em AA.
  - O `.dim` com 45% de opacidade dá ≈ 2,3:1. **Falha.**
  - O texto branco sobre `--accent #5b8cff` dá ≈ 3,3:1. **Falha** para texto normal.
- **Alvos de clique:** os botões da grade e os mini-seg têm 20 a 22 px de altura, abaixo do mínimo recomendado de 24 px (o ideal é 32).
- **Foco do teclado:** não existe estilo `:focus-visible`, então não dá para ver onde está o foco.
- **Estado só por cor:** o ponto de status depende só da cor (verde, amarelo, vermelho). Falta texto ou forma.
- **Leitura:** os textos de 11 px (badges, mini-seg, caminhos de extensão) ficam pequenos demais em monitores 1080p com zoom de 100%.

## O que funciona bem

- Os números tabulares (`tabular-nums`) mantêm as colunas alinhadas.
- O destaque dourado dos drops raros se entende na hora.
- O tema escuro combina com longas sessões de farm.
- O texto da interface é direto e em português simples, com dicas embaixo de cada opção.

## Prioridades

1. **Reorganizar a barra lateral.** As contas compactas e o rodapé fixo resolvem o problema mais visível e liberam espaço.
2. **Criar os tokens e os componentes únicos.** Botão, grupo segmentado, toggle, tile, cartão de conta e ícones SVG resolvem a consistência e já preparam o Linux (sem Segoe UI e sem emojis).
3. **Barra de topo por página e KPIs de destaque.** Isso deixa claro o que importa: ganho por hora e drops raros.
