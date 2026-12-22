# Changelog

As versões 0.0.x permanecem pré-validação de runtime em Foundry real. Semver: 0.0.x até a primeira validação; então 0.1.0.

## [Unreleased]

## [0.4.0] - 2026-12-22

> HUD do storyboard: cor por ligação, roteamento das ligações, Nota em janela, duração personalizada e correção de perda de texto nas Notas GM. **371 testes Node verdes.** Verificado no Foundry 14.371 isolado (:30001) só com o mestre: roteamento das ligações, cor por ligação (Inspector e janela "Cores"), janela da nota, edição de nota sem perder título nem corpo, rolagem do Inspector e duração de 12 s. Não testados em runtime: enviar um jogador específico, Transition Studio, lista de fontes e qualquer cliente de jogador. O `detect_changes` do GitNexus classificou o diff como crítico pela largura (`LumennGraphApp`, visitas, `runSceneTransition`).

### Fixed

- **Notas GM perdiam o texto**: mudar tamanho, âncora ou só o título/corpo de uma nota privada montava o patch sobre o nó redigido ("Nota GM", corpo vazio) e gravava esse vazio por cima do texto real em `gmNotes`. `#inspectorChange` e `#writeDraft` agora partem do nó com o texto hidratado (`#nodeForWrite`). Existia desde o 0.3.1.

### Added

- **Cor por ligação**: seletor no Inspector da ligação e janela **Cores** na barra do topo (uma linha por ligação, "usar cor" + seletor). Fica em `edge.color`, opcional, sem mudar `SCHEMA_VERSION`; sobrevive a fechar e reabrir.
- **Roteamento das ligações** (`scripts/edge-routing.mjs`): lado do nó escolhido pela posição relativa, curva perpendicular à borda e faixas paralelas para ligações entre o mesmo par de nós. O gradiente passou a `userSpaceOnUse`, então ligação horizontal não some mais.
- **Nota em janela**: o ícone de expandir abre título e texto inteiros num pop-up (`DialogV2`), editável pelo GM, só leitura nos demais.
- **Duração da transição personalizada**: até 30 s no número do Estúdio e do Inspector (`MAX_TRANSITION_MS`); o controle deslizante segue em 10 s.
- **Fontes dos títulos**: a lista soma as fontes registradas em `CONFIG.fontDefinitions` à lista fixa, sem duplicar e mantendo a fonte já salva.
- Enviar jogador específico (somente GM, canal `visit:send`), com o remetente validado pelo id de socket do Foundry.

### Changed

- A rolagem do Inspector, do painel de Notas e da biblioteca é preservada ao editar uma ligação, sem redesenhar o painel inteiro nem perder foco e cursor (`scroll-keeper.mjs`, `field-drafts.mjs`).

### Removed

- A barra flutuante "Biblioteca de Hives" sobre o grafo. A mesma lista (arrastar, Inserir, Abrir, Exportar) continua no Inspector da Hive, e "Ver Hive" mostra o mapa.

## [0.3.1] - 2026-12-04

> Correções de persistência na inicialização/importação (`LF-QA-01`) e confidencialidade do relatório e Notas GM (`LF-QA-02`), além da página de ajuda em `docs/index.html`. **338 testes Node verdes.** Verificado em Node (suíte completa + regressão `LF-QA-01/02`); runtime Foundry 14.367 GM + Player pendente de reteste pós-correção.

### Added

- **Site de ajuda** em `docs/index.html` para o GitHub Pages (pasta `/docs`): uma página em português, HTML e CSS sem build, no visual do guia de Hives. Começa pela tela (analogia de mapa de metrô com a campanha de exemplo "Cidade Velha" e o print legendado), depois ligações, Hives, Ao Vivo, primeiro storyboard e, por último, o pacote JSON como avançado, com link para `docs/guia/guia.html`. Usa um só termo, "ligação", e mapeia os nomes da interface (sinapses, Rota, FLOW, aresta). Prints copiados para `docs/img/` e `docs/.nojekyll` vazio. O GitHub Pages ainda não foi ligado.

### Fixed

- **Duplicidade em `lumenn-frame.graphs` (`LF-QA-01`)**: `openStoryboard()` reutiliza a instância aberta de `LumennGraphApp`, `LumennGraphStore` serializa escritas via `#enqueueWrite` com `ensureInitialGraph()` idempotente, e `runPackImport()` verifica após `importGraphs` se as Hives gravadas existem na configuração canônica (`verifyGraphs`).
- **Confidencialidade do relatório e Notas GM (`LF-QA-02`)**: `foundryPackDeps()` exibe o relatório em `DialogV2` exclusivo da sessão do GM com download local `.html` (sem gravar `JournalEntry` detalhado no mundo), e `splitPrivateNotes()` isola `title`/`body` de nós `note` em `lumenn-frame.gmNotes` (`scope: 'user'`), removendo texto privado do grafo compartilhado (`scope: 'world'`).

## [0.3.0] - 2026-12-01

> Ligação automática e nó portal: saltar para uma sala sem ligação cria a ligação sozinho, inclusive entre Hives raiz sem parentesco. **338 testes Node verdes.** Verificado no Foundry 14.367 isolado (:30001) só com o mestre: aresta no pai comum, portal criado na raiz de origem, volta sem duplicata, portal reaproveitado, clique no portal em Ao Vivo troca a cena, aviso de condição da rota. Cliente do jogador, editar a transição de uma ligação de portal e Foundry 13.350 não testados.

### Added

- **Ligação automática**: saltar (Destinos → Entrar) entre duas salas sem ligação cria a aresta no menor grafo que contém as duas (pai comum), com aviso "Ligação criada em <Hive>…". A volta reaproveita a mesma aresta. Transição: padrão do mundo.
- **Nó portal**: entre Hives raiz sem parentesco nasce um nó `portal` na raiz de origem apontando para a sala de destino, com aviso "Portal criado em <Hive>…". Saltos seguintes reaproveitam o portal; clicar nele em Ao Vivo troca a cena. O portal não aparece em Destinos.
- **Nome da rota e condição**: campo `label` do pacote (padrão = `id`) e campos "Nome da rota" e "Condição (só o GM vê)" no Inspector. Ao saltar por uma rota com condição, o GM recebe o aviso "Rota <nome>: <condição>".
- Aviso quando um nó de cena não tem Scene vinculada (`Warn.NoSceneHere`); não verificado em runtime.
- Módulo puro `scripts/auto-link.mjs` com testes em `tests/auto-link.test.mjs`.

### Fixed

- Rótulo do portal mostrava seta dupla ("→ →").

## [0.2.1] - 2026-11-30

> Correção de navegação: "Entrar" volta a levar à cena. **319 testes Node verdes.** Verificado no Foundry 14.367 isolado (:30001) com o mestre: Edição → "Entrar agora" no Mercado trocou a cena e passou para Ao Vivo; cliques Ao Vivo em Torre do Relógio e Praça Central trocaram a cena; três saltos seguidos sem trava. Cliente do jogador e Foundry 13.350 não testados.

### Fixed

- **"Entrar agora" em Edição não trocava a cena** (menu do nó, HUD de Destinos e âncoras INTRO/OUTPUT): só selecionava o nó, sem aviso. Agora o storyboard passa para Ao Vivo, avisa ("Entrar troca a cena…") e faz o salto real.
- Salto pedido durante uma troca de cena em andamento agora avisa em vez de ser ignorado em silêncio.
- Uma falha ao redesenhar no início da transição não deixa mais a navegação travada; a espera pela transição nativa do Foundry tem teto de tempo.

## [0.2.0] - 2026-11-30

> Importar pacote: um JSON (`lumenn-frame-pack` v1) monta Hive, mini Hives, salas, ligações, áudio e Notas GM, e entrega um Journal de relatório com criados, avisos e falhas. Guia para montar a mesa em `docs/guia-criar-cenarios.md`. **320 testes Node verdes.** Verificado no Foundry 14.367 isolado (:30001) com o mestre: modelo importa sem falhas, imagem faltando e ligação quebrada vão para o relatório, JSON ilegível não trava, console do módulo sem erros. Cliente do jogador e Foundry 13.350 não testados.

### Added

- **Importar pacote** (`lumenn-frame-pack` v1): um JSON monta uma Hive com mini Hives, salas, ligações, música, SFX e Nota GM numa escrita só (`LumennGraphStore.importGraphs`). As Scenes nascem das imagens do pacote (`active: false`, `navigation: false`) ou são reaproveitadas pelo nome. Botões **Importar pacote…** e **Modelo de pacote** no Inspector (modo Edição, só o GM) e `api.importPack(texto, { open, fileName })`.
- **Relatório**: toda importação grava um JournalEntry "Relatório · <pacote> · <data>" só para o GM (`ownership.default = NONE`), com criados, avisos e falhas, cada um com o campo do pacote. JSON ilegível vira `E_JSON_INVALID` e não trava; imagem que falta ou ligação para id inexistente aparecem no relatório e o resto é criado.
- **Ligações fundidas**: ligação repetida, ou duas ligações da mesma origem para salas da mesma mini Hive, viram uma só (`W_LINK_MERGED`); a condição e o motivo da fundida continuam na Nota GM da sala de origem, marcados `[fundida em <id>]`.
- **Modelo comentado** `templates/pack-template.json` (exemplo editorial fictício, com Direção de cena; importa sem falhas em qualquer mundo, com a música da Galeria comentada até existir a playlist) e o formato em `docs/pack-format.md`, que aponta para `docs/guia-criar-cenarios.md`.
- Módulos puros com testes: `pack-schema`, `pack-plan`, `pack-report`, `pack-import` (com stubs do Foundry) e o teste do modelo.

## [0.1.5] - 2026-11-17

> Seleção múltipla, portas automáticas, Hive para Hive, música herdada pela Hive, Notas que funcionam, visita real do jogador e um README com prints para ensinar passo a passo. **236 testes Node verdes.** Verificado no Foundry 14.367 isolado (:30001) com mestre e jogador conectados; console do módulo sem erros. Foundry 13.350 e app desktop com mesa real não testados.

### Added

