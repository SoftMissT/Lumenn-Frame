import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validatePack } from '../scripts/pack-schema.mjs';
import { KNOWN_TRANSITION_TYPES, planPack } from '../scripts/pack-plan.mjs';
import { ensureHivePorts } from '../scripts/hive-ports.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TEXT = readFileSync(new URL('../templates/pack-template.json', import.meta.url), 'utf8');
const MODULE_PREFIX = 'modules/lumenn-frame/';
const MUSIC = 'Galeria (exemplo Lumenn)';

const idMaker = () => {
    let n = 0;
    return (prefix) => `${prefix}_${++n}`;
};
/** O mundo de teste: toda sala tem Scene; nenhuma playlist (o modelo traz a música comentada). */
function resolvedFor(pack) {
    const rooms = {};
    for (const hive of pack.hives)
        for (const room of hive.rooms) rooms[room.id] = { sceneId: `scene-${room.id}`, sceneName: room.name, reused: false, error: null };
    return { rooms, audio: {} };
}
function planTemplate() {
    const { pack, issues: validation } = validatePack(TEXT);
    assert.ok(pack, 'o template é um pacote válido');
    return { pack, validation, ...planPack(pack, resolvedFor(pack), idMaker()) };
}
const fails = (issues) => issues.filter((issue) => issue.level === 'fail');
const roomNode = (graph, title) => graph.nodes.find((node) => node.type === 'scene' && node.data.title === title);
const allRooms = (pack) => pack.hives.flatMap((hive) => hive.rooms);

test('template: valida e planeja com 0 falhas; só os avisos esperados', () => {
    const { validation, issues } = planTemplate();
    const all = [...validation, ...issues];
    assert.deepEqual(fails(all), []);
    assert.deepEqual(
        all.map((issue) => [issue.code, issue.path]),
        [
            ['W_ONE_WAY', 'links[1].oneWay'],
            ['W_GM_NOTE', 'hives[0].rooms[0]'],
        ]
    );
});

test('template: Hive Estação abre no Saguão e tem 2 mini Hives', () => {
    const { graphs } = planTemplate();
    assert.deepEqual(graphs.map((graph) => graph.name), ['Estação', 'Subsolo', 'Túneis de Serviço']);
    const [estacao, subsolo, tuneis] = graphs;
    const saguao = roomNode(estacao, 'Saguão');
    assert.equal(estacao.anchors.intro, saguao.id);
    assert.equal(estacao.activeNodeId, saguao.id);
    const refs = estacao.nodes.filter((node) => node.type === 'hive-ref').map((node) => node.data.graphId);
    assert.deepEqual(refs, [subsolo.id, tuneis.id]);
});

test('template: Saguão ↔ Plataforma é um FLOW com Dissolver; a descida é de mão única com condição', () => {
    const { pack, graphs } = planTemplate();
    const [estacao, subsolo] = graphs;
    const saguao = roomNode(estacao, 'Saguão');
    const plataforma = roomNode(estacao, 'Plataforma');
    const flow = estacao.edges.filter((edge) => edge.type === 'flow');
    const pair = flow.filter((edge) => [edge.from, edge.to].sort().join() === [saguao.id, plataforma.id].sort().join());
    assert.equal(pair.length, 1, 'uma aresta só: FLOW já é ida e volta');
    assert.equal(pair[0].transition.scene.type, 'lumenn-cross-dissolve');
    assert.equal(pair[0].transition.scene.duration, 1500);

    const descida = pack.links.find((link) => link.id === 'descida-galeria');
    assert.equal(descida.oneWay, true);
    assert.match(descida.condition, /^Salto direto do GM/);
    const ref = estacao.nodes.find((node) => node.type === 'hive-ref' && node.data.graphId === subsolo.id);
    const down = flow.find((edge) => edge.from === plataforma.id && edge.to === ref.id);
    assert.ok(down?.portId, 'entra no Subsolo por uma porta de entrada');
    const note = estacao.nodes.find((node) => node.type === 'note' && node.data.anchorNodeId === plataforma.id);
    assert.match(note.data.body, /^- → Galeria · Por quê: .* · Condição: Salto direto do GM/m);
    for (const link of pack.links) assert.ok(KNOWN_TRANSITION_TYPES.includes(link.transition.type), link.id);
});

test('template: música da Galeria vem comentada (importa limpo em mundo vazio); herdada da Hive só como comentário', () => {
    const { pack, graphs } = planTemplate();
    const subsolo = graphs[1];
    assert.equal(subsolo.nodes.filter((node) => node.type === 'audio').length, 0, 'sem áudio ativo: nada a resolver no mundo');
    assert.equal(allRooms(pack).find((room) => room.id === 'galeria').audio?.music ?? null, null);
    const raw = JSON.parse(TEXT);
    const rawGaleria = raw.hives.flatMap((hive) => hive.rooms).find((room) => room.id === 'galeria');
    assert.equal(rawGaleria.audio._music, MUSIC, 'o exemplo de música continua no arquivo, comentado');
    assert.match(raw.hives[0]._nota, /herdada .* não existe no formato v1/);
    assert.equal(pack.hives[0]._nota, undefined, 'chave _ é comentário e sai na validação');
    for (const hive of pack.hives) assert.equal(hive.audio, undefined);
});

test('template: fallback em toda sala e ref com três IDs distintos', () => {
    const { pack } = planTemplate();
    for (const room of allRooms(pack)) assert.ok(room.fallback?.length > 0, room.id);
    const saguao = allRooms(pack).find((room) => room.id === 'saguao');
    const ids = [saguao.ref.local, saguao.ref.scene, saguao.ref.beat];
    assert.equal(new Set(ids).size, 3);
    assert.ok(ids.every(Boolean));
});

test('template: toda imagem e retrato aponta para um arquivo que já existe no módulo', () => {
    const { pack } = planTemplate();
    const paths = allRooms(pack).flatMap((room) => [room.image, ...(room.portraits ?? [])]);
    assert.ok(paths.length >= 5);
    for (const src of paths) {
        assert.equal(typeof src, 'string', 'nenhuma imagem de compêndio no exemplo');
        assert.ok(src.startsWith(MODULE_PREFIX), src);
        assert.ok(existsSync(ROOT + src.slice(MODULE_PREFIX.length)), `${src} existe no repositório`);
    }
});

test('template: cada Hive recebe porta de entrada e saída válidas depois do #autoPorts', () => {
    const { graphs } = planTemplate();
    for (const graph of graphs) {
        let n = 0;
        const { ports } = ensureHivePorts(graph, { newId: (p) => `${p}_auto${++n}`, labelOf: (d) => d });
        const rooms = new Set(graph.nodes.filter((node) => node.type === 'scene').map((node) => node.id));
        for (const dir of ['entry', 'exit'])
            assert.ok(ports.some((port) => port.direction === dir && rooms.has(port.nodeId)), `${graph.name}: ${dir}`);
    }
});
