# Formato do pacote · lumenn-frame-pack v1

Um arquivo JSON monta uma Hive com mini Hives ligadas, cria ou reaproveita as Scenes a partir das imagens e grava um JournalEntry de relatório. Só o GM importa.

- **Onde:** inspector do storyboard, botão **Importar pacote…** (ao lado de **Importar Hive…**). Pela API: `game.modules.get('lumenn-frame').api.importPack(texto, { open, fileName })`.
- **Modelo:** botão **Modelo de pacote** no inspector, ou o arquivo `templates/pack-template.json` do módulo. É um exemplo editorial fictício, comentado.
- **Montar a mesa (o que escrever, como dirigir):** [guia-criar-cenarios.md](guia-criar-cenarios.md). Este arquivo só descreve o formato.
- **Limites:** sem câmera, tela, canal ou mecânica de espectador. Tudo vira recurso que já existe: Hive, nó Hive (`hive-ref`), cena, áudio, Nota GM, FLOW e portas. `SCHEMA_VERSION` do módulo continua 2.

## 1. Esqueleto

```jsonc
{
  "format": "lumenn-frame-pack",
  "schemaVersion": 1,
  "name": "Nome do pacote",
  "_doc": "chaves iniciadas por _ são comentários e são ignoradas",
  "defaults": { "transition": { "type": "fade", "duration": 1.2 }, "visitable": false, "sceneMatch": "reuse" },
  "hives": [
    { "id": "h-raiz", "name": "Hive principal", "parent": null,
      "rooms": [
        { "id": "r1", "name": "Praça", "image": "modules/lumenn-frame/assets/lumenn_frame.webp",
          "intro": true, "fallback": "narração se a mídia falhar" }
      ] }
  ],
  "links": [
    { "id": "l1", "from": "r1", "to": "r2", "transition": { "type": "fade", "duration": 1.2 } }
  ]
}
```

Regras gerais:

1. Toda chave que começa com `_` é comentário, em qualquer nível (`_doc`, `_nota`, `_leia-me`). Sai antes da validação.
2. `id` é único no **arquivo inteiro** (Hives, salas e ligações juntas). Repetido: o primeiro vale, o outro sai com `E_ID_DUPLICATE`.
3. `id` aceita texto ou número. Texto é aparado; texto vazio conta como ausente.
4. Durações em **segundos** no arquivo. O módulo grava em milissegundos.
5. Campo opcional com valor fora do formato: aviso `W_FIELD_INVALID` e o campo cai no padrão. O resto da sala segue.

## 2. Topo do arquivo

| Campo | Obrigatório | Valor | Se faltar ou errar |
|---|---|---|---|
| `format` | sim | `"lumenn-frame-pack"` | `E_FIELD_REQUIRED`; **nada** é importado |
| `schemaVersion` | sim | `1` | `E_FIELD_REQUIRED`; **nada** é importado |
| `name` | não | texto | `W_FIELD_INVALID`; usa "Pacote importado" |
| `defaults` | não | objeto (abaixo) | padrões do módulo |
| `hives` | sim | lista com ≥ 1 Hive | `E_FIELD_REQUIRED` |
| `links` | não | lista de ligações | nenhuma ligação |

`defaults`:

| Campo | Valor | Padrão |
|---|---|---|
| `transition.type` | tipo de transição (seção 6) | o padrão do mundo (`fade`) |
| `transition.duration` | segundos ≥ 0 | o padrão do mundo (1 s) |
| `visitable` | `true`/`false` | `false` |
| `sceneMatch` | `"reuse"` ou `"create"` | `"reuse"` |

## 3. Hive

| Campo | Obrigatório | Valor |
|---|---|---|
| `id` | sim | id único |
| `name` | sim | nome do storyboard (o jogador recebe; ver seção 9) |
| `parent` | não | `null` = raiz; id de outra Hive = mini Hive dentro dela |
| `rooms` | não | lista de salas |

- Cada Hive do arquivo vira um storyboard Hive. Mini Hive vira também um nó Hive (`hive-ref`) no grafo do pai.
- `parent` que não existe: `E_PARENT_MISSING`; a Hive sai com as salas e as filhas dela.
- Pais em ciclo (A → B → A): `E_HIVE_CYCLE`; as Hives do ciclo saem.
- Nome repetido no arquivo ou igual a um storyboard do mundo: `W_HIVE_NAME_REPEATED`; as duas existem.
- A Hive abre na sala com `intro: true`. Sem nenhuma, abre na primeira sala. Duas ou mais: `W_INTRO_MULTIPLE` e só a primeira fica.
- **Música de Hive herdada pelas salas não existe na v1.** Cada sala declara o próprio `audio`.