- **Seleção múltipla** (Edição): retângulo no vazio, `Shift` soma, `Ctrl`/`Cmd` alterna, `Ctrl+A`, `Delete` com uma confirmação e uma escrita, arrasto em lote numa escrita e Inspector "N nós selecionados" (cor, visitável, excluir). As teclas só valem com o foco no editor e não vazam para o canvas.
- **Portas automáticas**: toda Hive com cena tem entrada e saída (`auto: true`), criadas na mesma escrita de `addNode`, `deleteNodes`, `markHive`, `updateHive`, `convertGroupToHive` e `importHive`; mundos antigos migram no `ready` (só pelo GM designado, idempotente). A última porta de cada lado não pode ser apagada.
- **Hive para Hive**: sair por uma porta ligada ao nó de outra Hive aterrissa dentro dela, na porta de entrada ligada, numa transição só. Destino sem cena, inexistente ou sem entrada: aviso e a mesa fica onde está.
- **Música herdada**: a sala sem música própria usa a música ligada ao nó da Hive no pai, subindo os níveis; música própria vence e o SFX é sempre local.
- **Capa da Hive**: primeira cena com imagem (descendo pelas sub-Hives) ou a cena escolhida no Inspector (`hive.cover`, aditivo; não vai para o arquivo exportado). Dentro de uma Hive o menu, o diálogo de excluir e o Inspector dizem "Hive", não "Storyboard".
- **Notas**: ferramenta na barra, `N` e duplo clique no vazio. Painel **Notas** do mestre no Ao Vivo (as do nó ativo primeiro, depois as soltas), com edição ao vivo, e "Anexar a um nó" (`data.anchorNodeId`, aditivo). O jogador não vê Notas nem as arestas delas.
- **Visita real**: o jogador aprovado é levado à cena de verdade, só no cliente dele, com a faixa "Voltar à mesa"; a mesa não mexe e, se o GM ativar outra cena, ele acompanha. Com visão de token ligada a visão é desligada **localmente** (`LumennCompat.visitScene`: `updateSource` + `Scene#view()`), sem escrita no servidor e sem estado a restaurar. Se falhar, abre a janela de imagem de antes. Spike e matriz medida em `docs/spikes/visita-view.md`.
- **README com 9 prints** (`assets/readme/`) em português e inglês: a tela, seleção, estúdio, Hives, Ao Vivo, Destinos e uma seção "Para os jogadores".
- Módulos puros com testes: `selection-model`, `hive-ports`, `hive-landing`, `audio-inherit`, `hive-cover`, `notes`.

### Changed

- `LumennGraphStore.deleteNodes` apaga vários nós com uma única escrita (`deleteNode` passou a usá-lo). `sanitizeHivePorts` preserva o campo opcional `auto`.
- O termo "Beat" saiu da interface ("Cena + áudio", "Nada aqui ainda" etc.) e do README; o texto de excluir storyboard não fala mais em Beats. README: o compêndio tem **19** macros, não 16; comando de teste `node --test tests/*.test.mjs`.

### Fixed

- **Aba Cena em branco**: sem ligação escolhida, as abas Transição e Cena agora abrem já na ligação selecionada, na última usada ou na primeira do storyboard; sem ligações, mostram a dica em vez de uma tela vazia.
- Digitar numa Nota no Inspector redesenhava o editor inteiro e o campo perdia foco e cursor após 300 ms.
- `Esc` com seleção, porta armada ou painel aberto fechava a janela do editor junto (o core); `Delete` sem seleção chegaria aos atalhos do canvas.
- Cada abertura do editor deixava 4 listeners no `document` para sempre, e o Espaço continuava sendo tratado como pan com a janela fechada. Agora entram na primeira renderização e saem no fechamento.
- Visita: `Scene#view()` deixava o canvas preto ("There is no Token in this Scene…") para o jogador sem token com visão ligada.
- Removidas 7 chaves de texto mortas da era dos Beats e um import sem uso.
## [0.1.1] - 2026-11-12

> Estúdio de transição, Hives de verdade no "+ Hive", "Ver Hive", topo enxuto e fim do duplo link. **179 testes Node verdes.** Verificado no Foundry 14.367 isolado (:30001): estúdio (stinger, Swirl arrastado, cutscene com título), pré-load com selo, ligação legada unificada, menu Mais e Ver Hive; console sem erros nem avisos. Foundry 13.350 e app desktop com mesa real não testados.

### Added

- **Workspaces no editor: Grafo · Transição · Cena** (abas no topo, como no Premiere e no DaVinci). O estúdio deixou de ser janela e mora dentro do editor (`LumennStudioPanel`); a coluna da esquerda lista todas as ligações do storyboard para pular entre elas. O painel é criado uma vez e só muda de lugar a cada render, mantendo o monitor e o contexto WebGL.
- **Identidade LUMENN** (fonte: `lumenn-roll-relay/specs/LUMENN-design.md`): canvas azul-negro, painéis de vidro com borda ciano holográfico, ciano em interação/foco/seleção, **crimson #D01452 só em ação** (Tocar, botões principais, progresso), títulos em Bebas Neue branca, marca do diamante com runa no título da janela (`assets/brand/`). Cards de cena em dourado; nós antigos com o âmbar padrão aparecem no dourado sem regravar dado.
- **Dip to Black** e **Dip to White** (a cena some na cor e a nova sai dela) e **Glitch Lumenn** (faixas deslocadas, RGB separado, blocos de ruído, scanline; as faixas trocam de cena aos poucos). Atalhos "Dip to Black" e "Glitch" no Inspector; o Glitch do Foundry segue em "Efeitos do Foundry".
- **Compêndio de transições com 19 macros**: entraram Dip to Black, Dip to White e Glitch Lumenn (`_id` fixos `lfTransition0016`–`0018`; as 16 anteriores mantêm o id).
- **Tempos em segundos** no Inspector, na Hive e no estúdio (o dado continua em milissegundos; helper `lumenn-sec`).
- **Estúdio de transição** (`scripts/transition-studio.mjs`). Abre por **duplo clique na ligação** ou pelo botão **Abrir no estúdio**, no topo do Inspector. Aba **Transição**: monitor que toca a transição de verdade entre a cena A e a B (shaders do Foundry e do Lumenn num PIXI próprio; cinema e stinger no mesmo overlay da mesa, em escala); linha do tempo com início, corte e fim, arrastável nos efeitos contínuos e pelo teclado; Tocar/Repetir; painel com efeito por grupos, duração, cor, título da cutscene, stingers prontos com ponto de corte e modo do áudio, gravando na ligação na hora. Aba **Cena**: as duas cenas com o estado do pré-load e o botão, "Visitável pelos jogadores", trilhas ligadas, Configurar cena e Ver só na minha tela. Modelo puro em `scripts/studio-model.mjs` (4 testes).
- **Selo de pré-load no card da cena**: girando (carregando), verde (pronta), vermelho (falhou), cinza (cancelado). Atualiza sem redesenhar o editor.
- **Ver Hive** (conceito, seção 02): o nível atual como mapa, com uma ficha por Hive (locais, sub-hives, portas) e **Abrir Hive**. Modelo puro em `scripts/hive-map.mjs` (2 testes).
- **Escopo no estúdio** (Beat, só Cena, só Áudio), com aviso no monitor quando a ligação só troca o áudio, mais Fade In, Fade Out e Curva do áudio.
- **Menu "⋮ Mais"** no topo: Enquadrar tudo, Zoom 100%, Expandir, INTRO, OUTPUT, Renomear, Organizar, Excluir e Guia.

### Changed

- **Topo enxuto** como no conceito: Edição/Ao Vivo, + Storyboard, + Hive, Ver Hive, Destinos e zoom. O resto foi para o menu Mais.
- **Inspector sem "Grupo"**: criar ou mover nó para grupo saiu (o "+ Hive" substitui). Nó que já está num grupo antigo continua com "Remover do grupo".
- **README reescrito** para a 0.1.0: estúdio, Hives, transições prontas, pré-load e o estado real de validação, em português e inglês.
- O overlay de cinema passou de `#lumenn-film` para a classe `.lff-root`, para poder morar dentro do monitor do estúdio. A tela cheia continua com o mesmo id.

### Fixed

- **"+ Hive" criava um Grupo.** Agora cria uma Hive de verdade (storyboard marcado, na biblioteca) e insere o nó dela no centro da vista.
- **Duplo link.** Ligar B → A com A → B já gravada criava uma segunda ligação. Agora devolve a existente. Mundos de antes da 0.1.0 com o par gravado mostram uma linha só, e o Inspector oferece **Unificar** (`flowTwins`/`reverseFlow` em `scripts/links.mjs`, 2 testes).
- **Título da cutscene perdia campos.** Mudar só o texto apagava fonte, cor e tamanho, porque o título não era mesclado em profundidade.
- **Rótulo da ligação mostrava o id cru** ("film:video…"); agora usa o nome do efeito.
- **A volta escondida comandava a navegação.** Com A → B e B → A gravadas, ir de B para A usava a transição da ligação escondida, não a que o mestre vê e edita. `linkBetween` agora ignora a gêmea (teste novo; o teste antigo foi atualizado para a regra nova).
- **"Ver Hive → Abrir Hive" no Ao Vivo moveria a mesa.** No Ao Vivo o mapa só mostra; abrir fica para a Edição.

## [0.1.0] - 2026-11-12

> Primeira versão validada em runtime real (Foundry 14.367, GM + jogador). Reúne as entregas de 0.0.34 e 0.0.35, que não chegaram a ser publicadas, mais o que segue.
>
> Neural Hive v3: Fase 1 (pré-load com estados), HUD de Destinos refeito e Fase 4 (pedidos de visita), mais transições novas, título de cutscene, fontes, link nos dois sentidos, barra enxuta, stingers de vídeo e compêndio de transições. **170/170 testes Node verdes. Runtime verificado no Foundry 14.367 isolado (:30001) com 2 clientes, GM + jogador.** Foundry 13.350, Electron e responsivo (375/768) não testados.

### Added

