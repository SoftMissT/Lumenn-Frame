import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePack } from '../scripts/pack-schema.mjs';
import { KNOWN_TRANSITION_TYPES, PACK_LAYOUT, nodeSize, planPack } from '../scripts/pack-plan.mjs';
import { ensureHivePorts } from '../scripts/hive-ports.mjs';
import { hiveEntryPort, resolveHiveExitEdge } from '../scripts/hive-io.mjs';
import { planExitLanding } from '../scripts/hive-landing.mjs';

const idMaker = () => {
    let n = 0;
    return (prefix) => `${prefix}_${++n}`;
};
const room = (id, extra = {}) => ({ id, name: `Sala ${id}`, image: `img/${id}.webp`, ...extra });
const rawPack = (hives, links = [], extra = {}) => ({
    format: 'lumenn-frame-pack',
    schemaVersion: 1,
    name: 'Pacote',
    hives,
    links,
    ...extra,
});
/** Todas as salas encontradas no Foundry (o resolver de verdade é do pack-import). */
function foundAll(pack) {
    const rooms = {};
    for (const hive of pack.hives)
        for (const r of hive.rooms) rooms[r.id] = { sceneId: `scene-${r.id}`, sceneName: r.name, reused: false, error: null };
    return { rooms, audio: {} };
}
function plan(raw, { resolved, options, tweak } = {}) {
    const { pack, issues } = validatePack(raw);
    assert.ok(pack, 'pacote válido');
    const res = resolved ?? foundAll(pack);
    tweak?.(res);
    return { ...planPack(pack, res, idMaker(), options), validation: issues, pack };
}
const byName = (graphs, name) => graphs.find((graph) => graph.name === name);
const scene = (graph, id) => graph.nodes.find((node) => node.type === 'scene' && node.data.title === `Sala ${id}`);
const refOf = (graph, child) => graph.nodes.find((node) => node.type === 'hive-ref' && node.data.graphId === child.id);
const codes = (issues) => issues.map((issue) => issue.code);
const fails = (issues) => issues.filter((issue) => issue.level === 'fail');
/** O que `importGraphs` faz com cada Hive (`#autoPorts`), sem Foundry. */
function withAutoPorts(graph) {
    let n = 0;
    const { ports } = ensureHivePorts(graph, { newId: (p) => `${p}_auto${++n}`, labelOf: (d) => d });
    return { ...graph, hive: { ...graph.hive, ports } };
}
const portsValid = (graph) => {
    const rooms = new Set(graph.nodes.filter((node) => node.type === 'scene').map((node) => node.id));
    const ok = (dir) => graph.hive.ports.some((port) => port.direction === dir && rooms.has(port.nodeId));
    return ok('entry') && ok('exit');
};

/* Raiz H (a intro, b) com filhas C (c1, c2) e D (d1); G (g1) é neta, filha de C. */
const WORLD = rawPack(
    [
        { id: 'H', name: 'Cidade', parent: null, rooms: [room('a', { intro: true }), room('b')] },
        { id: 'C', name: 'Escola', parent: 'H', rooms: [room('c1'), room('c2')] },
        { id: 'D', name: 'Porto', parent: 'H', rooms: [room('d1')] },
        { id: 'G', name: 'Porão', parent: 'C', rooms: [room('g1')] },
    ],
    [
        { id: 'same', from: 'a', to: 'b' },
        { id: 'down', from: 'a', to: 'c2' },
        { id: 'up', from: 'c1', to: 'b' },
        { id: 'sib', from: 'c1', to: 'd1' },
        { id: 'deep', from: 'g1', to: 'a' },
        { id: 'own', from: 'C', to: 'c1' },
    ]
);

test('cada Hive vira grafo Hive; mini Hive vira hive-ref no pai, com a porta de entrada', () => {
    const { graphs, issues } = plan(WORLD);
    assert.deepEqual(graphs.map((graph) => graph.name), ['Cidade', 'Escola', 'Porto', 'Porão']);
    for (const graph of graphs) {
        assert.equal(graph.isHive, true);
        assert.equal(graph.hive.transition, null, 'sem transição própria: vale a da ligação');
        assert.equal(graph.hive.exit, null);
    }
    const [H, C, D, G] = graphs;
    assert.deepEqual(H.nodes.filter((n) => n.type === 'hive-ref').map((n) => n.data.graphId), [C.id, D.id]);
    assert.deepEqual(C.nodes.filter((n) => n.type === 'hive-ref').map((n) => n.data.graphId), [G.id]);
    const refC = refOf(H, C);
    assert.deepEqual([refC.color, refC.size, refC.parentId], ['#8b5cf6', 'normal', null]);
    assert.equal(refC.data.portId, C.hive.ports.find((p) => p.direction === 'entry').id);
    assert.equal(refOf(C, G).data.portId, null, 'sem ligação para G: a porta vem do #autoPorts');
    assert.deepEqual(fails(issues).map((i) => [i.code, i.path]), [
        ['E_LINK_CROSS_LEVEL', 'links[4]'],
        ['E_LINK_CROSS_LEVEL', 'links[5]'],
    ]);
});