## 4. Sala

| Campo | Obrigatório | Valor |
|---|---|---|
| `id` | sim | id único |
| `name` | sim | título do nó (o jogador recebe; ver seção 9) |
| `image` | `image` ou `sceneName` | caminho de imagem **ou** `{ "pack": "world.cenas", "entry": "Nome ou id" }` |
| `sceneName` | `image` ou `sceneName` | nome de uma Scene do mundo para reaproveitar |
| `intro` | não | `true` = a Hive abre aqui |
| `visitable` | não | `true`/`false`; padrão em `defaults.visitable` |
| `audio.music` | não | nome de playlist ou faixa do mundo |
| `audio.sfx` | não | lista de nomes de faixa ou playlist |
| `gmNote` | não | texto só do mestre (entra na Nota GM) |
| `fallback` | não | o que narrar se a mídia falhar (entra na Nota GM) |
| `ref` | não | `{ "local", "scene", "beat" }`: ID canônico do Local, ID editorial da Scene, ID do beat |

Sala sem `image` e sem `sceneName`, ou com `image` em formato errado: `E_FIELD_REQUIRED` e a sala vira **nó pendente** (`pendingName`). As ligações dela continuam no plano.

### 4.1 Scene da sala

Ordem de busca:

1. **Reaproveitar pelo nome.** Vale quando a sala tem `sceneName` (sempre tenta) ou quando `defaults.sceneMatch` é `"reuse"` (tenta com `name`). Casa só se existir **exatamente 1** Scene com esse nome no mundo, sem diferenciar maiúsculas. Casou: `W_SCENE_REUSED` e nenhuma Scene nova. Duas ou mais com o mesmo nome: não reaproveita.
2. **Criar da imagem.** O importador confere se o arquivo existe e mede a largura e a altura. Imagem ausente: `E_IMAGE_NOT_FOUND` e nó pendente. Medida falhou: a Scene nasce com o tamanho padrão do Foundry.
3. **Criar do compêndio.** `{ "pack", "entry" }` importa a Scene do compêndio (por id ou nome). Não achou: `E_IMAGE_NOT_FOUND` com o motivo.
4. `sceneName` sem candidata única e sem `image`: `E_IMAGE_NOT_FOUND` em `sceneName`.

Detalhes da Scene criada:

- Nasce com `active: false` e `navigation: false`. A importação não troca a cena de ninguém.
- Foundry 14: a imagem vai no nível padrão (`levels` + `initialLevel`). Foundry 13: vai em `background.src`.
- Cada consulta (existência, medida, compêndio) tem prazo de 10 s. Estourou: conta como não encontrada.
- URL externa pode falhar por CORS ou prazo. Prefira arquivos do mundo ou do módulo.

### 4.2 Áudio

- `music` procura primeiro playlist, depois faixa. `sfx` procura primeiro faixa, depois playlist.
- Nome com mais de um candidato no mesmo tipo: `E_AUDIO_NOT_FOUND` (ambíguo). Nenhum: `E_AUDIO_NOT_FOUND`. A sala é criada sem esse áudio.
- Cada áudio casado vira um nó de áudio com aresta AUDIO até a sala. O mesmo áudio em duas salas da mesma Hive usa um nó só.

## 5. Direção de cena (campos opcionais da sala)

Tudo aqui é texto para o GM. Vai para a Nota GM da sala; nada muda câmera, tela ou regra do jogo.

| Campo | Valor | Para quê |
|---|---|---|
| `narration` | texto | o que o GM lê ao abrir a sala |
| `tryHint` | texto | o que o GM pode oferecer ("você pode tentar…") |
| `beat.emotion` | uma palavra | a intenção de direção da cena |
| `beat.pace` | `slow`, `steady`, `fast` | ritmo; alimenta a transição sugerida |
| `shot.scale` | `wide`, `medium`, `close` | plano da imagem escolhida |
| `shot.focus` | texto | o que o jogador vê primeiro |
| `palette` | até 3 cores `#hex` | a primeira pinta o nó no editor |
| `motif` | texto | objeto ou imagem recorrente |
| `time` | `flashback`, `present`, `flashforward` | tempo da cena; alimenta a transição sugerida |
| `offscreen` | texto | o que acontece fora do quadro |
| `rules` | lista de textos | leis do lugar |
| `portraits` | lista de caminhos de imagem | retratos de NPCs; retrato ausente = `E_IMAGE_NOT_FOUND` só dele, e ele sai da nota |