- **Transições novas e escolha rápida.** Shaders `lumenn-bounce-in` (entra quicando), `lumenn-slide` (empurra para o lado) e `lumenn-pixelate` (pixel retrô de RPG), e o efeito de cinema **Batalha RPG** (`film:battle`, espiral e flash). A lista de 26 itens virou grupos (Movimento de câmera, Jogo / RPG, Cinema, Efeitos do Foundry) e o Inspector ganhou 8 atalhos de um clique: Dissolver, Zoom in, Zoom out, Bounce, Cutscene, Batalha, Pixel, Corte. Cross dissolve e zoom in/out já existiam, mas estavam escondidos na lista.
- **Título da cutscene configurável.** Na Cutscene de filme o título aparece no **meio da tela**; o GM escolhe texto, subtítulo, fonte, tamanho (16–200 px) e cor na própria aresta (`transition.scene.title`, aditivo). Sem texto, usa o nome do destino como antes. Fonte, cor e tamanho passam por validação antes de virar CSS (`filmTitle`, 2 testes).
- **Fontes do módulo.** Orbitron (títulos), Rajdhani (texto), Bebas Neue e Noto Serif JP (Bold) embutidas em `assets/fonts/` com as licenças OFL, registradas em `CONFIG.fontDefinitions` (aparecem também no editor de texto do Foundry) e usadas na interface do editor.
- **"+ Hive" no topo.** Cria a Hive no centro da vista.
- **6 stingers de vídeo prontos** em `assets/stingers/` (WebM VP9 com transparência, 1280×720, 57–770 KB): Tinta, Filme queimado, Luz vazada, Corte de espada, Glitch e Hiperespaço. Cobrem a tela 100% exatamente na metade, que é o corte padrão, e a cena troca por baixo. Renderizados quadro a quadro por `tools/stingers/render.mjs` + FFmpeg (reproduzível, sem editor de vídeo). No Inspector, o modo Stinger ganhou atalho próprio e uma fileira de stingers prontos (ligação, entrada e saída da Hive); sem arquivo escolhido, toca a Tinta.
- **Compêndio "Lumenn Frame: Transições"** (`packs/lumenn-transitions`, Macro): 16 transições prontas (6 stingers, Cutscene com título, Batalha, Íris, Cortina, Dissolver cruzado, Zoom in/out, Bounce, Deslizar, Pixel retrô). Selecione uma ligação no editor e rode a macro: a transição é gravada nela. API nova `api.applyTransition(id)`; catálogo puro em `scripts/transition-presets.mjs` (3 testes); `tools/stingers/build-pack.js` reconstrói o pacote.
- **HUD com contexto (Neural Hive v3, Fase 2).** Grupo **Recentes** no topo (últimos 5 saltos pelo HUD, por cliente, setting oculto `recentDestinations`) e selos de parentesco em cada grupo: **Dentro daqui** (Hive filha), **Nível acima** e **Ao lado** (irmã). A ordem dos grupos segue o parentesco: aqui → dentro → acima → ao lado → resto. Modelo puro (`graphRelations`, `pushRecent`) com 6 testes novos. Verificado no Foundry 14.367 isolado.
- **Editor visual da rede (Neural Hive v3, Fase 3).** Responde às três perguntas do blueprint:
  - **Onde estou:** o Inspector do grafo ganhou o painel "Onde estou" (endereço, tipo Storyboard/Hive, contagens de cenas/áudios/Hives, sinapses e portas, INTRO/OUTPUT com "em outro nível", destinos e botão para abrir o HUD). Substitui o texto fixo em inglês "N nodes · N edges · Schema v2 · graph editor". Modelo puro em `scripts/neural-context.mjs`.
  - **Que destinos existem:** a migalha da Edição agora é clicável (ancestrais viram atalho, o nível atual fica como texto); a lista "Saem do nó ativo" mostra as sinapses que partem do nó ativo.
  - **O que o clique faz:** cada nó tem dica (`data-tooltip`) com o que o clique vai fazer, por modo e tipo ("Clique: ir direto a esta cena", "Você está aqui", "Sem ligação a partir daqui"…). **O clique, o escurecimento e a dica leem da mesma função** (`scripts/node-intent.mjs`, ADR-005).
  - **Sinapses:** as que saem do nó ativo (Ao Vivo) ou tocam o nó selecionado ganham um pulso pontilhado (teto de 24, respeita `prefers-reduced-motion`); portas ligadas ganham halo.
  - **Rótulos de aresta:** encurtados ao espaço livre real entre os cards (0 px cobertos no runtime), com o texto completo na dica da aresta (ADR-002 mantida).
- **22 testes novos:** `tests/node-intent.test.mjs` (8), `tests/neural-context.test.mjs` (6), mais 7 em `tests/edge-label.test.mjs`. Total **155/155**.
- **Pedidos de visita com aprovação do GM (Neural Hive v3, Fase 4).** O GM marca uma cena como **Visitável pelos jogadores** no Inspector (`data.visitable`, aditivo, desligado por padrão; `SCHEMA_VERSION` segue 2). O jogador abre "Pedir visita" (ferramenta nova nos controles de cena, só para não-GM), escolhe uma cena liberada e envia o pedido; o GM recebe uma notificação e uma janela de fila que **não rouba o foco**, e aprova ou recusa. Aprovada, a visita abre **só para quem pediu**: uma janela com a imagem da cena e a faixa "visita privada", sem trocar o canvas nem ativar a cena para a mesa. Se o GM ativar outra cena, a visita fecha e o jogador acompanha a mesa. Um pedido pendente por jogador (o novo cancela o anterior); expira em 2 min; o jogador pode cancelar; só o GM ativo responde. Respostas vão só ao jogador (`socket` com `recipients`).
- **Por que não `Scene#view()`:** o spike mostrou canvas preto para jogador sem token com visão ligada ("There is no Token in this Scene…"). O preview é uma janela do módulo.
- **Escopo honesto:** é fluxo de experiência, não controle de acesso; o core já entrega o documento da cena a todo cliente. O remetente é validado pelo `senderUserId` do servidor, e pedido em nome de outro usuário, resultado forjado e cancelamento alheio são descartados.
- **Módulos novos:** `scripts/visit-requests.mjs` (estados, fila, validação; puro) e `scripts/visit-ui.mjs` (janelas e socket); 8 testes em `tests/visit-requests.test.mjs`.
- **Pré-load com estados (`scripts/preload-tracker.mjs`).** `idle/loading/ready/error/cancelled` por cena, deduplicação de cargas simultâneas, cancelamento que descarta o resultado atrasado e nova tentativa depois de erro ou cancelamento. O estado sobrevive ao fechar o HUD.
- **HUD de Destinos refeito (`scripts/neural-hud.mjs` + `scripts/neural-hud-model.mjs`).** Janela `ApplicationV2` própria; destinos agrupados por Hive com o grafo atual primeiro ("Aqui"); filtros Todos/Cenas/Hives/Áudio/Outros com contagem; busca por palavras em qualquer ordem ("hive sala 2"); chip de estado e botão único Pré-carregar/Cancelar/Tentar de novo; foco por linha com ↑/↓, Enter entra, P pré-carrega, Esc fecha e devolve o foco ao canvas; região `aria-live`; `prefers-reduced-motion`; uma janela só.
- **22 testes novos:** 13 em `tests/preload-tracker.test.mjs` e 9 em `tests/neural-hud-model.test.mjs`.

### Changed

- **Link vale nos dois sentidos.** Uma ligação A→B já leva de B para A no Ao Vivo, no salto e na entrada da Hive; o botão "Adicionar retorno" saiu e o Inspector mostra "Vale nos dois sentidos" (`scripts/links.mjs`, 4 testes).
- **Barra lateral enxuta (conceito 07).** Ficam só Selecionar e Enquadrar (mais Encontro dentro da Hive). Saíram Mover (use espaço ou botão do meio), Conectar (o link sai da porta), Adicionar Cena e Áudio (arraste da barra lateral do Foundry), Adicionar Nota (não funcionava) e Adicionar Grupo (virou "+ Hive").

### Fixed

- **Exportação no app desktop.** O download virava um link `blob:` que o Windows não abria ("Obter um aplicativo para abrir este link"). No desktop o arquivo agora vai só pelo upload para `worlds/<mundo>/lumenn-exports/`; no navegador usa o `saveDataToFile` do core. Reexportar a mesma Hive atualiza a entrada do compêndio em vez de duplicar; falha de arquivo ou compêndio aparece como aviso na tela. Compêndio acessado por `foundry.documents.collections.CompendiumCollection` (o global foi depreciado).
- **Editor de transição.** Números cortados ("10(" no lugar de 1000) por um `max-width` geral; agora cada tempo mostra o valor inteiro com a unidade `ms`. Transição de Cena e de Áudio em cartões separados; os tempos de áudio somem quando o modo é Manter ou Corte.
- **Escurecimento mentia para o GM.** No Ao Vivo o GM salta para qualquer nó, mas o editor apagava os que não tinham ligação com o nó ativo (3 de 5 cards na Hive de teste). O GM nunca mais é escurecido; só o jogador, onde o clique é realmente bloqueado.
- **Dica da aresta com "?".** O separador "→" tinha virado "?" no texto da dica da aresta.
- **HUD de Destinos não abria (desde a 0.0.35).** `DialogV2` sem `buttons` lança erro no Foundry 14; o botão Destinos e "Abrir HUD" não faziam nada.
- **Pré-load era no-op.** `LumennCompat.preloadScene` chamava `scene.preload()`, que não existe no documento `Scene`; o HUD anunciava "Cena pronta" sem carregar nada, e a transição também não pré-carregava. Agora usa `game.scenes.preload(id, { broadcast: false })` (v14) ou `push = false` (v13), só no cliente do GM.
- **Fundo 404 aparecia como pronto.** O core engole falha de textura (`allSettled` + `console.warn`); o HUD agora confere o cache do fundo e mostra "Falhou".
- **`Scene#background` depreciado no v14.** Três leituras de capa no editor passam por `LumennCompat.sceneBackgroundSrc`, sem o aviso de compatibilidade.
- **Capa quebrada.** Card cuja imagem não carrega mostra placeholder em vez do ícone quebrado com o texto alternativo por cima.
- **Zoom mostrava "100%" duas vezes.** O botão de reset virou "1:1".
- **Biblioteca de Hives cobria o canvas.** O dock reabria a cada render; agora começa recolhido e lembra o estado.
- **Cabeçalho do editor.** O título ficava vazio (`title` na raiz, formato v1; a `ApplicationV2` lê `window.title`) e virava uma linha vermelha solta; a classe legada `window-app` encolhia o cabeçalho para 25 px e cortava os controles ⋮/✕ (32 px) acima da janela. Agora mostra "Lumenn Frame" com ícone, 36 px, controles inteiros.
- **HUD sobrevivia ao editor.** Fechar o storyboard fecha o HUD junto.

### Security

- **Socket valida o remetente.** O core entrega `(payload, senderUserId)`: `film-ready` só vale quando `payload.userId` é quem enviou, e jogadores só obedecem a cinema/transição vindos de um GM. Verificado no runtime: `film-ready` forjado em nome de outro usuário é descartado.

## [0.0.35] - 2026-11-11

