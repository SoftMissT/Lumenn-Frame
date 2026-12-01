# Guia: criar cenários em um pacote (`lumenn-frame-pack`)

Para quem monta a mesa. Você escreve **um arquivo JSON**; o módulo cria a Hive, as mini Hives, as Scenes e as ligações, e entrega um Journal de relatório.

Referência técnica completa: `docs/pack-format.md`. Modelo pronto para copiar: `templates/pack-template.json`.

## Regra de ouro

Tudo que você não preencher tem um padrão seguro. **Um erro em uma sala não derruba o pacote**: a sala ruim vai para o relatório e o resto é criado.

## Passo a passo (5 minutos)

1. No editor Lumenn Frame (modo Edição, só o GM), abra **Rascunhos** e role o painel da direita até o fim: a ordem é **Importar Hive…** → **Importar pacote…** → **Modelo de pacote**. Clique em **Modelo de pacote** (no navegador o download não mostra notificação; confira a pasta de downloads). No app desktop, ele mostra onde o arquivo está; copie `templates/pack-template.json` do módulo. O modelo importa sem falhas em qualquer mundo; a música da Galeria vem comentada (`_music`) até você criar a playlist.
2. Troque o `name` do pacote.
3. Edite as Hives e as salas (`rooms`). Cada sala precisa de `id`, `name` e uma imagem.
4. Ligue as salas em `links` usando os `id`s que você escolheu.
5. Importe com **Importar pacote…**. Leia o Journal "Relatório · <pacote> · <data>" (só o GM vê).

## Os 3 blocos do arquivo

### 1. Cabeçalho (obrigatório)

```json
{
  "format": "lumenn-frame-pack",
  "schemaVersion": 1,
  "name": "Vale das Almas Roubadas"
}
```

- `format` e `schemaVersion` errados = **nada é importado** (o relatório diz por quê).
- Sem `name`, o pacote vira "Pacote importado" (aviso).
- Chaves que começam com `_` são comentários e são ignoradas em qualquer lugar.

### 2. Hives e salas

```json
"hives": [
  { "id": "h-vale", "name": "Vale", "parent": null,
    "rooms": [
      { "id": "praca", "name": "Praça", "image": "modules/lumenn-frame/assets/lumenn_frame.webp", "intro": true }
    ] },
  { "id": "h-torre", "name": "Torre", "parent": "h-vale",
    "rooms": [
      { "id": "hall", "name": "Hall", "image": "worlds/meu-mundo/torre-hall.webp" }
    ] }
]
```

- `parent: null` = Hive principal (raiz). `parent: "h-vale"` = mini Hive dentro dela.
- Use **2 níveis** (raiz + mini Hives filhas dela). Ligações entre Hives separadas por 2 níveis ou mais não são suportadas na v1 e dão `E_LINK_CROSS_LEVEL`.
- `intro: true` marca a sala de entrada da Hive. Duas intros na mesma Hive: a segunda perde a marca (aviso).
- Os `id`s são seus e **valem para o arquivo inteiro**: Hive, sala e ligação não podem repetir (`E_ID_DUPLICATE`; vale o primeiro).

### 3. Ligações

```json
"links": [
  { "id": "l1", "label": "Escada do Hall", "from": "praca", "to": "hall", "condition": "só com a chave do portão" },
  { "id": "l2", "from": "hall", "to": "h-vale", "oneWay": true, "transition": { "type": "fade", "duration": 1.5 } }
]
```

- `from` e `to` aceitam id de **sala** ou de **Hive**.
- `label` é o **nome da rota**: aparece no fio do grafo, na dica ao passar o mouse e no Inspector. Sem `label`, a rota leva o `id` da ligação. O nome chega ao cliente do jogador: sem spoiler.
- `oneWay: true` é só um aviso: no Lumenn Frame a ligação é de ida e volta. A condução de mão única fica por sua conta, na mesa.
- `duration` é em **segundos**. Transição desconhecida usa a padrão (aviso).
- Duas travessias entre o mesmo par (ou da mesma origem para salas da mesma mini Hive): só a **primeira** vira ligação (aviso `W_LINK_MERGED`). A condição da segunda **não se perde**: ela vai para a Nota GM, marcada como fundida. Se a segunda é uma rota de mão única, deixe `condition` dizendo como o GM conduz.
- `condition` é a condição de uso **pelo GM**. Ela fica gravada na aresta, aparece no Inspector só para o GM e, quando o GM salta por essa rota, surge um aviso "Rota <nome>: <condição>" só na tela dele. O FLOW não é regra de movimento, desbloqueio de porta nem teste de habilidade: o GM confere a ficção e então opera a troca.
- `transition.reason` registra por que cortar assim (vai para a Nota GM).

## Imagens