Como escrever:

1. **`beat.emotion` é intenção de direção, nunca reação obrigatória dos personagens.** "expectativa" orienta o corte e o ritmo do GM; não diz o que o PC sente.
2. **`narration` descreve só o que pode ser percebido:** som, luz, cheiro, objetos, quem está à vista. Não define sentimentos, ações nem conhecimentos secretos dos personagens.
3. **`tryHint` abre opções,** não fecha portas: "quem examinar o relógio pode tentar…".
4. Sala com direção de cena e sem `beat.emotion`: aviso `W_NO_EMOTION`.
5. Duas salas com o mesmo `ref.local` e `rules` diferentes: aviso `W_RULE_CONFLICT`.

## 6. Ligação

| Campo | Obrigatório | Valor |
|---|---|---|
| `id` | sim | id único |
| `from`, `to` | sim | id de sala ou de Hive do arquivo |
| `oneWay` | não | `true` = mão única no texto; ver abaixo |
| `transition.type` | não | tipo de transição; padrão em `defaults` |
| `transition.duration` | não | segundos ≥ 0 |
| `transition.reason` | não | por que cortar assim (entra na Nota GM da sala de origem) |
| `label` | não | nome da rota, mostrado no fio, na dica e no Inspector (sem `label`, vale o `id`); chega ao jogador |
| `condition` | não | quando o GM libera a travessia: fica na aresta (Inspector e aviso do salto, só GM) e na Nota GM da sala de origem |

Regras:

1. **FLOW é ida e volta.** Uma ligação basta para os dois sentidos. `oneWay: true` gera `W_ONE_WAY`: a aresta continua de ida e volta e a volta fica com o GM.
2. **Ligação repetida é fundida.** `B → A` depois de `A → B` (entre salas) vira `W_LINK_MERGED` e fica só a aresta da primeira. A `condition` e o `reason` da fundida continuam na Nota GM da sala de origem, marcados `[fundida em <id>]`.
3. **Mini Hive tem portas por sentido.** Entrar numa mini Hive usa uma porta de entrada; sair usa uma porta de saída. Duas ligações da **mesma origem** para salas diferentes da **mesma mini Hive** caem no mesmo nó Hive e são fundidas (`W_LINK_MERGED`); a primeira define a porta. Para chegar a duas salas da mini Hive, ligue de origens diferentes ou ligue as salas por dentro da mini Hive.
4. **Níveis suportados:** mesma Hive, pai ↔ filha e irmãs (filhas do mesmo pai). Dois ou mais níveis de distância: `E_LINK_CROSS_LEVEL`. Hive como endpoint usa a sala `intro` dela (ou a primeira).
5. Ligação de algo para ele mesmo: `E_FIELD_REQUIRED`. Endpoint que não existe ou saiu na validação: `E_LINK_TARGET_MISSING`.

Tipos de transição aceitos:

- Básicos: `cut`, `fade`, `dip`.
- Cinema: `film:cutscene`, `film:video`, `film:iris`, `film:wipe`, `film:curtain`, `film:blinds`, `film:flash`, `film:dream`, `film:burn`, `film:battle`.
- Foundry: `crosshatch`, `dots`, `glitch`, `hole`, `holeSwirl`, `hologram`, `morph`, `swirl`, `waterDrop`, `waves`, `whiteNoise`, `wind`.
- LUMENN: `lumenn-zoom-in`, `lumenn-zoom-out`, `lumenn-cross-dissolve` (Dissolver), `lumenn-bounce-in`, `lumenn-slide`, `lumenn-pixelate`, `lumenn-dip-black`, `lumenn-dip-white`, `lumenn-glitch`.

Tipo desconhecido: `W_TRANSITION_UNKNOWN` e usa o padrão.

## 7. Nota GM da sala

A sala ganha um nó Nota GM ancorado nela quando tem qualquer texto de direção, mídia, mestre ou ligação. Ordem das linhas:

1. Narração · Você pode tentar
2. Emoção / Ritmo · Plano / Foco · Paleta / Motivo · Tempo / Fora do quadro
3. Leis do lugar · Retratos
4. Transição sugerida
5. Ligações (`→ destino · Por quê · Condição`, inclusive as fundidas)
6. Se a mídia falhar (`fallback`) · Nota do mestre (`gmNote`) · Referência (`ref`)