> Navegação neural: endereço global, salto direto de qualquer nó para qualquer nó, INTRO/OUTPUT na raiz, menu de botão direito e HUD de destinos. **104 testes Node verdes (90 anteriores + 14 novos) e `node --check` limpo; QA de runtime no isolado :30001 fica pendente.**

### Added

- **Endereço neural aditivo.** `graph.kind`, `graph.address`, `graph.anchors { intro, output }` e `node.address`; sem bump de schema e sem migração. Grafo antigo abre sem endereço/âncora: o endereço é derivado do nome, e uma Hive herda o caminho do pai via `hive-ref`.
- **Resolver puro (`scripts/neural-address.mjs`).** `buildAddressIndex`, `resolveAddress`, `listDestinations`, `parentGraphId`, `rootGraphId`, `anchorOf` e `planJump`; ID sempre resolve, endereço normaliza caixa/acento/espaço, duplicado não apaga ninguém (primeiro vence, repetido marcado) e nada é avaliado como código.
- **Salto direto `#jumpTo`.** Qualquer nó para qualquer nó, 0 intermediários e 0 links criados. Monta a trilha inteira pela cadeia de `hive-ref`, entra na Hive pela porta de entrada, ativa cena, toca áudio/Encontro ou só seleciona nota/grupo; uma transição só, configurada ou padrão.
- **Mouse.** Clique esquerdo no Ao Vivo salta direto (GM), sem confirmação e sem popup; em Edição seleciona. Clique direito abre menu contextual com Entrar agora, Configurar transição, Definir/Remover INTRO e OUTPUT, Abrir Hive (`hive-ref`), Copiar endereço neural e Abrir HUD; o menu não navega sozinho.
- **INTRO/OUTPUT/Destinos no topo.** Botões do GM saltam para as âncoras da raiz; `Destinos` abre o HUD (DialogV2) com breadcrumb, busca por nome/endereço, lista de grafos e nós, `Entrar` e `Pré-carregar`. `Esc` fecha e o foco volta ao canvas.
- **Badge de âncora no card.** Nós marcados mostram `INTRO`/`OUTPUT`.
- **Export/import preserva** `kind`, `address`, `anchors` e o `address` de cada nó, além do que a 0.0.34 já preservava.

### Removed

- **Confirmação no caminho de navegação.** `#confirmGo` saiu de `#navigateTo` e `#enterHive`; a confirmação fica só para ações destrutivas. O setting `confirmSceneTransition` e as chaves de confirmação foram removidos.

### Security

- Endereço é dado, não instrução: sem `eval`, sem `Function`, sem abrir URL a partir do texto. O resolver só enxerga IDs/endereços do próprio mundo.
- Exportação usa nome de arquivo sanitizado para o download e para `worlds/<world>/lumenn-exports`, sem path traversal.
- Âncoras, salto e HUD são GM-only; jogador não ganha atalho e continua seguindo o GM.

### Not tested

- QA de runtime no Foundry isolado (`D:\FoundryData-Test`, :30001), app desktop Electron, diálogo do HUD com teclado/foco e pré-carregamento de cena. Nenhum gate de runtime foi exercitado nesta entrega.

## [0.0.34] - 2026-11-11

> Quatro correções de uso: portas da Hive no card, ligação em série, exportação que não se perde e música + SFX convivendo. **90 testes Node verdes (79 anteriores + 11 novos) e `node --check` limpo; runtime em Foundry real e no app desktop continua pendente.**

### Added

- **Hub de portas no card da Hive.** Entradas à esquerda, saídas à direita, cada uma com contador de ligações; cinco visíveis e o resto rola. Variante popover (botão Portas) para testar as duas, no setting de cliente `portHubStyle` (`rail` padrão | `popover`).
- **Porta de saída na aresta.** A FLOW que sai de um nó Hive guarda `exitPortId` (aditivo; legado fica sem). Arrastar de um soquete de saída já cria a aresta com a porta certa, e o Inspector da aresta tem o select "Porta de saída" para reparar arestas antigas.
- **Ligação em série.** Clique (sem arrastar) numa saída arma a porta e o ghost segue o cursor; clique na entrada cria e desarma; Shift+clique cria e continua armado; Ctrl+clique alterna a aresta daquela entrada com a saída armada, sem sair do modo; Esc ou clique no vazio desarma.
- **Exportação em arquivo e em compêndio.** Além do `.json` baixado, o app desktop agora sobe o arquivo via FilePicker para `worlds/<world>/lumenn-exports/<hive>-<timestamp>.json` (o download de `blob:` não vira arquivo no Electron) e toda exportação cria uma entrada no compêndio de mundo `world.lumenn-frame-hives`, com o payload inteiro na flag e uma página de texto legível.

### Fixed

- **Exportar Hive perdia a transição de saída.** `hive.exit` agora vai no arquivo e volta na importação; as portas ganham ids novos no import e as arestas (`portId`, `exitPortId`) passam a apontar para eles em vez de ficar órfãs no arquivo.
- **Alvo obsoleto ao soltar a ligação.** No `pointerup`, o hit test do ponto final vence o alvo guardado durante o arrasto.
- **Música forçava exclusividade dentro da Playlist.** Ao iniciar música, o módulo parava as outras faixas na mão; agora respeita o `mode` do core (Sequential/Simultaneous). Ao parar uma Playlist, para só os sons que ele mesmo iniciou — nunca `stopAll()`.
- **Loop do SFX.** `data.loop` (já existente no nó de áudio) agora chega ao `repeat` do `PlaylistSound` e volta ao valor do usuário ao parar; padrão música `true`, SFX `false`, aplicado na criação do nó e ao trocar o papel no Inspector. SFX e música em playlists separadas coexistem, e trocar a música não corta mais o SFX.

### Not tested

- Runtime em Foundry 14.367 com mestre e jogador, app desktop Electron, Foundry 13.350. Nenhum destes gates foi exercitado nesta entrega.

## [0.0.33] - 2026-11-10

> Hive de verdade na interface: Grupo vira Hive, entrar e sair no Ao Vivo, biblioteca, transições de cinema e stinger de vídeo. **79 testes Node verdes; fluxo exercitado num Foundry 14.367 isolado com mestre e jogador, via Playwright. Validação no mundo real, com jogadores de verdade e no Foundry 13.350, continua pendente.**

### Added

- **Virar Hive.** O Grupo vira um storyboard inteiro, entra na Biblioteca e fica como um nó Hive no pai. Portas automáticas: FLOW de fora vira entrada, FLOW para fora vira saída; a música só do grupo vai junto.
- **Entrar e sair.** Botão Entrar no nó; no Ao Vivo, a câmera entra no nó e a transição de entrada roda. Barra de trilha com Sair por porta, trilha persistida no storyboard-pai (sobrevive ao F5), sala ativa da Hive nunca gravada no grafo dela. Na Edição, Entrar abre a Hive por dentro com Voltar.
- **Encontro** (dentro de Hive): toca a música própria sem trocar de cena; novo clique volta à música da sala.
- **Biblioteca de Hives** fixa no canvas (arrastar ou Adicionar ao canvas), exportar/importar em arquivo com cenas e áudios casados pelo nome e lista de Pendentes para religar; entrada bloqueada enquanto houver pendente.
- **Navegação entre storyboards:** seletor em tela cheia com filtros e cartões, voltar/avançar, legenda recolhível.
- **Transições de cinema, só para jogadores:** cutscene de filme, íris, varredura, cortinas, persiana, flash, sonho e película queimando; a tela do mestre não escurece e a música só muda se configurada. Prévia na seta.
- **Stinger de vídeo (.webm):** arquivo pelo FilePicker, ponto de corte, pré-carga com confirmação dos jogadores e som opcional.
- Guia v4 com a pipeline e a receita de exportação do vídeo.

### Fixed

- Rótulos vazios no Inspector (`curve`, `preview`, `v14Native`, `fallbackMode`) e nomes das salas do Grupo ilegíveis.
- Excluir Hive em uso agora avisa onde ela é usada; adicionar Encontro fora de Hive e ciclos avisam o motivo em vez de falhar calado.
- Núcleo da Hive lia `data.hiveId` e portas no formato errado; agora usa `data.graphId` e `graph.hive.ports`.

### Not tested

- Vídeo com transparência, cliente de jogador em sessão real, Foundry 13.350, Safari.

## [0.0.32] - 2026-11-09

> Hive v3 compatível: núcleo puro e store aditivo, foco/zoom no editor e Journal de uso. **Gates estáticos verdes; runtime Foundry continua pendente.**

### Added

- Núcleo puro da Hive v3: ciclos, portas, trilha de navegação, casamento de recursos por nome e validação de exportação (`scripts/hive-runtime.mjs`), com 5 testes Node.
- Store compatível: marcação de Hive, biblioteca, tipos `hive-ref`/`encounter` com defaults constantes, bloqueio de exclusão em uso e rejeição de ciclos na criação/edição; `SCHEMA_VERSION` permanece 2.
- UX: zoom máximo de 300%, foco e centralização no primeiro clique esquerdo em Edição, botão Guia e Journal idempotente com passo a passo de montagem e Ao Vivo.

## [0.0.31] - 2026-11-08

> Fase 1 dos Grupos Hive. Gates estáticos verdes (37 testes em Node). **Sem validação de runtime no Foundry** até esta publicação; o teste com GM e jogador continua aberto.

### Added

- **Grupos Hive (Fase 1).** Um conjunto de cenas vira uma caixa com nome e contagem. Fechado no Ao Vivo, o grupo abre sozinho quando contém a cena ativa ou uma cena navegável; a trava local mantém aberto. Arrastar a caixa move os filhos com **uma** escrita no setting (`updateNodes`). Desagrupar remove só o grupo: salas e conexões internas ficam. Inspector permite criar grupo com a cena, mover para um grupo, adicionar salas por caixa de seleção e desagrupar.
- `scripts/graph-groups.mjs` (limites derivados dos filhos, ponta efetiva de edge, regra de abertura, movimento) com 7 testes; mais 9 testes de store para grupo, migração e sanitização.
- `parentId` opcional no nó; ausente = raiz, sem regressão para dados existentes.

### Fixed

- `migrate()` não trata mais versão futura, ilegível ou antiga com grafos populados como legado. Antes, subir a versão e abrir o mundo apagaria todos os storyboards. Agora normaliza a versão, bloqueia os casos destrutivos, grava `graphsBackup` uma vez e avisa o GM.
- Arrastar um grupo só grava depois de movimento real; clique de seleção não reescreve os filhos nem arredonda coordenadas.
- O override provisório do arrasto é limpo a cada render, sem bounds congeladas de um gesto interrompido.
- `updateNode`/`updateNodes` descartam `id`, `type` e `parentId` inválido (grupo inexistente, cena ou ciclo).
- Guard de GM em `addReturn` e `migrate`, além das escritas já protegidas.