test('portas automáticas: depois do #autoPorts toda Hive com sala tem entrada e saída', () => {
    const { graphs } = plan(WORLD);
    for (const graph of graphs.map(withAutoPorts)) assert.ok(portsValid(graph), graph.name);
    const C = graphs[1];
    // Uma entrada por sala-alvo e uma saída por aresta, como planGroupToHive.
    assert.deepEqual(
        C.hive.ports.map((p) => [p.direction, p.name, p.nodeId]),
        [
            ['entry', 'Sala c2', scene(C, 'c2').id],
            ['exit', 'Sala b', scene(C, 'c1').id],
            ['exit', 'Porto', scene(C, 'c1').id],
        ]
    );
});

test('pai → filho: a aresta entra na mini Hive pela porta da sala-alvo', () => {
    const { graphs } = plan(WORLD);
    const [H, C] = graphs;
    const edge = H.edges.find((e) => e.from === scene(H, 'a').id && e.to === refOf(H, C).id);
    assert.ok(edge.portId);
    assert.equal(hiveEntryPort(C, edge.portId).node.id, scene(C, 'c2').id);
});

test('filho → pai e irmãs: a saída pela porta certa pousa no nó certo', () => {
    const { graphs } = plan(WORLD);
    const [H, C, D] = graphs.map(withAutoPorts);
    const getGraph = (id) => graphs.map(withAutoPorts).find((graph) => graph.id === id) ?? null;
    const refC = refOf(H, C);
    const toB = C.hive.ports.find((p) => p.direction === 'exit' && p.name === 'Sala b');
    const toD = C.hive.ports.find((p) => p.direction === 'exit' && p.name === 'Porto');
    assert.equal(resolveHiveExitEdge(H, refC.id, toB.id).to, scene(H, 'b').id);
    const up = planExitLanding({ parent: H, refId: refC.id, portId: toB.id, getGraph });
    assert.deepEqual([up.status, up.target.id], ['node', scene(H, 'b').id]);
    const sib = planExitLanding({ parent: H, refId: refC.id, portId: toD.id, getGraph });
    assert.equal(sib.status, 'hive');
    assert.equal(sib.hive.id, D.id);
    assert.equal(sib.entry.node.id, scene(D, 'd1').id);
});

test('porta de ida e volta na mini Hive: A→c2 + c2→A e irmãs nos dois sentidos ficam as duas', () => {
    const raw = rawPack(
        [
            { id: 'H', name: 'Cidade', parent: null, rooms: [room('a', { intro: true })] },
            { id: 'C', name: 'Escola', parent: 'H', rooms: [room('c1'), room('c2')] },
            { id: 'D', name: 'Porto', parent: 'H', rooms: [room('d1')] },
        ],
        [
            { id: 'in', from: 'a', to: 'c2' },
            { id: 'out', from: 'c2', to: 'a' },
            { id: 'go', from: 'c1', to: 'd1' },
            { id: 'back', from: 'd1', to: 'c1' },
            { id: 'again', from: 'a', to: 'c1' },
        ]
    );
    const { graphs, issues } = plan(raw);
    const all = graphs.map(withAutoPorts);
    const getGraph = (id) => all.find((graph) => graph.id === id) ?? null;
    const [H, C, D] = all;
    const refC = refOf(H, C);
    const refD = refOf(H, D);
    assert.equal(H.edges.filter((e) => e.type === 'flow').length, 4);
    // Mesma origem e destino (a → nó Escola) já existe: addEdge também recusaria.
    assert.deepEqual(issues.map((i) => [i.code, i.path]), [['W_LINK_MERGED', 'links[4]']]);
    const exitToA = C.hive.ports.find((p) => p.direction === 'exit' && p.name === 'Sala a');
    assert.equal(exitToA.nodeId, scene(C, 'c2').id);
    const home = planExitLanding({ parent: H, refId: refC.id, portId: exitToA.id, getGraph });
    assert.deepEqual([home.status, home.target.id], ['node', scene(H, 'a').id]);
    const exitToC = D.hive.ports.find((p) => p.direction === 'exit' && p.name === 'Escola');
    const sib = planExitLanding({ parent: H, refId: refD.id, portId: exitToC.id, getGraph });
    assert.deepEqual([sib.status, sib.hive.id, sib.entry.node.id], ['hive', C.id, scene(C, 'c1').id]);
});

