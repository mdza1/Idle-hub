# IdleHub

**Várias contas de jogos idle de navegador numa janela só.** Cada conta tem o seu próprio perfil de navegador (login e cookies separados), e o IdleHub mostra numa tela só quanto cada uma está ganhando, os avisos importantes e a tela de cada jogo.

Funciona no **Windows** e no **Linux**. Vem pronto para o **pokeidle.io** e o **ultimatepokeidle.com**; qualquer outro site https também abre, só que sem o painel de farm.

![Todas as contas lado a lado (skin Arcade Neon)](design/skins/neon/1-grade.png)

> **Aviso:** projeto feito por fãs, sem ligação com os criadores desses jogos nem com Nintendo, Game Freak ou The Pokémon Company. Automatizar ações num jogo pode ir contra as regras dele. Confira as regras de cada jogo antes de ligar qualquer automação. O uso é por sua conta e risco.

## Sumário

- [Imagens](#imagens)
- [O que ele faz](#o-que-ele-faz)
- [Como usar](#como-usar)
- [Skins](#skins)
- [Pausa](#pausa)
- [Tecnologias](#tecnologias)
- [Imagens dos Pokémon](#imagens-dos-pokémon)
- [Privacidade e segurança](#privacidade-e-segurança)
- [Créditos](#créditos)
- [Linux](#linux)
- [Para desenvolvedores](#para-desenvolvedores)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Planos](#planos)
- [Licença](#licença)

## Imagens

| | |
| --- | --- |
| ![Painel da conta](design/skins/neon/12-painel-conta.png) | ![Visão geral](design/skins/neon/11-visao-geral.png) |
| **Painel da conta:** gold/h, XP/h, drops raros, mochila e ajustes de cada conta. | **Visão geral:** os totais de todas as contas e um cartão por conta. |
| ![Modo foco](design/skins/neon/2-foco.png) | ![Colunas](design/skins/neon/3-colunas.png) |
| **Foco:** uma conta grande e as outras pequenas. | **Colunas:** as contas lado a lado. |
| ![Histórico](design/skins/neon/5-historico.png) | ![Objetivos](design/skins/neon/6-objetivos.png) |
| **Histórico:** o que cada conta fez por dia (120 dias). | **Objetivos:** diárias e semanais por conta. |
| ![Atividade](design/skins/neon/7-atividade.png) | ![Ajustes](design/skins/neon/8-configuracoes.png) |
| **Atividade:** todos os avisos, com filtros. | **Ajustes:** aparência, avisos, aplicativo e contas. |
| ![Tema escuro](design/skins/neon/14-grade-escuro.png) | ![Relatório flutuante](design/skins/neon/10-relatorio-flutuante.png) |
| **Tema escuro.** | **Relatório flutuante:** sempre por cima das outras janelas. |
| ![Vigia das contas](design/skins/neon/21-vigia-e-hunt.png) | ![Melhores hunts](design/skins/neon/22-melhores-hunts.png) |
| **Vigia:** conta aberta em outro lugar, evento de XP, voto liberado e tempo até o próximo nível. | **Melhores hunts:** o ranking da extensão /hunt para o Pokémon em campo. |
| ![Barra recolhida](design/skins/neon/16-barra-recolhida.png) | ![Ajustes do vigia](design/skins/neon/23-configuracoes-vigia.png) |
| **Barra lateral recolhida (Ctrl+B):** só o anel de cada conta, e as telas dos jogos ganham o espaço. | **Ajustes novos:** memória, rastreadores, caça parada, voltar sozinho e /hunt. |

As contas e os números das imagens são de exemplo (modo `--demo`).

## O que ele faz

- **Várias contas ao mesmo tempo** (até 8), cada uma com login e cookies separados.
- **Telas:** grade, colunas ou foco. Dá para **congelar** a tela de uma conta para economizar placa de vídeo; o jogo continua rodando.
- **Painel de farm:** gold/h, XP/h, capturas, shinies e drops. Lê só as respostas que o jogo já recebe na própria aba, sem mandar nada extra.
- **Avisos no sistema:** shiny, drop raro, mensagem privada, conta desconectada. Quedas rápidas que voltam sozinhas não geram aviso: só avisa se a conexão não voltar em 1 min e meio, ou se cair muitas vezes seguidas.
- **Histórico** por dia, **objetivos** diários e semanais, e um **relatório flutuante** sempre por cima.
- **Modo leve (pokeidle.io):** mantém a conta online pela conexão do jogo, sem navegador, usando bem menos memória.
- **Pausa:** o botão ⏸ de cada conta desconecta só aquela conta, até você clicar em **Conectar**. Veja [Pausa](#pausa).
- **Automação do pokeidle.io (opcional):** resgata o passe de batalha quando há prêmio e repõe estoque sozinho (Ultra Ball abaixo de 10 mil → compra 300 mil; Poção abaixo de 10 mil → compra 100 mil), conferindo o gold antes de cada compra. Cada uma tem um interruptor no painel da conta.
- **Automação do Ultimate PokeIdle (opcional):** só dois cliques: **JOGAR AGORA** quando a página recarrega **ligar o Auto Hunt** e abrir o **Navegador de caça** na aba REGISTRO (uma vez por entrada no jogo). Se a caça parar de verdade (15 minutos sem nenhum resultado), recarrega o jogo. Cada um tem um interruptor no painel da conta.
- **Gravador de ações (pokeidle.io e Ultimate):** grava os cliques que você dá no jogo, para criar rotinas novas. Não grava senhas nem o que você digita.
- **Bandeja:** fechar no X não desliga as contas. Para sair de vez: ícone da bandeja → **Sair**.
- **Levar as contas para outro computador:** em Ajustes, **Levar contas** salva um arquivo com as contas, os ajustes e o login delas; no outro PC, **Trazer contas** abre esse arquivo e tudo entra sem fazer login de novo (funciona entre Windows e Linux). O arquivo vale como a senha das contas: leve por pendrive e apague depois.
- **Skins:** 7 visuais com textos e ícones próprios, tema claro e escuro, e iniciar junto com o sistema.
- **Imagens dos Pokémon:** em cada conta, um anel com o progresso do nível, o Pokémon ativo no meio e o que está caçando num selo (rosa se for shiny). No painel, o ativo e o selvagem em tamanho grande, a equipe e as capturas da sessão; ícones nos drops, na mochila e nos avisos. Veja [Imagens dos Pokémon](#imagens-dos-pokémon).
- **Barra lateral recolhível:** a setinha no topo da barra (ou **Ctrl+B**) deixa só os anéis das contas, e as telas dos jogos se ajustam na hora.
- **Capturas na Atividade:** shiny nos dois jogos, IV de 75% ou mais no Ultimate e nota 3,5 ou mais no pokeidle.io, com a imagem do Pokémon. Clique na linha para ver os 6 IVs e o resto dos stats. As últimas 100 de cada conta ficam guardadas. Para calcular a nota, o IdleHub baixa uma vez por dia a lista pública de espécies do pokeidle.io.
- **Shiny na bandeja:** quando aparece um shiny, o aviso do sistema vem com a foto do Pokémon e o ícone da bandeja ganha uma estrelinha que pisca até você abrir o IdleHub.
- **Vigia das contas do pokeidle.io (modo Navegador):** a cada 30 segundos olha a tela do jogo e avisa quando a conta foi aberta em outro lugar, quando o jogo pede para aceitar Termos novos ou quando a conta saiu do login. Mostra no painel o **evento de XP** ("+500% XP, termina em 3 h") e o **voto liberado**. Se o jogo pedir para recarregar, recarrega sozinho.
- **Caça parada no pokeidle.io:** se o gold não sobe por 10 minutos (fora do Centro Pokémon), recarrega a conta. Depois de 2 tentativas sem resolver, só avisa.
- **Voltar sozinho (opcional, desligado por padrão):** quando abrem a conta em outro lugar, clica em **Jogar aqui** depois do tempo que você escolher. Se tomarem a conta 3 vezes em 1 hora, para e avisa.
- **Ranking da extensão /hunt (opcional):** com a [/hunt](https://chromewebstore.google.com/detail/mhnplloljgchpfpcpbhmcokmnefodjnh) instalada (Ajustes → Extensões do Chrome), mostra no painel as melhores hunts por XP, gold e shiny para o Pokémon em campo e os bônus ativos. Só lê o que a /hunt já calculou, a cada 10 minutos.
- **Próximo nível:** quanto tempo falta, no ritmo da sessão.
- **Memória:** recarrega sozinha a conta que passar do limite (1,2 GB por padrão; uma por vez, nunca a que você está mexendo), mostra a memória do computador no topo e avisa quando ela passa de 90%.
- **Bloqueio de rastreadores:** barra Google Analytics, Hotjar, pixel do Facebook e afins nas páginas dos jogos. O login e o captcha continuam funcionando.
- **Aviso de versão nova:** a cada 6 horas confere se há versão nova aqui no GitHub e mostra um aviso no topo. Não baixa nem instala nada sozinho.
- **Passo a passo na primeira abertura**, que dá para pular.

## Como usar

### 1. Baixar e abrir

Não tem instalador: o IdleHub roda direto da pasta do projeto.

1. Baixe o projeto: botão verde **Code → Download ZIP** (e extraia a pasta), ou `git clone`.
2. Instale o [Node.js](https://nodejs.org) **22 ou mais novo** (a versão "LTS"). Só precisa fazer isso uma vez no computador.
3. Abra:
   - **Windows:** dois cliques em `IdleHub.cmd`. Na primeira vez ele baixa o que falta (uns 100 MB, alguns minutos) e depois abre. Se o Node.js não estiver instalado, ele avisa e abre o site.
   - **Linux:** `./idlehub.sh`. Na primeira vez ele confere o Node, baixa o que falta e cria o atalho **IdleHub** no menu. Detalhes na seção [Linux](#linux).

Quem já usa Node pode rodar `npm install` e `npm start` direto.

### 2. Adicionar as contas

1. Na barra lateral, clique em **+ Adicionar conta** e escolha o jogo: **PokeIdle**, **Ultimate PokeIdle** ou **Outro site** (cole o endereço).
2. Clique na conta e depois em **Abrir jogo**. Faça login uma vez; o login fica salvo no perfil daquela conta.
3. **Login com Google:** o Google não deixa entrar por navegadores embutidos. (O login com e-mail e senha e a verificação "sou humano" da Cloudflare funcionam dentro do IdleHub; se a verificação falhar mesmo assim, o caminho abaixo também serve.) No painel da conta, use **Entrar pelo navegador**: você faz login no seu navegador normal, clica no favorito **Copiar sessão** e cola no IdleHub. O favorito copia só a chave de login daquele jogo.
4. Ligue a automação do próprio jogo (bolas, poções, hunt) como sempre.

### 3. No dia a dia

- **Navegador ou Leve:** no topo do painel da conta. *Navegador* roda o jogo numa aba escondida (continua rodando com a janela minimizada); *Leve* fecha a aba e mantém a conta online só pela conexão do jogo.
- **Esconder (botão `_` no cartão da conta):** tira a conta da grade e dá o espaço para as outras; ela continua rodando e quase não gasta placa de vídeo. Para voltar, clique no nome dela no topo da grade.
- **Na bandeja ou minimizado:** os jogos continuam rodando, mas param de desenhar, porque ninguém está vendo.
- **Congelar:** a conta continua farmando, mas não desenha a tela. O botão **Congelar** embaixo da barra lateral congela todas.
- **Tema:** o botão redondo no canto de cima troca entre claro e escuro.
- **Sair de vez:** ícone da bandeja → **Sair**. O X só esconde a janela.

## Skins

Em **Ajustes → Aparência → Skin** você escolhe o visual. A troca é na hora, sem reiniciar: muda as cores, os textos do tema ("Seus heróis", "Sua fazenda"…) e o emblema, inclusive o ícone da bandeja e da janela.

| Arcade Neon (padrão) | Pokédex | Taverna |
| --- | --- | --- |
| ![Arcade Neon](design/skins/neon/12-painel-conta.png) | ![Pokédex](design/skins/pokedex/12-painel-conta.png) | ![Taverna](design/skins/taverna/12-painel-conta.png) |
| **Pomar** | **Abismo** | **Fábrica** |
| ![Pomar](design/skins/pomar/12-painel-conta.png) | ![Abismo](design/skins/abismo/12-painel-conta.png) | ![Fábrica](design/skins/fabrica/12-painel-conta.png) |
| **Sakura** | | |
| ![Sakura](design/skins/sakura/12-painel-conta.png) | | |

Ícones da bandeja de cada skin. Embaixo de cada um: normal, com a estrelinha de shiny (pisca até você abrir o IdleHub), conta caída (vermelho) e conta com aviso (laranja).

![Ícones da bandeja](design/skins/icones-bandeja.png)

Cada pasta em [`design/skins/`](design/skins) tem as telas daquela skin. Para criar uma skin nova, veja [`design/04-skins.md`](design/04-skins.md).

## Imagens dos Pokémon

As imagens são os ícones do projeto [PokéSprite](https://github.com/msikma/pokesprite). **Elas não vêm no IdleHub:** os Pokémon e os itens são © Nintendo, Creatures e GAME FREAK, e só o código deste projeto é AGPL-3.0.

- O IdleHub baixa cada imagem na primeira vez que ela aparece (do jsDelivr, a CDN que serve o GitHub do PokéSprite) e guarda na pasta de dados (`sprites/`). Depois disso, funciona sem internet.
- O único dado enviado é o nome do arquivo da imagem (por exemplo `pokemon-gen8/shiny/gengar.png`). Nada da sua conta.
- Não quer baixar nada? Desligue em **Ajustes → Aplicativo → Mostrar as imagens dos Pokémon**.
- Quer tudo local desde o começo? Clone o PokéSprite e rode `node scripts/get-sprites.js <pasta do pokesprite>`: as imagens vão para `sprites/` no projeto (essa pasta não vai para o GitHub).
- A lista nome → imagem (`src/sprite-names.json`, com os nomes em inglês, japonês e chinês) é gerada por `node scripts/make-sprite-names.js <pasta do pokesprite>`.

## Pausa

- O botão **⏸** em cada conta (na grade e no topo do painel da conta) desconecta aquela conta. Ela fica **Em pausa** e não reconecta sozinha; para ligar de novo, clique em **Conectar**.
- Com a conta pausada, trocar entre **Navegador** e **Leve** só guarda a escolha. Ela conecta quando você clicar em Conectar.
- **Ajustes → Aplicativo → Abrir com as contas em pausa** (desligado por padrão): ao abrir, nenhuma conta conecta sozinha. Use quando as mesmas contas também rodam em outro computador, porque o jogo derruba uma das duas sessões.
- A pausa de cada conta não é salva: ao abrir o IdleHub de novo, vale esse ajuste.

## Tecnologias

| Peça | Para quê |
| --- | --- |
| [Electron](https://www.electronjs.org) 45 | O aplicativo: janela, abas escondidas dos jogos (uma por conta, cada uma com o seu perfil), bandeja e avisos do sistema |
| [Node.js](https://nodejs.org) 22+ | Roda o Electron e os scripts de instalação |
| JavaScript, HTML e CSS puros | A interface, sem framework e sem etapa de build: o que está em `src/` é o que roda |
| Variáveis CSS (`tokens.css`, `skins.css`) | Design system e skins: cada skin troca só os valores |
| SVG | Ícones da interface (um sprite em `index.html`) |
| Protocolo de depuração do Chromium | Ler as mensagens que o jogo já recebe na aba, para o painel de farm |
| [ws](https://github.com/websockets/ws) | WebSocket do modo leve (a única dependência de produção) |
| Bitmaps desenhados no código (`tray.js`) | Ícones da bandeja e do app de cada skin, sem arquivos de imagem |
| [PokéSprite](https://github.com/msikma/pokesprite) pelo [jsDelivr](https://www.jsdelivr.com) | Imagens dos Pokémon e itens, baixadas na hora e guardadas em cache (protocolo `sprite://`) |
| [electron-builder](https://www.electron.build) | Opcional: gerar um instalador para Windows |

Sem servidor, sem banco de dados, sem conta para criar: tudo é salvo em arquivos JSON na pasta de dados do usuário.

## Privacidade e segurança

- **Tudo fica no seu computador.** O IdleHub não tem servidor, não manda estatísticas e não fala com nada além dos sites dos jogos que você abrir, do jsDelivr para as imagens dos Pokémon (dá para desligar; veja [Imagens dos Pokémon](#imagens-dos-pokémon)) e do GitHub, a cada 6 horas, só para ler o número da versão mais nova.
- **Onde ficam os dados:** `%APPDATA%\IdleHub` (Windows) ou `~/.config/IdleHub` (Linux). Ali estão as contas, os ajustes, o histórico e o **login de cada conta** (no perfil de navegador dela). **Nunca compartilhe essa pasta**: com ela, outra pessoa entra nas suas contas.
- **Leitura do jogo:** o painel lê as mensagens que o jogo já recebe na aba (pelo protocolo de depuração do Chromium). As rotas de login (`/api/auth/`) nunca são lidas.
- **Vigia e /hunt:** o vigia lê a tela num "mundo isolado", que o jogo não enxerga; o chat nunca é lido. Para o ranking, o IdleHub lê o estado que a extensão /hunt guarda na página (`window.__pokeidleHunt`): só leitura, sem trocar nenhuma função da página e sem falar com o servidor do jogo. Dá para desligar em Ajustes.
- **Gravador:** não grava senhas, texto digitado, cabeçalhos nem tokens. Nas respostas do servidor, campos como token, sessão, e-mail e telefone viram `[oculto]`. Mesmo assim, as gravações (`gravacoes/`) têm fotos da tela do jogo: revise antes de mandar para alguém.
- **Proteções:** as janelas do IdleHub não navegam para fora do app. Links de sites só abrem no navegador se forem http/https. Os sites dos jogos não recebem câmera, microfone nem localização. Cada conta roda isolada, em sandbox.
- **Diagnóstico:** o IdleHub mantém um `diagnostico.log` pequeno (quedas de conexão, resultados de caça, recarregamentos e avisos; no máximo 1 MB) e, quando a caça do Ultimate trava, guarda foto e texto da tela em `diagnostico-fotos/` (só as 30 últimas). Com `IDLEHUB_DEBUG=1`, também grava `ultimate-auto.log` e `estudo-ultimate.jsonl`. Tudo fica só na pasta de dados: revise antes de mandar para alguém.

Achou uma falha de segurança? Abra uma issue sem incluir tokens, logins ou arquivos da pasta de dados.

## Linux

Testado no Ubuntu. Outras distribuições (Mint, Fedora, Arch…) devem funcionar, mas ainda não foram testadas.

1. Instale o Node.js 22 ou mais novo. No Ubuntu 24.04 e mais antigos o `apt` traz uma versão velha: use o instalador de [nodejs.org](https://nodejs.org/pt/download).
2. Na pasta do projeto, rode `./idlehub.sh` (ou `bash scripts/install-linux.sh`). Na primeira vez ele baixa o Electron para Linux e cria o atalho **IdleHub** no menu.
3. Se ele avisar sobre a **sandbox** (Ubuntu 23.10 e mais novos), rode os dois comandos `sudo` que ele mostrar. Só precisa fazer uma vez.

Diferenças no Linux:

- **Ícone na bandeja:** no GNOME, instale a extensão *AppIndicator and KStatusNotifierItem Support*. No Wayland, se o ícone não aparecer, abra com `IDLEHUB_X11=1 ./idlehub.sh`.
- **Iniciar com o computador:** cria `~/.config/autostart/idlehub.desktop`.

## Para desenvolvedores

```bash
npm install          # baixa o Electron (se falhar: node scripts/get-electron.js)
npm start            # abre o IdleHub
npm test             # testes das regras (vigia, memória, rastreadores, ranking da /hunt)
npm run smoke        # teste rápido: abre com dados de teste numa pasta temporária, confere as telas e fecha
npx electron . --demo fotos                # tira as fotos da interface com contas de exemplo
npx electron . --demo fotos --skin taverna # o mesmo, com outra skin
npm run dist         # opcional: instalador para Windows em dist/
```

O instalador não é assinado: o Windows pode mostrar "O Windows protegeu o computador". Clique em **Mais informações → Executar assim mesmo**.

`scripts/get-electron.js` é o plano B quando o `npm install` não consegue baixar o Electron (acontece em Windows sem o Visual C++ Redistributable): ele baixa o zip oficial do GitHub, confere o SHA-256 e extrai.

## Estrutura do projeto

| Pasta/arquivo | O que tem |
| --- | --- |
| `IdleHub.cmd`, `idlehub.sh` | Abrem o app (e preparam tudo na primeira vez) |
| `src/main.js` | Processo principal: janelas, contas, abas dos jogos, pausa, skins, leitura do jogo e comandos da interface |
| `src/ui/` | Interface: `index.html`, `app.js`, `style.css`, `tokens.css`, `skins.css` e o relatório flutuante |
| `src/stats.js`, `src/stats-ultimate.js` | Leitores do farm de cada jogo |
| `src/light.js` | Modo leve (conexão direta do pokeidle.io) |
| `src/ultimate-auto.js`, `src/recorder.js` | Automação do Ultimate PokeIdle e gravador de ações |
| `src/restock.js` | Reposição automática de Ultra Ball e Poção no pokeidle.io |
| `src/perf.js`, `src/history.js`, `src/objectives.js` | Desempenho (recargas, memória das contas e do PC), histórico e objetivos |
| `src/watch.js` | Vigia das contas do pokeidle.io, ranking da /hunt e lista de rastreadores |
| `test/` | Testes das regras puras (`npm test`) |
| `src/tray.js`, `src/platform.js`, `src/store.js` | Ícone da bandeja (emblema de cada skin e estrela de shiny), diferenças Windows/Linux e gravação dos arquivos |
| `src/sprites.js`, `src/sprite-names.json` | Imagens dos Pokémon: nome → arquivo, download com cache e o protocolo `sprite://` |
| `src/devtools.js` | Modos de teste `--smoke` e `--demo` |
| `design/` | Crítica, design system, especificação da interface e skins (`design/skins/` tem fotos de cada uma) |
| `scripts/` | Ícone, exe com a marca do IdleHub, download do Electron, instalação no Linux e as imagens dos Pokémon (opcional) |
| `build/` | Ícone do app e do instalador |

## Planos

- **Jogo base por skin:** hoje as skins trocam o visual e as palavras, mas o painel de farm só lê pokeidle.io e Ultimate PokeIdle. O próximo passo é ler outros jogos idle.

## Créditos

- **Ícones dos Pokémon e dos itens:** [PokéSprite](https://github.com/msikma/pokesprite), de [Michiel Sikma (msikma)](https://github.com/msikma) e colaboradores. O código e os dados do PokéSprite são MIT.
- **Os Pokémon, seus nomes e as imagens** são © Nintendo, Creatures Inc. e GAME FREAK inc. Pokémon é marca registrada da Nintendo. O IdleHub não é ligado nem aprovado por elas, e não distribui as imagens: só as baixa para quem usa.
- **Entrega das imagens:** [jsDelivr](https://www.jsdelivr.com).
- **Stonkshub:** a leitura da tela do pokeidle.io, o ranking e os bônus da /hunt, a lista de rastreadores, a recarga por memória e o passo a passo foram adaptados do [Stonkshub](https://github.com/itsSupervisor/Stonkshub) (© StonksHUB, GNU AGPL-3.0). Os trechos estão marcados nos arquivos (`src/watch.js`, `src/perf.js`, `src/ui/app.js`).

## Licença

[GNU AGPL-3.0](LICENSE). Pode usar, estudar, alterar e distribuir. Se você distribuir uma versão modificada, ou rodar uma versão modificada como serviço para outras pessoas, tem que publicar o código dela também, sob a mesma licença. A licença vale para o código do IdleHub, não para as imagens dos Pokémon (veja [Créditos](#créditos)).

Até a versão 0.2.0 o IdleHub era MIT. A partir da 0.3.0 é AGPL-3.0, porque passou a usar código do Stonkshub, que é AGPL-3.0.