## [0.0.30] - 2026-10-12 transição de cena e crossfade de música corrigidos no Foundry real

> A 0.0.29 anunciava a transição corrigida, mas só havia sido validada em testes estáticos. Medida no Foundry 14.367 (mundo real, GM assistente), a animação continuava sem rodar e a música continuava cortando. Esta versão foi validada em runtime.

### Fixed

- **Transição de cena.** O `canvas.transition.run({ nextScene })` terminava ~14 ms depois de `_play`, sem animar: no 14.367 o `Canvas#draw` chama `transition._reset()` enquanto o `run` mantém o lock e destrói a captura dele. O efeito agora sai pelo caminho canônico do core, `viewOptions.transition` em `Scene#view()`/`Scene#activate()`, e o módulo espera `canvas.transition.promise`. Medido: animação ativa por ~1 s.
- **Música cortada na troca de cena.** Ao ativar a Scene o Foundry chama `PlaylistCollection#_onChangeScene`, que para a faixa da Scene anterior e inicia a da nova com o `fade` de cada faixa (aqui ~0 ms), por cima do crossfade. O hook passa a ser suspenso somente durante a ativação feita pelo storyboard (e restaurado em `finally`).
- **Crossfade encurtado.** Todo `update()` de PlaylistSound chama `sync()`; restaurar o `fade` do usuário logo após iniciar a transição encurtava o fade-in (volume 0,13 pulando para 0,5). Agora o `fade` só volta depois que a faixa terminou de entrar.
- **Silêncio no meio do crossfade.** O alvo é pré-carregado antes de iniciar (a faixa levava ~2,5 s para decodificar e o fade-in começava tarde). Fade-out e fade-in agora começam juntos.
- Cena e música rodam em paralelo na navegação ao vivo; com **Fade de cena para jogadores** desligado o GM vê o efeito e os jogadores trocam sem efeito.
- Topo do editor no Foundry real: o core dá `width: 100%` aos `button` (o `+` e o `Expandir` viravam barras de largura total) e o rótulo "Ao Vivo" quebrava em duas linhas, aparecendo só "Ao".

### Added

- **Ao Vivo: nós de Áudio acionáveis.** Antes, os 10 nós de áudio do grafo ficavam esmaecidos e sem clique. Agora a música faz crossfade (modo e duração da linha AUDIO do nó com a cena ativa), o SFX toca por cima e clicar em um que toca faz fade out. O nó que toca fica com brilho.
- Testes: 21 (cena com `viewOptions`, suspensão/restauração do hook de playlist, espera da animação, restauração do fade só depois do fim, pré-carregamento).

### Changed

- No Foundry 14 o cliente do jogador não executa mais a troca de Scene a partir do socket (a troca vem pela ativação do GM). `SECURITY.md` atualizado.
- README: Modo Ao Vivo e FAQ atualizados.

### Runtime Validation

- Validado no Foundry 14.367 como GM: crossfade C73→C72 (volumes das duas faixas medidos a cada 250 ms), animação de cena ativa de ~0,28 s a ~1,1 s, nenhuma execução do `_onChangeScene` do Foundry, clique em nó de Áudio com crossfade real, `fade` original das faixas restaurado.
- **Ainda não validado:** cliente de jogador (segundo cliente), Foundry 13.350.

## [0.0.29] - 2026-10-12 transição da edge aplicada, redesign e documentação

### Fixed

- A transição configurada na edge agora é a aplicada na troca de Scene no modo Ao Vivo. Antes, `Scene#activate()` rodava dentro de `canvas.transition.run`: ele resolve no update, o `Canvas#draw` da Scene começa depois, zera a captura do `run` e aplica a transição da própria Scene, ignorando a da edge.
- A Scene passa a ser visualizada dentro do `run` (que aguarda o draw) e só depois ativada, com `viewOptions.transition` explícito para os clientes que ainda não estão nela.
- Edge `cut` agora é corte seco: a ativação desliga a transição própria da Scene (`viewOptions.transition.type = null`).
- Scene já ativa não é reativada após a transição.
- O rótulo da edge só conhecia "Fade" e "Corte": qualquer outra transição (Ondas, Zoom Lumenn…) aparecia escrita como **Corte**. Agora mostra o nome real; escopo "cena + áudio" fica sem prefixo ("Dissolver 1.0s · Auto 3.0s"), corte e áudio Manter/Corte não mostram segundos.
- A animação de entrada do aviso de conexão/transição perdia o `translateX(-50%)` e o pill pulava de lado por 180 ms.

### Added

- `SECURITY.md` (PT/EN): versões com suporte, relato privado de vulnerabilidades, o que o módulo faz e não faz, e limitações conhecidas (dados do mundo legíveis por jogadores; mensagens de socket sem autenticação).
- `scripts/edge-label.mjs` e `tests/edge-label.test.mjs`: formatação do rótulo da edge como função pura testável.

### Changed

- `README.md` reescrito em PT-BR e inglês: conceito em linguagem simples, passo a passo do primeiro storyboard, glossário, transições explicadas, FAQ, nota de privacidade e setas corrompidas (`?`) corrigidas.
- Redesign do editor (`styles/lumenn-frame.css`), mantendo todos os nomes de classe e variáveis: cena vira quadro de filme com título em lower-third sobre a imagem; forma de onda do áudio herda a cor da função (violeta música, ciano SFX); botões do Inspector com hierarquia (ação única cheia, ação ao lado de outra em contorno, destrutiva vermelha); seções do Inspector com respiro; campo de cor no tamanho dos demais inputs; brand do topo removido (o título da janela já o mostra).
- Acessibilidade: `--lf-muted` passou de #73707c (3,46:1) para #9a97a6 (5,87:1); botão destrutivo com texto branco 5,06:1 (antes 3,64:1); anel de foco visível em todos os controles; `prefers-reduced-motion` respeitado; piso de texto de 11px (a legenda tinha 9px em caixa alta).
- Fonte do corpo passou a Signika, que o Foundry embute, em vez de Montserrat com fallback que dependia da máquina; o fallback de títulos deixou de ser `serif`.
- Rótulos das edges contra-escalam pelo zoom (`--lf-inv-zoom`, definida em `#applyCamera` só quando o zoom muda), com teto 1,5.

### Performance

- Removidas as camadas de overlay de grão (invisível: ~0,1% de opacidade efetiva) e de vinheta que cobriam o editor inteiro; a vinheta agora é o fundo do viewport.
- Removidos `filter` por nó dimmed, `filter: brightness` no hover das edges e `blur` nos halos de áudio (forçavam camada de composição/repaint extra). Ganho de fluidez não medido: sem Foundry real não há medição de FPS.
- CSS de 1276 para 1200 linhas: 12 regras de legenda viraram uma variável `--k`; `!important` de 4 para 2 (ambos só em `prefers-reduced-motion`).

### Runtime Validation Pending

- Validar no Foundry 14.367 com GM + jogador: `fade`, um efeito Lumenn e `cut` entre duas Scenes, com `playerSceneFade` ligado e desligado.
- Conferir o visual no Foundry real (a verificação foi num harness estático com as fontes e ícones do Foundry, sem o JS do módulo).
- Limite conhecido: o SVG das edges fica sob os cards, então um rótulo mais largo que o vão entre dois nós ainda passa por baixo deles. Corrigir exige uma camada de rótulos acima dos nós (3 pontos no `storyboard-app.mjs`).

## [0.0.28] - 2026-10-12

### Fixed

- Ações de renomear, excluir e organizar storyboards agora ficam no topo do editor.
- O modo Ao Vivo permite editar somente transições de áudio em edges selecionadas.
- Adicionada ordenação alfabética natural dos storyboards.

## [0.0.27] - 2026-09-23 captura robusta e preview isolado

### Fixed

- Os filtros customizados agora reutilizam uniforms e mapeamento de UV compatíveis com o `TextureTransitionFilter` do Foundry.
- O registro das transições Lumenn não depende da transição padrão da Scene estar habilitada.
- GM, jogadores e preview usam modos de ativação separados; o preview não ativa Scene, não emite socket e não altera áudio.
- A HUD fica invisível durante o preview e é restaurada mesmo quando a transição falha ou é cancelada.
- Fallbacks de cena agora avisam quando a transição nativa não está disponível.
- Adicionados testes para registro sem defaults nativos, uniforms do filtro e restauração da Scene no preview.

## [0.0.26] - 2026-09-22 transições customizadas e HUD navegável

### Fixed

- A roda do mouse e o trackpad agora deslocam o canvas; `Shift` desloca no eixo
  horizontal e `Ctrl`/`Cmd` aplica zoom sob o cursor.
- O limite mínimo de zoom foi reduzido para 20%, permitindo enquadrar grafos
  extensos sem perder os controles de retorno a 100% e `Fit`.
- As conexões passam a ancorar dinamicamente no perímetro dos nós conforme a
  direção relativa: uma edge vinda de baixo permanece na borda inferior, sem
  forçar todas as linhas para um único port lateral.
- Pequenos docks no SVG deixam visível o ponto real de encaixe de cada edge sem
  alterar a semântica persistida `OUT ? IN`.
- O Inspector deixou de crescer para fora da HUD: ganhou largura mínima útil,
  `min-height: 0` e rolagem vertical real.
- Rótulos das transições nativas agora passam por i18n, com fallback legível
  para `Dissolver`, `Ondas`, `Redemoinho`, `Pontos` e equivalentes.
- O registry v14 agora recebe três efeitos próprios do Lumenn: `Zoom In`,
  `Zoom Out` e `Cross Dissolve`, implementados como filtros WebGL do pipeline
  de transição do Foundry.
- Jogadores reproduzem os efeitos customizados localmente pelo socket sem
  tentar ativar a Scene globalmente.

## [0.0.25] - 2026-09-22 canvas interativo e SVG incremental

### Fixed

- Arrastar um nó usa `translate3d` durante o gesto e grava `left/top` somente ao soltar, evitando layout completo a cada evento de ponteiro.
- O SVG deixa de ser destruído e recriado durante o arraste: somente as
  geometrias das conexões incidentes ao nó movido são atualizadas, uma vez por
  frame com `requestAnimationFrame`.