| Você escreve | Resultado |
|---|---|
| `"image": "worlds/meu-mundo/praca.webp"` | O módulo cria (ou reaproveita, se já existir uma Scene com esse nome) a Scene. |
| `"image": { "pack": "world.cenas", "entry": "Praça" }` | Importa a Scene do compêndio. |
| `"sceneName": "Praça"` | Reaproveita uma Scene que já existe com esse nome. |
| nada | A sala vira **nó pendente** e aparece no relatório. |

Imagem não encontrada = `E_IMAGE_NOT_FOUND`: a sala é criada **pendente**, **mantém as ligações**, e você troca a imagem depois no editor.

## Áudio (opcional)

```json
"audio": { "music": "Tema da Praça", "sfx": ["Vento", "Sino"] }
```

O módulo procura playlist ou faixa pelo **nome**. Não achou = `E_AUDIO_NOT_FOUND`, a sala continua sem o som.

## Direção de cena (opcional, tela compartilhada)

Tudo vira **Nota do GM** da sala. Não existe câmera nem tela extra: jogadores e espectadores veem a mesma Scene.

| Campo | Para quê |
|---|---|
| `narration` | O que pode ser percebido **daquela posição**, para o GM ler. Sem sentimento, ação ou conhecimento secreto imposto aos PCs. |
| `tryHint` | O que o GM pode oferecer ("você pode tentar..."). |
| `beat.emotion` | Intenção de direção da cena, **nunca reação obrigatória de um PC**. Escreva sempre: sem ela, aviso `W_NO_EMOTION`. |
| `beat.pace` | `slow`, `steady` ou `fast`. |
| `palette` | Até 3 cores `#hex`. |
| `motif` | Objeto ou símbolo que se repete. |
| `shot.scale` / `shot.focus` | `wide`, `medium` ou `close`; e o que o jogador vê primeiro. |
| `time` | `flashback`, `present` ou `flashforward`. |
| `offscreen` | O que acontece fora do quadro. |
| `rules` | Leis do lugar. `ref.local` igual com leis diferentes = `W_RULE_CONFLICT`. |
| `portraits` | Imagens de NPCs da sala. |
| `gmNote` / `fallback` | Anotação do mestre e narração de reserva se a mídia falhar. |

Aviso `W_GM_NOTE`: o conteúdo da Nota GM fica escondido dos jogadores na interface, mas está no armazenamento do mundo. Não escreva segredo que um jogador técnico não possa ver.

## Do plano de montagem (bloco V7.0, §8A) ao pacote

Se você já tem o plano de montagem no formato do bloco de ativação, cada elemento dele cai em um campo do pacote:

| Plano de montagem (V7.0) | Campo do pacote |
|---|---|
| Storyboard / recorte da sessão | O arquivo todo (`name`) |
| Hive (conjunto navegável) | `hives[]`; `parent` para aninhar numa Hive maior |
| Nó de Scene | `rooms[]` (`image`, `sceneName`, `visitable`) |
| Ponto inicial | `intro: true` |
| FLOW (reversível ou corte) | `links[]` (`transition`, `condition`) |
| Passagem de mão única | `links[]` com `oneWay: true` + `condition` com a condução manual do GM |
| Nó de Áudio (música e SFX) | `rooms[].audio` (`music`, `sfx`) |
| Nó de Nota (sem spoiler) | `gmNote` e os campos de direção de cena |
| Fallback | `fallback` |
| ID do Local / ID editorial da Scene / ID do beat | `ref.local` / `ref.scene` / `ref.beat` |

**Os três IDs não são o mesmo.** O `id` da sala é só para ligar itens dentro do arquivo. O ID canônico do Local, o ID editorial da Scene e o ID do beat (`ref`) servem para você rastrear o plano depois. Uma Scene do Foundry, um plano visual, um beat e um local são coisas diferentes: um pode conter vários dos outros.

### O que o pacote v1 **não** cobre (ajuste na interface depois de importar)

- Música herdada da Hive (só a música própria de cada sala entra).
- Modo de áudio da transição (Auto, Manter, Corte, Crossfade, Fade Out, Fade In) e o escopo (cena, áudio ou ambos).
- Relógios do mundo, cronograma e prioridade de pré-carregamento.
- Cue de silêncio: não há "sem música" explícito. A sala sem `audio.music` fica sem faixa própria.
- Planos além de `wide`, `medium` e `close`: um Extreme Wide Shot entra como `wide`, com a escala dita em `shot.focus`.

### Regras de mesa que o pacote respeita