test('E_LINK_CROSS_LEVEL: neta↔raiz, Hive com a própria sala e duas raízes', () => {
    const { graphs, issues } = plan(
        rawPack(
            [
                { id: 'R1', name: 'R1', parent: null, rooms: [room('x')] },
                { id: 'R2', name: 'R2', parent: null, rooms: [room('y')] },
            ],
            [{ id: 'roots', from: 'x', to: 'y' }]
        )
    );
    assert.deepEqual(codes(issues), ['E_LINK_CROSS_LEVEL']);
    assert.equal(issues[0].path, 'links[0]');
    assert.ok(graphs.every((graph) => graph.edges.length === 0));
    const world = plan(WORLD);
    const messages = fails(world.issues).map((i) => i.message);
    assert.match(messages[0], /"Sala g1" e "Sala a"/);
    assert.match(messages[1], /mesmo nó Hive/);
});

test('ligação para a própria Hive: hive-ref e porta de entrada na sala de pouso', () => {
    const { graphs, created } = plan(
        rawPack(
            [
                { id: 'H', name: 'H', parent: null, rooms: [room('a')] },
                { id: 'C', name: 'C', parent: 'H', rooms: [room('c1'), room('c2', { intro: true })] },
            ],
            [{ id: 'l', from: 'a', to: 'C' }]
        )
    );
    const [H, C] = graphs;
    const edge = H.edges.find((e) => e.type === 'flow');
    assert.equal(edge.to, refOf(H, C).id);
    assert.equal(hiveEntryPort(C, edge.portId).node.id, scene(C, 'c2').id, 'intro é a sala de pouso');
    assert.deepEqual(created.find((item) => item.kind === 'link'), {
        kind: 'link',
        id: edge.id,
        name: 'Sala a → C',
        path: 'links[0]',
    });
});