- O término de um arraste não é mais interpretado como clique no nó, evitando
  renderização integral do editor e ativação acidental de cena.
- O gesto do nó deixa de propagar para o viewport/DragDrop do Foundry;
  thumbnails não iniciam drag nativo e cada card possui contenção de layout,
  impedindo que mover um nó desloque ou anexe outro.
- Leituras de nós durante o desenho reutilizam o snapshot do Graph, em vez de
  clonar o setting mundial repetidamente para cada extremidade de cada edge.
- Cores vazias ou inválidas são normalizadas antes de alimentar
  `<input type="color">`, removendo o erro repetido de formato `#rrggbb`.
- Patches de campos aninhados agora preservam o restante de `transition.scene`
  e `transition.audio`; editar um controle não apaga os demais.
- Alterações de uma transição conectada atualizam seu label sem renderizar toda
  a ApplicationV2.
- O zoom mínimo do `Fit` passou de 40% para 55%, mantendo cards, textos e ports
  operáveis; grafos maiores continuam navegáveis por pan.

### Runtime Validation Pending

- Medir arraste e pan em Foundry 14.367 com o Graph real de 20 nós / 47 edges.
- Confirmar seleção, conexão e edição pós-arraste em GM e visualização em
  jogador conectado.

## [0.0.24] - 2026-09-22 áudio, transições e paleta semântica

### Fixed

- O clique em uma FLOW/AUDIO edge não propaga mais até o viewport e, portanto,
  não perde a seleção imediatamente após abrir o Inspector.
- A área invisível de clique das conexões aumentou de 16 px para 24 px.
- As conexões de um nó agora também abrem a transição pelo bloco
  **Entradas / Saídas** do Inspector.
- `Playlist#playAll` foi removido do motor: Playlist inicia uma única faixa por
  `Playlist#playSound`.
- A resolução de áudio escolhe uma única fonte de destino e encerra fontes
  concorrentes controladas pelo storyboard, evitando reprodução em massa.
- Zoom mínimo elevado para 40% e adicionado índice de Audio Nodes no Inspector,
  com foco e seleção centralizados.
- Audio Nodes agora possuem função **Música** (violeta) ou **SFX** (ciano).
  Cada cena aceita uma música principal e múltiplos efeitos simultâneos; os fios
  estéreo continuam branco/vermelho.
- Paleta semântica completa no grafo: Cena/FLOW âmbar, FLOW IN amarelo,
  FLOW OUT laranja, Música violeta, SFX ciano, Nota azul, nó ativo verde,
  seleção branca e alvo de conexão rosa. Tipo, direção e estado usam camadas
  visuais separadas para que uma indicação não esconda a outra.

### Documentation

- README reestruturado em pt-BR com instalação, fluxo rápido, semântica das
  conexões, controles de transição, compatibilidade e estrutura do repositório.
- ZIPs locais de builds anteriores foram removidos; os artefatos continuam nas
  Releases do GitHub e permanecem ignorados por `*.zip`.
- Removido `SHA256SUMS.txt` obsoleto, que ainda descrevia somente a v0.0.18;
  checksums passam a acompanhar a validação de cada Release.

## [0.0.18] - 2026-09-15

> **Hotfix bloqueador de fade.** Correção do schema de fade do PlaylistSound/Playlist (V13 e V14). Nenhuma feature nova.

### Fixed

- **`PlaylistSound` / `Playlist` fade**: o campo persistido é **`fade`**; `fadeDuration` é accessor computado (**NUNCA gravar**). Todas as escritas do engine e de `LumennCompat.setPlaylistSoundFade` agora usam `{ fade: duration }`.
- **Autoridade única de fade por transição**: Track ? `PlaylistSound.fade`; Playlist ? `Playlist.fade` (`playAll`/`stopAll`). Não aplica fade de Playlist + fade de Track simultaneamente (evita double-fade composto).
- **Preserva configuração do usuário**: valor anterior de `fade` é salvo antes da transição e **restaurado** ao final (`#savedFades`/`#restoreFades` em `applyMode`/`transition`).
- Matriz `COMPATIBILITY.md` atualizada (campo `fade`, leitura via accessor).
- Zero writes de `fadeDuration` como campo de documento (restantes são `crossfadeDuration`, conceito de edge).

### Runtime Validation Pending

- Crossfade audível (Track?Track, Track?Playlist, Playlist?Track, Playlist?Playlist)
- Enumerar `CONFIG.Canvas.sceneTransitions` no 14.367
- Persistência real (F5 / restart) · GM?Player (2 clientes) · smoke 13.350

## [0.0.17] - 2026-09-15

> Hotfix funcional (persistência, transições V14, áudio, pastas recursivas). Build para Foundry 14.367 (primário), 13.350+ retrocompatível.

### Persistence

- **Clone profundo em TODAS as escritas do store** (`foundry.utils.duplicate`) e em `getAll()` elimina aliasing do objeto retornado por `game.settings.get` e estados stale entre write/read/render
- Migração v1?v2 continua idempotente + backup (`legacyBackup`); schema v2 intocado
- Teste manual de persistência documentado (criar grafo ? F5 ? reload ? reaparecer idêntico)

### Scene Transitions (V14 canônico)

- **Biblioteca dinâmica**: Inspector consulta `CONFIG.Canvas.sceneTransitions` em runtime (feature-detected) e constrói o dropdown a partir do registry real da build não hardcoda Cut/Fade
- `LumennCompat.runSceneTransition`: usa `canvas.transition.run({nextScene, activate, duration, transitionType})` quando disponível; fallback Lumenn `cut`/`fade`/`dip-to-color` (V13)
- **Dip to Color** com color picker (default `#000000`)
- Badge `V14 Native` / `Compatibility fallback` no Inspector
- **Preview Transition** (demonstra sem alterar o Graph)
- Transição continua pertencendo à edge (`A?B`/`B?A` independentes)

### Audio

- Modo **Cut** (para/imediato + inicia/imediato) adicionado ao engine
- **Curve** (`linear` / `equal-power`): linear efetivo via fade de documento; equal-power é PARTIAL (persistido, executa linear)
- **Uma fonte musical principal por Scene**: 2ª AUDIO edge é rejeitada com aviso (MVP)
- Autoridade única de fade por fonte (não duplica Playlist+Track fades na mesma fonte)

### Folder Import

- **Recursivo**: `Folder#getSubfolders(true)` (fallback `children` walk) coleta subpastas em qualquer profundidade
- `sourceFolderId` / `sourceFolderPath` preservados nos nodes importados
- Layout em grid por Settings (colunas/gap)
- Opções: `Import Playlist Tracks as Nodes`, `Auto-connect Imported Scenes` (OFF por padrão)

### UI / Settings

- **Sem emoticons**: toolbar e tags usam Font Awesome (`fa-mouse-pointer`, `fa-hand`, `fa-share-nodes`, `fa-image`, `fa-music`, `fa-note-sticky`)
- Settings expandidas (dip color, crossfade curve, import, auto-connect) com terminologia de Graph/FLOW (sem "Beat")

### Runtime Validation Pending

- Crossfade de áudio real (audível) · transições nativas V14 enumeradas no runtime · sync GM?Player (2 clientes) · QA 14.367 · smoke 13.350

## [0.0.16] - 2026-09-15

> Graph Editor usability hotfix (runtime validation). Build for Foundry 14.367 (primary), 13.350+ backward compatible.

### Fixed / Added

- **Ports visíveis e clicáveis** em modo Edição (FLOW âmbar / AUDIO teal, hit area =24px via `::after`, `overflow: visible` no node com wrapper interno clippado, hover forte)
- **Connect tool** com tooltip "Conectar" + status bar contextual (`Conectar: arraste FLOW OUT ? FLOW IN` / `Áudio: arraste AUDIO OUT ? AUDIO IN`)
- **Connection drag** confiável: alvo rastreado durante o move (fallback `elementFromPoint`), ghost edge, target highlight, auto-seleção da edge nova ? Inspector da transição abre imediatamente
- **Fallback UX no Inspector**: Scene Node mostra `Conexões` outgoing `[+ Adicionar destino]`, `[Associar áudio]`, lista incoming/outgoing com delete
- **Edge selection** melhorada: hit path 16px, hover ilumina a linha (cursor pointer), tooltip `A ? B editar transição`
- **Transition Inspector completo**: Scene (Cut/Fade + duration) e Audio (Auto/Keep/Crossfade/Fade Out/Fade In + crossfade, fade in, fade out) campos sempre visíveis
- **Labels nas FLOW edges** no centro do grafo: `Fade 1.0s · ? Auto 3.0s` (ocultas em zoom < 45%; configurável via setting)
- **Settings completas** (novo `scripts/settings.mjs`): Transitions (scene type/fade duration, audio mode/crossfade/fade in/fade out), Graph Editor (node sizes/colors, initial zoom, zoom speed, open in workspace), Live (dim unreachable, transition labels, confirm transition, player fade, player audio sync)
- **Defaults centralizados**: novas FLOW edges usam os defaults das Settings (via `LumennSettings.getTransitionDefaults`); novos nodes usam cor/tamanho das Settings; alterar setting global **não** sobrescreve edges existentes
- Zoom inicial/velocidade da roda vindos das Settings; abrir em Workspace opcional
- Confirmação opcional de transição em Live (setting)

### Compatibility

- Primary target Foundry 14.367 · minimum 13.350 · maximum 14.999
- V14-first architecture; V13 adapter in `foundry-compat.mjs`

### Runtime Validation Pending

- Real audio crossfade (audible runtime test)
- Scene fade overlay timing
- GM ? Player two-client test
- Foundry 14.367 runtime QA (GM + Player)
- Foundry 13.350 compatibility smoke test

## [0.0.15] - 2026-09-15

> Graph Editor 2.0 **public runtime validation release** for Foundry VTT 14.367 (primary), backward compatible with 13.350+. This is the current `Latest` channel build.

### Graph Editor 2.0