**Transição sugerida** é só texto: `flashback` → `film:dream`; `flashforward` → `film:flash`; senão pelo ritmo: `slow` → fade de 2 s, `steady` → fade de 1 s, `fast` → cut. A transição da ligação não muda.

## 8. Relatório

Toda importação grava um JournalEntry "Relatório · <pacote> · <data>", inclusive com JSON ilegível ou gravação falha. Só o GM vê (`ownership.default = NONE`). Páginas:

1. **Resumo:** contagens e estado.
2. **Criados:** Hives, salas, Scenes (criadas ou reaproveitadas), áudios e ligações.
3. **Avisos:** criado, mas degradado.
4. **Falhas:** o item saiu do plano ou virou pendente.

Cada linha traz o código, o caminho no JSON (`hives[1].rooms[0].image`) e o motivo.

| Código | Nível | Quando |
|---|---|---|
| `E_JSON_INVALID` | falha | o texto não é JSON (com linha e coluna quando dá) |
| `E_FIELD_REQUIRED` | falha | campo obrigatório ausente ou errado |
| `E_ID_DUPLICATE` | falha | id já usado no arquivo |
| `E_LINK_TARGET_MISSING` | falha | ligação para id que não existe |
| `E_PARENT_MISSING` | falha | `parent` que não existe |
| `E_HIVE_CYCLE` | falha | pais em ciclo |
| `E_IMAGE_NOT_FOUND` | falha | imagem, Scene de compêndio, `sceneName` ou retrato não encontrado |
| `E_AUDIO_NOT_FOUND` | falha | áudio ausente ou ambíguo |
| `E_LINK_CROSS_LEVEL` | falha | ligação entre níveis que não se tocam |
| `E_WRITE_FAILED` | falha | erro ao criar uma Scene ou gravar os storyboards |
| `W_ONE_WAY` | aviso | ligação de mão única (FLOW é ida e volta) |
| `W_TRANSITION_UNKNOWN` | aviso | tipo de transição desconhecido |
| `W_SCENE_REUSED` | aviso | Scene do mundo reaproveitada pelo nome |
| `W_HIVE_NAME_REPEATED` | aviso | nome de Hive repetido |
| `W_GM_NOTE` | aviso | Nota GM criada (ver seção 9) |
| `W_NO_EMOTION` | aviso | direção de cena sem `beat.emotion` |
| `W_RULE_CONFLICT` | aviso | mesmo `ref.local` com leis diferentes |
| `W_INTRO_MULTIPLE` | aviso | mais de uma sala `intro` na Hive |
| `W_LINK_MERGED` | aviso | ligação fundida numa anterior |
| `W_FIELD_INVALID` | aviso | campo opcional fora do formato |

Gravação: os storyboards entram numa escrita só. Se ela falhar (`E_WRITE_FAILED` sem caminho), **nenhuma Hive** é criada, mas as Scenes já criadas nesta importação **continuam no mundo** e aparecem em Criados. Apague-as à mão se quiser refazer.

## 9. Audiência (tela compartilhada)

- `name` de Hive, sala e ligação fica nos dados que o cliente do jogador recebe. **Não ponha spoiler em `name`.**
- A Nota GM fica escondida na interface do jogador, mas o armazenamento do mundo pode expor o texto a quem lê os dados do mundo. Por isso o relatório avisa `W_GM_NOTE`. Segredo forte vai num Journal privado, não no pacote.
- O relatório é só do GM.

## 10. O modelo de exemplo

`templates/pack-template.json` monta a Estação (raiz, abre no Saguão) com duas mini Hives, Subsolo e Túneis de Serviço:

- Saguão ↔ Plataforma: FLOW com Dissolver.
- Plataforma → Galeria: mão única, "salto direto do GM" (`W_ONE_WAY` esperado).
- Galeria ↔ Túnel Norte: ligação entre mini Hives irmãs.

Antes de importar, crie no mundo uma playlist chamada **Galeria (exemplo Lumenn)** ou apague a linha `audio.music` da Galeria. Sem ela, o relatório mostra `E_AUDIO_NOT_FOUND` só nesse caminho e o resto é criado.

Num mundo sem Scenes nem storyboards com esses nomes, e com a playlist, a importação termina com 0 falhas e 2 avisos (`W_ONE_WAY` e `W_GM_NOTE`). Importar de novo no mesmo mundo reaproveita as 4 Scenes (`W_SCENE_REUSED`) e repete os nomes das Hives (`W_HIVE_NAME_REPEATED`); continua sem falhas.