test('Hive vazia como alvo de ligação vira E_LINK_TARGET_MISSING; o resto segue', () => {
    const { graphs, issues } = plan(
        rawPack(
            [
                { id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b')] },
                { id: 'E', name: 'Vazia', parent: 'H', rooms: [] },
            ],
            [
                { id: 'l1', from: 'a', to: 'E' },
                { id: 'l2', from: 'a', to: 'b' },
            ]
        )
    );
    assert.deepEqual(issues.map((i) => [i.code, i.path]), [['E_LINK_TARGET_MISSING', 'links[0].to']]);
    assert.equal(graphs[0].edges.length, 1);
    assert.deepEqual(graphs[1].hive.ports, [], 'sem sala, sem porta');
});

test('layout em camadas: nenhum cartão encosta em outro e as posições são inteiras', () => {
    const resolved = (pack) => {
        const res = foundAll(pack);
        res.audio.a = {
            music: { type: 'playlist', id: 'pl1', name: 'Tema' },
            sfx: [{ type: 'track', id: 'Playlist.pl2.PlaylistSound.s1', name: 'Sino' }],
        };
        return res;
    };
    const raw = rawPack(
        [
            {
                id: 'H',
                name: 'H',
                parent: null,
                rooms: [
                    room('a', { intro: true, gmNote: 'segredo' }),
                    room('b', { gmNote: 'outra' }),
                    room('c'),
                    room('solta'),
                ],
            },
            { id: 'C', name: 'C', parent: 'H', rooms: [room('c1')] },
        ],
        [
            { id: 'l1', from: 'a', to: 'b' },
            { id: 'l2', from: 'b', to: 'c' },
            { id: 'l3', from: 'a', to: 'c1' },
        ]
    );
    const { pack } = validatePack(raw);
    const { graphs } = planPack(pack, resolved(pack), idMaker());
    const H = graphs[0];
    const rects = H.nodes.map((node) => {
        const [w, h] = nodeSize(node);
        assert.ok(Number.isInteger(node.position.x) && Number.isInteger(node.position.y), node.id);
        return { id: node.id, x: node.position.x, y: node.position.y, w, h };
    });
    for (let i = 0; i < rects.length; i += 1)
        for (let j = i + 1; j < rects.length; j += 1) {
            const [p, q] = [rects[i], rects[j]];
            const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
            assert.ok(apart, `${p.id} encosta em ${q.id}`);
        }
    // Coluna 0 = intro; b e o nó Hive na coluna 1; c na 2; a sala solta recomeça na coluna 0.
    const x = (id) => scene(H, id).position.x;
    assert.equal(x('a'), PACK_LAYOUT.originX);
    assert.equal(x('solta'), PACK_LAYOUT.originX);
    assert.equal(x('b'), refOf(H, graphs[1]).position.x);
    assert.ok(x('c') > x('b'));
    // Satélites (nota e áudio) ficam logo abaixo da sala.
    const a = scene(H, 'a');
    const sats = H.nodes.filter((node) => node.type !== 'scene' && node.type !== 'hive-ref' && node.position.x >= a.position.x && node.position.x < a.position.x + 900 && node.position.y === a.position.y + nodeSize(a)[1] + PACK_LAYOUT.satelliteGap);
    assert.deepEqual(sats.map((node) => node.type), ['note', 'audio', 'audio']);
    assert.deepEqual(nodeSize({ type: 'hive-ref', size: 'normal' }), [320, 215]);
    assert.deepEqual(nodeSize({ type: 'audio', size: 'enorme' }), [285, 165]);
});

test('Nota GM: direção de cena completa na ordem do mestre; retrato ausente fica de fora', () => {
    const raw = rawPack(
        [
            {
                id: 'H',
                name: 'H',
                parent: null,
                rooms: [
                    room('a', {
                        narration: 'A chuva cai na praça.',
                        tryHint: 'subir no telhado',
                        beat: { emotion: 'medo', pace: 'slow' },
                        shot: { scale: 'close', focus: 'a lanterna' },
                        palette: ['#aa3300', '#112233'],
                        motif: 'relógio parado',
                        time: 'present',
                        offscreen: 'o guarda se aproxima',
                        rules: ['ninguém mente aqui', 'o sino toca à meia-noite'],
                        portraits: ['npc/velho.webp', 'npc/sumiu.webp'],
                        fallback: 'descreva a chuva',
                        gmNote: 'o relógio é a chave',
                        ref: { local: 'LOC-1', scene: 'CEN-2', beat: 'B-3' },
                    }),
                    room('b', { ref: { local: 'LOC-9' } }),
                    room('c', { time: 'flashback', beat: { emotion: 'saudade' } }),
                ],
            },
        ],
        [
            {
                id: 'l1',
                from: 'a',
                to: 'b',
                condition: 'depois do sino',
                transition: { type: 'fade', duration: 2, reason: 'respirar' },
            },
        ]
    );
    const { graphs, issues } = plan(raw, {
        tweak: (res) => {
            res.rooms.a.missingPortraits = ['npc/sumiu.webp'];
        },
    });
    const H = graphs[0];
    const notes = H.nodes.filter((node) => node.type === 'note');
    assert.equal(notes.length, 2, 'b só tem ref: sem nota');
    const noteA = notes.find((node) => node.data.anchorNodeId === scene(H, 'a').id);
    assert.equal(noteA.data.title, 'Nota GM · Sala a');
    assert.deepEqual(noteA.data.body.split('\n'), [
        'Narração: A chuva cai na praça.',
        'Você pode tentar: subir no telhado',
        'Emoção: medo · Ritmo: lento',
        'Plano: fechado · Foco: a lanterna',
        'Paleta: #aa3300, #112233 · Motivo: relógio parado',
        'Tempo: presente · Fora do quadro: o guarda se aproxima',
        'Leis do lugar:',
        '- ninguém mente aqui',
        '- o sino toca à meia-noite',
        'Retratos:',
        '- npc/velho.webp',
        'Transição sugerida: fade de 2 s (ritmo lento)',
        'Ligações:',
        '- → Sala b · Por quê: respirar · Condição: depois do sino',
        'Se a mídia falhar: descreva a chuva',
        'Nota do mestre: o relógio é a chave',
        'Referência: local LOC-1 · cena CEN-2 · beat B-3',
    ]);
    assert.deepEqual([noteA.color, noteA.size, noteA.data.anchorNodeId], ['#73707c', 'normal', scene(H, 'a').id]);
    const noteC = notes.find((node) => node.data.anchorNodeId === scene(H, 'c').id);
    assert.deepEqual(noteC.data.body.split('\n'), [
        'Emoção: saudade',
        'Tempo: flashback',
        'Transição sugerida: film:dream (flashback)',
    ]);
    assert.equal(scene(H, 'a').color, '#aa3300', 'paleta[0] pinta o nó');
    assert.equal(scene(H, 'b').color, '#c8a84b');
    const gm = issues.filter((i) => i.code === 'W_GM_NOTE');
    assert.equal(gm.length, 1);
    assert.deepEqual([gm[0].level, gm[0].path, gm[0].count], ['warn', 'hives[0].rooms[0]', 2]);
    assert.match(gm[0].message, /"Sala a", "Sala c"/);
    assert.match(gm[0].message, /expor/);
});

test('W_NO_EMOTION e W_RULE_CONFLICT chegam pela validação; o plano cria as notas mesmo assim', () => {
    const raw = rawPack([
        {
            id: 'H',
            name: 'H',
            parent: null,
            rooms: [
                room('a', { motif: 'chave', ref: { local: 'L' }, rules: ['sem magia'] }),
                room('b', { beat: { emotion: 'raiva' }, ref: { local: 'L' }, rules: ['magia livre'] }),
            ],
        },
    ]);
    const { validation, graphs } = plan(raw);
    assert.deepEqual(codes(validation), ['W_NO_EMOTION', 'W_RULE_CONFLICT']);
    assert.equal(graphs[0].nodes.filter((node) => node.type === 'note').length, 2);
});

test('sala pendente (imagem não achada) mantém as ligações e o pendingName', () => {
    const raw = rawPack(
        [{ id: 'H', name: 'H', parent: null, rooms: [room('a', { intro: true }), room('b', { sceneName: 'Doca' })] }],
        [{ id: 'l', from: 'a', to: 'b' }]
    );
    const { graphs, created } = plan(raw, {
        tweak: (res) => {
            res.rooms.b = { sceneId: null, sceneName: 'Doca', reused: false, error: 'E_IMAGE_NOT_FOUND' };
        },
    });
    const H = graphs[0];
    const b = scene(H, 'b');
    assert.deepEqual(b.data, { sceneId: null, title: 'Sala b', visitable: false, pendingName: 'Doca' });
    assert.equal(H.edges.filter((e) => e.type === 'flow' && e.to === b.id).length, 1);
    assert.deepEqual(created.find((item) => item.id === b.id), {
        kind: 'room',
        id: b.id,
        name: 'Sala b',
        path: 'hives[0].rooms[1]',
        pending: true,
    });
    assert.equal(created.filter((item) => item.kind === 'scene').length, 1);
    assert.equal('pendingName' in scene(H, 'a').data, false);
});

test('sala ausente do resolved também vira pendente, sem lançar', () => {
    const raw = rawPack([{ id: 'H', name: 'H', parent: null, rooms: [room('a')] }]);
    const { pack } = validatePack(raw);
    const { graphs } = planPack(pack, {}, idMaker());
    assert.deepEqual(graphs[0].nodes[0].data, { sceneId: null, title: 'Sala a', visitable: false, pendingName: 'Sala a' });
});

test('lista de criados: Hives, salas, Scenes (reutilizadas marcadas), áudios e ligações', () => {
    const raw = rawPack(
        [
            { id: 'H', name: 'H', parent: null, rooms: [room('a')] },
            { id: 'C', name: 'C', parent: 'H', rooms: [room('c1')] },
        ],
        [{ id: 'l', from: 'a', to: 'c1' }]
    );
    const { created, graphs } = plan(raw, {
        tweak: (res) => {
            res.rooms.a.reused = true;
            res.audio.a = { music: { type: 'playlist', id: 'pl1', name: 'Tema' }, sfx: [] };
        },
    });
    assert.deepEqual(created.map((item) => item.kind), ['hive', 'room', 'scene', 'hive', 'room', 'scene', 'audio', 'link']);
    assert.deepEqual(created[0], { kind: 'hive', id: graphs[0].id, name: 'H', path: 'hives[0]' });
    assert.deepEqual(created[2], { kind: 'scene', id: 'scene-a', name: 'Sala a', path: 'hives[0].rooms[0]', reused: true });
    assert.deepEqual(created[6].path, 'hives[0].rooms[0].audio.music');
    assert.equal(created[7].name, 'Sala a → Sala c1', 'nome das pontas do arquivo, não do nó Hive');
});

test('anchors.intro, activeNodeId e visitable (padrão false)', () => {
    const raw = rawPack(
        [
            { id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b', { intro: true, visitable: true })] },
            { id: 'C', name: 'C', parent: 'H', rooms: [room('c1')] },
        ],
        [],
        { defaults: { visitable: false } }
    );
    const { graphs } = plan(raw);
    const [H, C] = graphs;
    assert.deepEqual(H.anchors, { intro: scene(H, 'b').id, output: null });
    assert.equal(H.activeNodeId, scene(H, 'b').id);
    assert.equal(scene(H, 'a').data.visitable, false);
    assert.equal(scene(H, 'b').data.visitable, true);
    assert.equal('anchors' in C, false);
    assert.equal(C.activeNodeId, scene(C, 'c1').id);
});

test('transições: segundos viram ms, desconhecida avisa e cai no padrão', () => {
    const raw = rawPack(
        [{ id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b'), room('c'), room('d')] }],
        [
            { id: 'l1', from: 'a', to: 'b', transition: { type: 'film:iris', duration: 1.5 } },
            { id: 'l2', from: 'b', to: 'c', transition: { type: 'warp' } },
            { id: 'l3', from: 'c', to: 'd', oneWay: true },
        ],
        { defaults: { transition: { type: 'lumenn-glitch', duration: 1.2 } } }
    );
    const options = {
        transitionDefaults: { sceneType: 'cut', sceneDuration: 900, dipColor: '#101010', crossfade: 2500 },
    };
    const { graphs, issues } = plan(raw, { options });
    const [e1, e2, e3] = graphs[0].edges;
    assert.deepEqual(e1.transition.scene, { type: 'film:iris', duration: 1500, color: '#101010' });
    assert.deepEqual(e2.transition.scene, { type: 'lumenn-glitch', duration: 1200, color: '#101010' });
    assert.deepEqual(e1.transition.audio, {
        mode: 'auto',
        crossfadeDuration: 2500,
        fadeInDuration: 1000,
        fadeOutDuration: 1000,
        curve: 'linear',
    });
    assert.equal(e1.transition.scope, 'both');
    assert.equal(e3.type, 'flow');
    assert.deepEqual(issues.map((i) => [i.code, i.path]), [
        ['W_TRANSITION_UNKNOWN', 'links[1].transition.type'],
        ['W_ONE_WAY', 'links[2].oneWay'],
    ]);
    assert.ok(KNOWN_TRANSITION_TYPES.includes('film:iris'));
    assert.ok(KNOWN_TRANSITION_TYPES.includes('dip'));
});

test('padrão do pacote desconhecido usa o do mundo; sem duração usa a do mundo', () => {
    const raw = rawPack(
        [{ id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b')] }],
        [{ id: 'l', from: 'a', to: 'b' }],
        { defaults: { transition: { type: 'nope' } } }
    );
    const { graphs, issues } = plan(raw, { options: { transitionDefaults: { sceneType: 'dip', sceneDuration: 700 } } });
    assert.deepEqual(graphs[0].edges[0].transition.scene, { type: 'dip', duration: 700, color: '#000000' });
    assert.deepEqual(issues.map((i) => [i.code, i.path]), [['W_TRANSITION_UNKNOWN', 'defaults.transition.type']]);
});

test('aresta leva o nome da rota (label ou id) e a condição', () => {
    const raw = rawPack(
        [{ id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b'), room('c')] }],
        [
            { id: 'esp-13', from: 'a', to: 'b', label: 'Circulação autorizada', condition: 'só com o selo' },
            { id: 'nav-14', from: 'b', to: 'c' },
        ]
    );
    const [e1, e2] = plan(raw).graphs[0].edges;
    assert.equal(e1.label, 'Circulação autorizada');
    assert.equal(e1.condition, 'só com o selo');
    assert.equal(e2.label, 'nav-14');
    assert.equal('condition' in e2, false);
});

test('A→B e B→A viram uma aresta FLOW só (ida e volta), com W_LINK_MERGED', () => {
    const raw = rawPack(
        [{ id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b')] }],
        [
            { id: 'ida', from: 'a', to: 'b' },
            { id: 'volta', from: 'b', to: 'a', condition: 'com a chave' },
        ]
    );
    const { graphs, issues } = plan(raw);
    const H = graphs[0];
    assert.equal(H.edges.length, 1);
    // A fundida não vira aresta, mas a condição dela fica na Nota GM da sala de origem.
    assert.deepEqual(
        issues.map((i) => [i.code, i.path]),
        [
            ['W_LINK_MERGED', 'links[1]'],
            ['W_GM_NOTE', 'hives[0].rooms[1]'],
        ]
    );
    assert.match(issues[0].message, /preservados na Nota GM de "Sala b", marcados como \[fundida em ida\]/);
    const notes = H.nodes.filter((node) => node.type === 'note');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].data.anchorNodeId, scene(H, 'b').id);
    assert.match(notes[0].data.body, /\[fundida em ida\] → Sala a · Condição: com a chave/);
});

test('fundida sem condição nem motivo: o aviso diz que não havia o que preservar', () => {
    const raw = rawPack(
        [{ id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b')] }],
        [
            { id: 'ida', from: 'a', to: 'b' },
            { id: 'volta', from: 'b', to: 'a' },
        ]
    );
    const { graphs, issues } = plan(raw);
    assert.deepEqual(issues.map((i) => i.code), ['W_LINK_MERGED']);
    assert.match(issues[0].message, /não tinha condição nem motivo para preservar/);
    assert.equal(graphs[0].nodes.filter((node) => node.type === 'note').length, 0);
});

test('regressão: cada travessia fundida (W_LINK_MERGED) preserva condição e motivo na Nota GM, marcada', () => {
    const raw = rawPack(
        [
            { id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b')] },
            { id: 'C', name: 'C', parent: 'H', rooms: [room('c1'), room('c2')] },
        ],
        [
            { id: 'ida', from: 'a', to: 'b', condition: 'porta aberta' },
            { id: 'volta', from: 'b', to: 'a', condition: 'com a chave', transition: { reason: 'pressa' } },
            { id: 'c-1', from: 'a', to: 'c1', transition: { reason: 'entra pela frente' } },
            { id: 'c-2', from: 'a', to: 'c2', condition: 'pelos fundos' },
        ]
    );
    const { graphs, issues } = plan(raw);
    const H = byName(graphs, 'H');
    assert.deepEqual(
        issues.filter((i) => i.code === 'W_LINK_MERGED').map((i) => i.path),
        ['links[1]', 'links[3]']
    );
    const bodies = H.nodes.filter((node) => node.type === 'note').map((node) => node.data.body).join('\n');
    // As que viraram aresta: linha sem marca.
    assert.match(bodies, /^- → Sala b · Condição: porta aberta$/m);
    assert.match(bodies, /^- → Sala c1 · Por quê: entra pela frente$/m);
    // As fundidas: linha própria, marcada com o id da ligação que ficou com o caminho.
    assert.match(bodies, /^- \[fundida em ida\] → Sala a · Por quê: pressa · Condição: com a chave$/m);
    assert.match(bodies, /^- \[fundida em c-1\] → Sala c2 · Condição: pelos fundos$/m);
});

test('áudio: um nó por recurso e papel no grafo, AUDIO até cada sala; tipo inválido sai', () => {
    const raw = rawPack([{ id: 'H', name: 'H', parent: null, rooms: [room('a'), room('b')] }]);
    const theme = { type: 'playlist', id: 'pl1', name: 'Tema' };
    const { graphs, created } = plan(raw, {
        tweak: (res) => {
            res.audio.a = { music: theme, sfx: [{ type: 'track', id: 'S.1', name: 'Sino', path: 'hives[0].rooms[0].audio.sfx[0]' }, { type: 'macro', id: 'x' }] };
            res.audio.b = { music: theme, sfx: [] };
        },
    });
    const H = graphs[0];
    const audio = H.nodes.filter((node) => node.type === 'audio');
    assert.deepEqual(
        audio.map((node) => [node.data.audioRole, node.data.audioType, node.data.audioId, node.data.loop, node.data.volume]),
        [
            ['music', 'playlist', 'pl1', true, 0.75],
            ['sfx', 'track', 'S.1', false, 0.75],
        ]
    );
    const links = H.edges.filter((e) => e.type === 'audio').map((e) => [e.from, e.to]);
    assert.deepEqual(links, [
        [audio[0].id, scene(H, 'a').id],
        [audio[1].id, scene(H, 'a').id],
        [audio[0].id, scene(H, 'b').id],
    ]);
    assert.deepEqual(
        created.filter((item) => item.kind === 'audio').map((item) => [item.name, item.path]),
        [
            ['Tema', 'hives[0].rooms[0].audio.music'],
            ['Sino', 'hives[0].rooms[0].audio.sfx[0]'],
        ]
    );
});

test('nome de Hive repetido no mundo é aviso; estilos do mundo valem para os nós', () => {
    const raw = rawPack([{ id: 'H', name: 'Cidade', parent: null, rooms: [room('a', { gmNote: 'x' })] }]);
    const { graphs, issues } = plan(raw, {
        options: {
            existingGraphNames: ['cidade', null],
            nodeDefaults: (type) => ({ scene: { color: '#111111', size: 'large' }, note: { size: 'compact' } })[type] ?? {},
        },
    });
    assert.deepEqual(issues.map((i) => [i.code, i.path]), [
        ['W_HIVE_NAME_REPEATED', 'hives[0].name'],
        ['W_GM_NOTE', 'hives[0].rooms[0]'],
    ]);
    const [a, note] = graphs[0].nodes;
    assert.deepEqual([a.color, a.size], ['#111111', 'large']);
    assert.deepEqual([note.color, note.size], ['#73707c', 'compact']);
});

test('gate 2: imagem faltando + ligação quebrada = exatamente essas duas falhas; o resto é criado', () => {
    const raw = rawPack(
        [{ id: 'H', name: 'H', parent: null, rooms: [room('a', { intro: true }), room('b'), room('c')] }],
        [
            { id: 'ok', from: 'a', to: 'b' },
            { id: 'quebrada', from: 'b', to: 'fantasma' },
            { id: 'ok2', from: 'b', to: 'c' },
        ]
    );
    const { pack, issues: validation } = validatePack(raw);
    const resolved = foundAll(pack);
    resolved.rooms.c = { sceneId: null, sceneName: null, reused: false, error: 'E_IMAGE_NOT_FOUND' };
    // A falha de imagem é do resolver (pack-import); aqui só simulada para somar o relatório.
    const resolverIssues = [{ level: 'fail', code: 'E_IMAGE_NOT_FOUND', path: 'hives[0].rooms[2].image', message: 'x' }];
    const { graphs, issues } = planPack(pack, resolved, idMaker());
    const all = [...validation, ...resolverIssues, ...issues];
    assert.deepEqual(fails(all).map((i) => [i.code, i.path]), [
        ['E_LINK_TARGET_MISSING', 'links[1].to'],
        ['E_IMAGE_NOT_FOUND', 'hives[0].rooms[2].image'],
    ]);
    const H = graphs[0];
    assert.equal(H.nodes.filter((node) => node.type === 'scene').length, 3);
    assert.equal(H.edges.length, 2);
    assert.equal(scene(H, 'c').data.pendingName, 'Sala c');
});

test('entrada inválida não lança: plano vazio', () => {
    assert.deepEqual(planPack(null, {}, idMaker()), { graphs: [], created: [], issues: [] });
    const { pack } = validatePack(rawPack([{ id: 'H', name: 'H', rooms: [room('a')] }]));
    assert.deepEqual(planPack(pack, {}, null), { graphs: [], created: [], issues: [] });
});

test('planPack é puro: não altera o pacote nem o resolved', () => {
    const { pack } = validatePack(WORLD);
    const resolved = foundAll(pack);
    const before = JSON.stringify([pack, resolved]);
    planPack(pack, resolved, idMaker());
    assert.equal(JSON.stringify([pack, resolved]), before);
});

/* importGraphs: Foundry simulado, como em graph-store-hive.test.mjs. */
const settings = { graphs: { schemaVersion: 2, graphs: [] } };
let counter = 0;
globalThis.game = {
    user: { isGM: true },
    i18n: { localize: (key) => key, format: (key) => key },
    settings: {
        get: (namespace, key) => settings[key],
        set: async (namespace, key, value) => {
            settings[key] = value;
        },
    },
};
globalThis.foundry = { utils: { duplicate: (value) => structuredClone(value), randomID: () => `id${++counter}` } };
const { LumennGraphStore } = await import('../scripts/graph-store.mjs');

const countWrites = async (fn) => {
    let writes = 0;
    const set = game.settings.set;
    game.settings.set = async (...args) => {
        writes += 1;
        return set(...args);
    };
    try {
        const result = await fn();
        return { writes, result };
    } finally {
        game.settings.set = set;
    }
};

test('importGraphs grava o pacote numa escrita, com #autoPorts e schema 2', async () => {
    settings.graphs = { schemaVersion: 2, graphs: [{ id: 'old', name: 'Old', activeNodeId: null, nodes: [], edges: [] }] };
    const { graphs } = plan(WORLD);
    const { writes, result: saved } = await countWrites(() => LumennGraphStore.importGraphs(graphs));
    assert.equal(writes, 1);
    assert.equal(saved.length, 4);
    assert.equal(settings.graphs.schemaVersion, 2);
    assert.deepEqual(settings.graphs.graphs.map((graph) => graph.id), ['old', ...graphs.map((graph) => graph.id)]);
    for (const graph of settings.graphs.graphs.slice(1)) assert.ok(portsValid(graph), graph.name);
    const G = LumennGraphStore.getGraph(graphs[3].id);
    assert.ok(G.hive.ports.every((port) => port.auto && port.id.startsWith('port_')));
    assert.equal(graphs[3].hive.ports.length, 0, 'não altera o plano recebido');
    assert.deepEqual(LumennGraphStore.getHiveUsages(graphs[1].id).map((use) => use.graphId), [graphs[0].id]);
});

test('importGraphs recusa id colidente (no mundo ou no lote) sem escrever nada', async () => {
    settings.graphs = { schemaVersion: 2, graphs: [{ id: 'old', name: 'Old', activeNodeId: null, nodes: [], edges: [] }] };
    const fresh = (id) => ({ id, name: id, activeNodeId: null, isHive: true, hive: { ports: [] }, nodes: [], edges: [] });
    const clash = await countWrites(() => LumennGraphStore.importGraphs([fresh('n1'), fresh('old')]));
    assert.deepEqual([clash.writes, clash.result], [0, null]);
    const twice = await countWrites(() => LumennGraphStore.importGraphs([fresh('n1'), fresh('n1')]));
    assert.deepEqual([twice.writes, twice.result], [0, null]);
    const broken = await countWrites(() => LumennGraphStore.importGraphs([{ id: 'n2', nodes: [] }]));
    assert.deepEqual([broken.writes, broken.result], [0, null]);
    assert.equal(await LumennGraphStore.importGraphs([]), null);
    assert.deepEqual(settings.graphs.graphs.map((graph) => graph.id), ['old']);
    game.user.isGM = false;
    assert.equal(await LumennGraphStore.importGraphs([fresh('n3')]), null);
    game.user.isGM = true;
});