- Infinite canvas + camera (pan Space+drag / middle mouse, cursor-centered zoom 25–200%, `- 100% + Fit`)
- Workspace expansion (`Expand`/`Restore`) via `ApplicationV2.setPosition`
- Scene / Audio / Note Nodes with per-node colors and sizes (`compact`/`normal`/`large`)
- Contextual Inspector (graph / node / edge)
- Ports (FLOW IN/OUT, AUDIO IN/OUT) + drag port?port connections (ghost + target highlight + Escape)
- Directional FLOW edges (`A?B`/`B?A` independent, offset curves) and AUDIO attachment edges
- Selectable edges + transition Inspector
- `Add return B ? A`
- Edit / Live modes with structural guards; Live navigation only through outgoing FLOW edges
- Per-edge Scene transition (Cut/Fade + duration) and Audio transition (Auto/Keep/Crossfade/Fade Out/Fade In + crossfade duration)
- Drag/drop: Scene?Scene Node, Playlist/PlaylistSound?Audio Node, Folder?grid
- Graph Schema v2 + automatic legacy (schema v1) migration with backup
- GM ? Player sync infrastructure (module socket `module.lumenn-frame`, `socket: true`)
- Foundry compatibility layer (`foundry-compat.mjs`) + `COMPATIBILITY.md` (V14-first / V13 fallback)

### Compatibility

- Primary target Foundry 14.367 (manifest `verified`)
- Minimum Foundry 13.350 · Maximum Foundry 14.999
- V14-first architecture; V13 adapter only for verified differences

### Runtime Validation Pending

- Real audio crossfade (audible runtime test)
- Scene fade overlay timing
- GM ? Player two-client test
- Foundry 14.367 runtime QA (GM + Player)
- Foundry 13.350 compatibility smoke test

## [0.0.15-alpha.2] - 2026-09-15

> Graph Editor 2.0 runtime validation build for Foundry VTT 14.367 (primary), backward compatible with 13.350+. **Not a stable release.**

### Added

- Workspace expansion (`Expand`/`Restore`)
- Infinite canvas / camera
- Pan (Space + drag, middle mouse)
- Zoom (cursor-centered)
- Fit All / 100% reset
- Scene Nodes
- Audio Nodes
- Note Nodes
- Per-node colors
- Per-node sizes (`compact` / `normal` / `large`)
- Inspector (contextual: graph / node / edge)
- FLOW ports
- AUDIO ports
- Port-to-port connection UX (ghost + target highlight + Escape)
- Directional FLOW edges
- AUDIO attachment edges
- Reciprocal flow support (`A?B` / `B?A` independent)
- Selectable edges (thick hit target)
- Transition Inspector
- `Add return B ? A` action
- Graph Schema v2 (`graphs`: nodes[] + edges[])
- Legacy migration (schema v1 ? v2, backup + idempotent)
- Foundry compatibility layer (`scripts/foundry-compat.mjs`)
- Module socket infrastructure (`socket: true`)

### Transitions

- Per-FLOW-edge Scene transition configuration (`Cut` / `Fade`)
- Per-FLOW-edge Audio transition configuration (`Auto` / `Keep` / `Crossfade` / `Fade Out` / `Fade In`)
- Configurable Scene transition duration
- Configurable Audio crossfade duration
- Audio source resolution through Audio Nodes

### Compatibility

- Primary target Foundry 14.367
- Minimum Foundry 13.350
- Maximum Foundry 14.999
- V14-first compatibility architecture
- V13 compatibility adapter (`foundry-compat.mjs`)
- `COMPATIBILITY.md` matrix (V14 implementation / V13 fallback / source)

### Changed

- Beat-centric data model replaced by Graph Schema v2
- Audio is now represented by dedicated Audio Nodes (not a generic Beat field)
- Node actions moved toward the contextual Inspector (away from tiny per-card buttons)
- Camera navigation replaces scroll-bound canvas behavior

### Known Validation Gaps

- Real audio crossfade still requires runtime QA
- Scene fade overlay requires runtime QA
- GM ? Player synchronization requires two-client QA
- Foundry 14.367 runtime QA pending
- Foundry 13.350 compatibility smoke test pending

## [0.0.15-alpha.1]

> **ALPHA / runtime validation build** Graph Editor 2.0, **Phase A: Camera only**. Nenhuma feature de Fase B (schema v2, ports, Inspector, novos node types) incluída.

### Graph Editor 2.0 Phase A: Camera

- viewport/camera/world architecture
- pan with Space + drag
- pan with middle mouse
- cursor-centered zoom
- zoom controls
- reset 100%
- Fit All
- world/screen coordinate conversion
- node drag aware of zoom
- edges transformed with camera
- camera state local to client

**QA de runtime (AT-CAM-01..15):** abrir grafo existente; space/meio-botão pan sem alterar positions; zoom centrado no cursor; botões -/+/100%/Fit; node drag aderente em 25–200%; edges presas aos nós sob pan/zoom; 20+ nós fluido; nenhum `game.settings.set` durante pan/zoom; console sem exceptions.

## 0.0.14-beta.2

### Runtime validation build (QA)

> Runtime idêntico ao `0.0.14-beta.1` (nenhum script/style/template alterado). Esta tag é uma entrada limpa de teste via GitHub: instale pelo manifesto da tag `https://github.com/SoftMissT/Lumenn-Frame/releases/download/v0.0.14-beta.2/module.json` e rode o QA.

### Documentação (Specs locais SDD gitignored, fora do pacote)

- **FLOW EDGES formalizado** nas Specs (§3.4): o storyboard é um **grafo direcionado** `A -> B` não implica `B -> A`; recíproca exige as duas arestas; branching/ciclos/múltiplas entradas-saídas válidos; `activeBeatId` nunca restringe edges em Edição; `connections[]` = outgoing FLOW edges; self-edge proibida; Ao Vivo segue só outgoing.
- **CT-FLOW-01..05** adicionados às Specs (§5) como checklist do QA de grafo.

### QA de runtime escopo

1. Responsividade (1920/1600/1366 + resize) toolbar sem cortes, toggle acessível.
2. Drop: Scene/Playlist/Folder em canvas vazio e existente.
3. Grafo: A?B, B?A, branching A?B/C/D, ciclo A?B?C?A (CT-FLOW-01..05).
4. Move + scroll + resize conectores corretos.
5. Persistência após reload (positions, sceneId, audioSource, connections, activeBeatId).
6. Modos Edição/Ao Vivo guards estruturais.

## 0.0.14-beta.1

### Fixed / Testing

> Build de validação de runtime os bugs abaixo estão corrigidos no código, mas esta versão ainda depende do QA manual no Foundry (responsividade, drop, grafo, scroll, persistência, modos).

- responsive toolbar (flex-wrap, grupos semânticos não corta mais controles)
- scrollable storyboard world (viewport + world; nós fora do primeiro viewport ficam acessíveis)
- unified canvas coordinates (drop/drag/connectors no mesmo espaço do WORLD)
- generic Beat-to-Beat linking (qualquer nó pode ser origem; `activeBeatId` não interfere)
- async BeatStore persistence (await em todas as escritas; sem race write/read)
- linking feedback / Escape cancellation
- Foundry v13 drag/drop namespace cleanup (`foundry.applications.ux.TextEditor`)
- Edit/Live structural guards

## [0.0.13] 2026-09-15

### Correções

- **Link de qualquer nó ? qualquer nó**: o fluxo antigo conectava apenas a partir do Beat inicial (`activeBeat`), impossibilitando linkar nós arbitrários. Novo modo de linkagem pendente: clicar ? num Beat A destaca A em teal e entra em modo "linking"; clicar ? (ou no corpo) de um Beat B cria a conexão A?B; clicar no mesmo nó cancela.
- **Drag em storyboard vazio**: `dropSelector` era `".beats-canvas"`, mas com zero Beats o template renderiza o empty state sem esse elemento o drop era ignorado em silêncio. Agora `dropSelector: ".lf-canvas"` (sempre presente) e handlers de dragover/drop usam `.lf-canvas`.
- **Automatização de drops**: soltar uma pasta (vários docs) cria os Beats em sequência com offset de 140px, **auto-linka em cadeia** (0?1, 1?2, …) e **auto-define o primeiro como start** quando o storyboard ainda não tem Beat ativo.
- **HUD cortada/pequena**: janela padrão aumentada para 1000×720; `.lf-root` passou a preencher via `position: absolute; inset: 0` (não depende mais de `height:100%` do `.window-content`, que podia colapsar); vignette suavizada (era `#0c0c0fcc` a 80% escurecia as bordas e parecia cortada).

## [0.0.12] 2026-09-15

### Correções

- **Janela arrastável**: o `.lf-titlebar` custom do template duplicava o header auto-gerado pelo ApplicationV2, criando duas áreas de drag conflitantes e bloqueando o arraste nativo. Removido do template; o `.window-header` do framework agora é a única área de drag.
- **Seletor de storyboard clicável**: o `<select>` foi movido do titlebar removido para a toolbar, com `pointer-events: auto` explícito no CSS (`lumenn-frame.css`) os overlays de grain/vignette não bloqueiam mais o clique.
- **Renomear storyboard**: novo `LumennBeatStore.renameStoryboard(storyboardId, name)` + action `rename-storyboard` com `DialogV2.prompt`. Criar storyboard agora também pede o nome (antes nascia fixo como "Novo Storyboard").
- **Drag de pastas**: `#onDrop` agora trata `documentName === "Folder"` `#resolveDropDocs` itera `folder.contents` e cria um Beat para cada Scene/Playlist/PlaylistSound, com offset horizontal de 140px para não empilhar.
- **`#onDrop` limpo**: removido o fallback `event.dataTransfer.getData("text/plain")` `TextEditor.getDragEventData` já parseia o payload JSON da sidebar.
- i18n: `Toolbar.RenameStoryboard` + hints atualizados (en/pt-BR) para mencionar pastas.

## [0.0.11] 2026-09-15

### Correções

- **Tema escuro de volta (janela branca)**: o wrapper `.window-content` do framework tem background claro + padding padrão que pintavam por cima do tema. Agora estilizado direto (`.lumenn-frame.storyboard .window-content` ? ink, sem padding) + `.window-header` dark com título âmbar mesmo padrão do CSB V2.
- **Ações de beat sempre visíveis em modo edição**: link (conectar), editar (crossfade/transição), start e deletar estavam em `display:none` até hover invisíveis = "não existem". Agora `display:flex` fixo.
- **Dropdown de storyboard sempre funcional**: com zero storyboards o select nem renderizava. GM abre o app sem storyboards ? um é criado automaticamente no primeiro open.

## [0.0.10] 2026-09-15

### Correções