1. **Tela compartilhada (CINE-D01 = A).** Jogadores e espectadores veem a mesma apresentação. Não há campo de câmera, tela ou participação para espectador, de propósito.
2. **Audiência.** Nomes de Hive, sala e destino, imagens e fundos chegam ao cliente do jogador. Nada de spoiler em `name`. Segredo vai em `gmNote`, e mesmo assim lembre do `W_GM_NOTE`.
3. **`visitable` é `false` por padrão.** Visitável serve a pedidos de visita aprovados pelo GM e não é controle de acesso.
4. **Não vire cada retrato ou fala em sala.** Retrato é `portraits`. Não duplique sala só para simular um ângulo: se o mesmo fundo e a narração resolvem, é uma sala só. Para vários beats na mesma Scene, use `sceneName` com o mesmo nome.
5. **`fallback` em toda sala que importa.** Se a mídia falhar, a narração de reserva mantém o jogo andando.
6. **Imagem pendente não impede o jogo.** Dá para importar com a arte faltando e vincular depois. Testado no Foundry 14: entrar numa sala sem imagem **não bloqueia**; o grafo avança para a sala, mas a Scene continua a anterior, sem aviso. Vincule a Scene antes da sessão.
7. **O desvio dos jogadores é jogo válido.** O `condition` e o `oneWay` descrevem como o GM conduz; nada obriga o grupo a seguir o caminho.

## Depois de importar: viajar, auto-conexão e o bloco Rota

Testado no Foundry 14 (mundo de teste, GM):

1. **Viajar sem ligação funciona.** No modo Ao Vivo, abra **Destinos** e clique **Entrar** em qualquer sala, de qualquer Hive. A Scene troca mesmo sem fio entre as duas.
2. **A ligação nasce sozinha.** Se as duas pontas não tinham fio, o módulo cria a aresta no menor grafo que contém as duas (a Hive pai comum) e avisa: "Ligação criada em <Hive>: A ↔ B. Abra <Hive> e clique nela para dar nome, condição e transição."
3. **Sem duplicata.** A volta (B → A) reaproveita a mesma aresta, porque o FLOW vale nos dois sentidos.
4. **Bloco Rota no Inspector.** Clique no fio: aparecem **De ↔ Para** (com "Hive · Sala" quando a ponta é uma mini Hive), a frase "Esta ligação vale nos dois sentidos", e os campos **Nome da rota** e **Condição (só o GM vê)**. Em Edição são campos; Ao Vivo aparecem só para leitura.
5. **Transição da rota.** Nos dois sentidos, o salto usa a transição gravada na aresta. Sem aresta, usa a padrão do mundo.

Limites vistos no teste: não nasce ligação entre duas Hives raiz sem parentesco; destino em neto (2 níveis abaixo) não ganha porta de entrada; `oneWay` não é aplicado (a volta fica com o GM); no canvas o nome da rota pode encolher com "…" ou não aparecer (visto: "Retorno", fio A03→A04); pelo código, ele só é desenhado com zoom ≥ 45% e rótulos de transição ligados, e some quando falta espaço livre entre os cards. O Inspector mostra o nome inteiro.

## Lendo o relatório

O Journal tem 4 páginas: **Resumo**, **Criados**, **Avisos** e **Falhas**. Cada linha traz o código, o caminho no JSON e o motivo.

| Código | O que fazer |
|---|---|
| `E_JSON_INVALID` | Vírgula ou aspas fora do lugar. O motivo traz linha e coluna. |
| `E_FIELD_REQUIRED` | Falta `id`, `name`, `from` ou `to` (ou `image`). |
| `E_ID_DUPLICATE` | Dois itens com o mesmo `id`. Renomeie um. |
| `E_LINK_TARGET_MISSING` | A ligação aponta um `id` que não existe (ou que foi descartado). |
| `E_PARENT_MISSING` / `E_HIVE_CYCLE` | O `parent` não existe ou as Hives formam um círculo. |
| `E_IMAGE_NOT_FOUND` | Caminho errado. A sala foi criada pendente. |
| `E_AUDIO_NOT_FOUND` | Nome de playlist/faixa não bate. |
| `E_LINK_CROSS_LEVEL` | Ligação entre níveis de Hive distantes. Ligue pela mini Hive. |
| `E_WRITE_FAILED` | O mundo não aceitou a gravação. Veja o console e tente de novo. |

## Erros comuns (os 4 que mais custam tempo)

1. **Copiar o caminho do Windows**: use o caminho do Foundry (`worlds/...`, `modules/...`), com `/`.
2. **`id` com espaço ou acento trocado entre `rooms` e `links`**: o `id` é comparado letra a letra.
3. **Vírgula sobrando no último item** de uma lista: o JSON fica ilegível.
4. **Esquecer `intro: true`** em uma das salas: a Hive funciona, mas sem sala de entrada marcada.

## Checklist antes de importar

- [ ] `format` e `schemaVersion` intactos.
- [ ] Todo `id` é único no arquivo.
- [ ] Toda sala tem `image` (ou `sceneName`).
- [ ] Todo `from` e `to` existe.
- [ ] Cada Hive tem uma sala com `intro: true`.
- [ ] Salas com direção de cena têm `beat.emotion`.