- **Drag-drop de Cena/Playlist funcional**: o payload do drag da sidebar é JSON (`TextEditor.getDragEventData` ? `{type, uuid}`), não UUID puro. `#onDrop` agora resolve `data.uuid` com fallback para `text/plain` antes `fromUuid(raw)` recebia JSON, retornava null e o drop era ignorado em silêncio.
- **Notifications sobrepostas pela janela escura**: z-indexes internos (49/50/51/60) escapavam do stacking context da janela e pintavam por cima dos overlays do sistema. `.lumenn-frame.storyboard` agora tem `isolation: isolate` (stacking context próprio) e z-indexes internos reduzidos para escala local (1–7).
- `dragSelector: ".beat-node"` removido do `dragDrop` reposicionamento interno já é pointer events; dragstart nativo era peso morto.

## [0.0.9] 2026-09-15

### Correção

- CSS: removido `position: relative`, `display: flex`, `height: 100%` de `.lumenn-frame.storyboard` (especificidade 0,2,0) que **sobrescreviam** `.app` do Foundry (especificidade 0,1,0) janela perdia o posicionamento nativo em `#ui-middle` e cobria o HUD.
- `.lf-root` (template root) virou o container real: `height:100%; width:100%; position:relative`. Overlays (`::before`/`::after`) movidos para `.lf-root` para manter o contexto de posicionamento.

## [0.0.8] 2026-09-15

### Correção

- JS: `classes` agora inclui `"app"` e `"window-app"` (storyboard e beat-config). Sem isso, o Foundry não posiciona a janela dentro de `#ui-middle` nem gerencia o `z-index` nativo janela cobria os scene controls e conflitava com overlays do sistema.

## [0.0.7] 2026-09-15

### Correção

- CSS: variáveis movidas de `:root` (seletor global) para `.lumenn-frame` `:root` em Foundry v13+ interfere na camada de temas.
- CSS: cadeia de altura corrigida (`display:flex` + `min-height:0` no container, `.lf-root` e `.lf-canvas`) canvas colapsava para 0 de altura e a janela ficava escura/vazia.

## [0.0.6] 2026-09-15

### Correção

- Templates `storyboard.hbs` e `beat-config.hbs` renderizavam múltiplos elementos raiz ApplicationV2 exige um único elemento por `PARTS`. Embrulhados em `<div class="lf-root">` e `<div class="bc-body">`.
- Layout flex movido para `.lf-root`; `BeatConfigDialog` sem `form.closeOnSubmit` redundante.

## [0.0.5] 2026-09-15

> Consolidação final: 0.0.3/0.0.4 foram tags de trabalho intermediárias.

### UI/UX Cinematic Edit Bay

- Redesign completo do canvas: tema dark near-black (`#0c0c0f`), film grain, vignette, conectores bezier com seta, fontes Modesto Condensed + Montserrat.
- Thumbnails de Scene nos Beat cards (16:9) + ícone de tipo de áudio (faixa/playlist).
- Seletor de fonte de áudio com **abas** "Nenhum / Faixa / Playlist" (PDR Decisão #4).
- Empty state com instruções de drag-and-drop.

### Drag & Drop

- Arrastar Scene da sidebar ? cria Beat; sobre Beat existente ? substitui Scene.
- Arrastar Playlist/PlaylistSound ? define a fonte de áudio do Beat.
- `DragDrop` (ApplicationV2) em `foundry.applications.ux`.

### Conformidade SDD (reconciliação)

- **Navegação ao vivo** (US-002/RF-004): clique no Beat conectado (modo Ao Vivo) ? `Scene.activate()` + transição de áudio.
- **Indicador de transição** (US-D001): overlay "Transicionando…" durante o crossfade.
- **Beats não-conectados esmaecidos** (PDR Clarification #2/RF-010) no modo Ao Vivo.
- **Ações de edição ocultas no Ao Vivo** (US-D002).
- **Confirmação de delete** (storyboard + Beat) via `DialogV2.confirm`.
- **i18n completo** en/pt-BR em todos os templates e settings.

### Correções

- `DragDrop` importado de `foundry.applications.ux` (não `applications.api`).
- Manifest apontando para `releases/latest/download/module.json` (convenção do repo), com `module.json` + zip como assets do release.
- Settings `name`/`hint` localizados via i18n.

### SDD

- Arquivos canônicos `Specs/Requirements/Blueprint` restaurados (RF-013, `currentMode`, CT-009/010/011).
- Emenda do motor dirigido por documento propagada ao **Specs §4.1** + **Blueprint §3.3**.

### Gate antes de subir versão

- [ ] Rodar `macros/test-audio-engine.mjs` em mundo real (v14.367 e, se possível, 13.350+).
- [ ] CT-001..CT-011 manuais conforme Specs §5.

## [0.0.2] 2026-09-14

### Correção de HUD e controles

- Corrigido o hook para `getSceneControlButtons`, compatível com Foundry v13/v14.
- Corrigido o callback do botão para `onChange`, mantendo fallback `onClick`.
- Corrigida a resolução de faixas por ID embutido de `PlaylistSound` ou UUID completo.
- Canvas, controles de música, CRUD e modos Edição/Ao Vivo mantidos no pacote.
- README atualizado para refletir o fluxo funcional.

**Validação:** `node --check`, imports ESM, JSON do manifesto e `git diff --check` aprovados.

## [0.0.1] 2026-09-14

### Bootstrap

- Manifesto `module.json` (`lumenn-frame`, compatibilidade **13.350 ? 14.999**, verified 14.367 stable atual).
- Estrutura `scripts/`, `styles/`, `templates/`, `lang/` (en, pt-BR).

### Implementação (4 camadas, Blueprint §3.1)

- `LumennAudioEngine` motor de continuidade isolado (manter/crossfade/fade-out).
- `LumennBeatStore` CRUD sobre `game.settings` escopo `world`; schema do Beat conforme Specs §3.1.
- `LumennTransitionController` `goToBeat(storyboardId, targetBeatId)`; GM-only (RF-009), conexão validada (RF-010), fonte inválida não quebra navegação (RF-011).
- `LumennStoryboardApp` + `BeatConfigDialog` **ApplicationV2 + HandlebarsApplicationMixin** em todas as janelas; modos Edição/Ao Vivo.
- Settings: `storyboards` (world, oculto), `defaultCrossfadeDuration` (world, configurável, RF-012).

### Correções de auditoria SDD (3 críticos de runtime)

- **Deadlock de navegação**: `activeBeatId` nascia `null` e nada o definia. Botão **"Início"** (modo Edição) define o Beat ativo sem disparar transição.
- **Playlist quebrada**: `fromUuidSync()` com id cru de Playlist não resolve agora `game.playlists.get()` (tracks seguem por UUID).
- **`PlaylistSound#sound` é lazy** (doc oficial: "created lazily when playback is required") motor reescrito para **transições dirigidas por documento** (`update({fadeDuration, playing})`, `Playlist#playAll/stopAll`). `Sound#fade` local não é transmitido entre clientes; com documento, todos os jogadores ouvem o crossfade.
- `LumennInvalidAudioSourceError` tipado (Specs §4.1).

### Artigo II motor validável isoladamente

- `macros/test-audio-engine.mjs`: CT-001/002/003/006/007 + started + playlist inteira + fonte inválida; mede despacho (RNF-002 = 100ms); restaura o estado ao final.
- Classes expostas em `game.modules.get("lumenn-frame").api`.

### APIs verificadas na doc oficial (bloqueios do Research/Specs §8 fechados)

- v13: `Scene#activate()`; `PlaylistSound#sound` (lazy); `PlaylistSound#update({fadeDuration, playing})`; `Playlist#playAll/stopAll`; `Playlist#updateEmbeddedDocuments`.
- Stable atual da faixa: **v14.367** (18/08/2026). APIs usadas são estáveis v13?v14 (documentos + ApplicationV2).

### Emenda técnica (pendente de propagação ao Specs §4.1)

Transições via documento em vez de `Sound#fade()` direto fades locais não sincronizam entre clientes. O patch de `fadeDuration` persiste no som (necessário para RF-006/RF-012).

### Gate antes de subir versão

- [ ] Rodar `macros/test-audio-engine.mjs` em mundo real (v14.367 e, se possível, 13.350+).
- [ ] CT-001..CT-008 manuais conforme Specs §5.

## [0.0.19] escopo de transição e correção do grafo

- FLOW edges agora distinguem `audio`, `scene` e `both` (Beat).
- AUDIO edges podem associar múltiplas fontes à mesma Scene; crossfade continua sendo resolvido em lote pelo motor.
- Conectores SVG receberam curvas recíprocas, espessura não escalável, seta nativa e área de seleção ampla.
- HUD e nós foram ampliados; caracteres emoji foram removidos da interface/documentação.
- Escopo `audio` não ativa Scene; troca de Scene só ocorre em `scene`/`both`.
- Validação estática aprovada; QA Foundry ainda pendente para diferenciar redraw de Canvas e reload de página.

## [0.0.20] - 2026-09-21 conexão entre nós de áudio

- Nós de áudio agora exibem `AUDIO IN` e `AUDIO OUT` em lados distintos.
- Corrigido CSS que colocava o `OUT` no lado esquerdo, impedindo conexões `Áudio ? Áudio`.
- O runtime resolve cadeias de áudio conectadas até a Scene de destino.
- Validação estática aprovada; validação runtime no Foundry permanece pendente.

## [0.0.21] - 2026-09-21 interação do grafo

- Removidas as setas visuais das conexões; a direção continua definida por `OUT ? IN`.
- Liberado o pointer capture ao finalizar uma conexão, evitando travar o canvas após o arraste.

## [0.0.22] - 2026-09-21 transições completas e conectividade

- Linhas de áudio agora mostram os canais esquerdo (branco) e direito (vermelho), com `AUDIO IN` branco e `AUDIO OUT` vermelho.
- Conexões podem encaixar no corpo/lado compatível do nó, sem exigir precisão no círculo da porta.
- Transições de áudio ficaram editáveis também na associação de áudio; durações são limitadas a 10 segundos.
- Seleção/arraste de nós reforçados e linhas mantêm espessura/contraste em zoom baixo.

## [0.0.23] - 2026-09-21 arraste e nó inicial

- Redraw das conexões durante o arraste limitado a um `requestAnimationFrame`, evitando reconstruções repetidas do SVG e gradientes no mesmo gesto.
- O nó continua acompanhando o ponteiro localmente e persiste a posição somente ao soltar.

### Nó inicial de áudio/cena

- O modo Ao Vivo agora considera `FLOW` e `AUDIO` como saídas navegáveis.
- Um Audio Node marcado como inicial passa a fornecer sua própria fonte de áudio; não fica sem origem nem bloqueia o grafo.
- AUDIO ? Scene executa áudio sem forçar troca de cena; FLOW continua controlando cena/beat.
