import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    PackTimeoutError,
    buildReportJournalData,
    buildSafeReportSummary,
    buildScenePayload,
    matchAudio,
    rootGraphOf,
    runPackImport,
    withTimeout,
} from '../scripts/pack-import.mjs';
import { splitPrivateNotes } from '../scripts/graph-store.mjs';
import { buildReport } from '../scripts/pack-report.mjs';

const TEMPLATE = readFileSync(new URL('../templates/pack-template.json', import.meta.url), 'utf8');
const AT = new Date(2026, 10, 29, 9, 5);

/**
 * Dependências de mentira no formato de `foundryPackDeps()`. Imagem com "missing" no caminho
 * não existe; o resto existe e mede 2000×1000. Tudo o que seria gravado fica em `calls`.
 */
function stubDeps(over = {}) {
    const calls = { scenes: [], journals: [], notes: [], graphs: null, opened: 0 };
    let n = 0;
    const deps = {
        isGM: () => true,
        srcExists: async (src) => !String(src).includes('missing'),
        probeSize: async () => ({ width: 2000, height: 1000 }),
        worldScenes: () => [],
        sceneFormat: () => ({ v14: true, levelId: 'defaultLevel0000', levelName: 'Level' }),
        createScene: async (data) => {
            calls.scenes.push(data);
            return { id: `scene_${calls.scenes.length}`, name: data.name };
        },
        loadCompendiumScene: async () => ({ reason: 'sem compêndio no teste' }),
        audioPool: () => [],
        existingGraphNames: () => [],
        transitionDefaults: () => null,
        nodeDefaults: () => null,
        newId: (prefix) => `${prefix}_${++n}`,
        importGraphs: async (graphs) => {
            calls.graphs = graphs;
            return graphs;
        },
        journalConstants: () => ({ format: 1, none: 0 }),
        createJournal: async (data) => {
            calls.journals.push(data);
            return { id: `journal_${calls.journals.length}`, name: data.name };
        },
        openJournal: () => {
            calls.opened += 1;
        },
        notify: (level, key, data) => calls.notes.push({ level, key, data }),
        now: () => AT,
        timeoutMs: 50,
        ...over,
    };
    return { deps, calls };
}
const room = (id, extra = {}) => ({ id, name: `Sala ${id}`, image: `img/${id}.webp`, ...extra });
const rawPack = (hives, links = [], extra = {}) =>
    JSON.stringify({ format: 'lumenn-frame-pack', schemaVersion: 1, name: 'Pacote', hives, links, ...extra });
const fails = (result) => result.issues.filter((issue) => issue.level === 'fail').map((issue) => [issue.code, issue.path]);
const codes = (result) => result.issues.map((issue) => issue.code);
const GALERIA_MUSIC = { id: 'pl-galeria', name: 'Galeria (exemplo Lumenn)', type: 'playlist' };

test('gate 1 (stub): o template importa com 0 falhas, Scenes v14, Hives gravadas e relatório GM-only', async () => {
    const { deps, calls } = stubDeps({ audioPool: () => [GALERIA_MUSIC] });
    const result = await runPackImport(TEMPLATE, deps, { fileName: 'pack-template.json' });
    assert.deepEqual(fails(result), []);
    assert.equal(result.ok, true);
    assert.equal(result.written, true);
    assert.equal(result.counts.failures, 0);

    assert.deepEqual(calls.scenes.map((scene) => scene.name), ['Saguão', 'Plataforma', 'Galeria', 'Túnel Norte']);
    for (const scene of calls.scenes) {
        assert.equal(scene.active, false, 'Scene nova nunca é ativada sozinha');
        assert.equal(scene.navigation, false);
        assert.equal(scene.width, 2000);
        assert.equal(scene.height, 1000);
        assert.equal(scene.background, undefined, 'v14 não usa Scene#background');
        assert.equal(scene.levels.length, 1);
        assert.equal(scene.initialLevel, scene.levels[0]._id);
        assert.match(scene.levels[0].background.src, /^modules\/lumenn-frame\/assets\//);
    }

    assert.deepEqual(calls.graphs.map((graph) => graph.name), ['Estação', 'Subsolo', 'Túneis de Serviço']);
    assert.equal(result.rootGraphId, calls.graphs[0].id);
    const sceneNodes = calls.graphs.flatMap((graph) => graph.nodes.filter((node) => node.type === 'scene'));
    assert.ok(sceneNodes.every((node) => node.data.sceneId && !node.data.pendingName));

    assert.equal(calls.journals.length, 1);
    const journal = calls.journals[0];
    assert.deepEqual(journal.ownership, { default: 0 });
    assert.deepEqual(journal.pages.map((page) => page.name), ['Resumo', 'Criados', 'Avisos', 'Falhas']);
    assert.ok(journal.pages.every((page) => page.type === 'text' && page.text.format === 1));
    assert.equal(calls.opened, 1);
    assert.deepEqual(calls.notes.map((note) => [note.level, note.key]), [['info', 'LUMENN_FRAME.Pack.Done']]);
    assert.equal(calls.notes[0].data.failures, 0);
});

test('gate 1 (stub): o template importa sem falhas num mundo sem playlists', async () => {
    const { deps, calls } = stubDeps();
    const result = await runPackImport(TEMPLATE, deps, { open: false });
    assert.deepEqual(fails(result), []);
    assert.equal(result.written, true);
    assert.equal(calls.scenes.length, 4);
    assert.equal(calls.graphs.length, 3);
    assert.equal(calls.opened, 0, 'open: false não abre o relatório');
    assert.equal(calls.notes[0].level, 'info');
});

test('gate 2 (stub): imagem que falta + ligação para id inexistente: o relatório aponta só os dois', async () => {
    const text = rawPack(
        [
            { id: 'H', name: 'Vila', parent: null, rooms: [room('a', { intro: true }), room('b', { image: 'img/missing.webp' }), room('c')] },
            { id: 'M', name: 'Mina', parent: 'H', rooms: [room('m1')] },
        ],
        [
            { id: 'ab', from: 'a', to: 'b' },
            { id: 'fantasma', from: 'a', to: 'nao-existe' },
            { id: 'cm', from: 'c', to: 'm1' },
        ],
        { defaults: { sceneMatch: 'create' } }
    );
    const { deps, calls } = stubDeps();
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(fails(result), [
        ['E_LINK_TARGET_MISSING', 'links[1].to'],
        ['E_IMAGE_NOT_FOUND', 'hives[0].rooms[1].image'],
    ]);
    assert.equal(result.written, true);
    assert.deepEqual(calls.scenes.map((scene) => scene.name), ['Sala a', 'Sala c', 'Sala m1']);
    const [vila, mina] = calls.graphs;
    const b = vila.nodes.find((node) => node.type === 'scene' && node.data.title === 'Sala b');
    assert.equal(b.data.sceneId, null);
    assert.equal(b.data.pendingName, 'Sala b');
    assert.equal(vila.edges.filter((edge) => edge.type === 'flow').length, 2, 'ab e cm viram aresta; a fantasma não');
    assert.equal(mina.name, 'Mina');
    const falhas = calls.journals[0].pages.find((page) => page.name === 'Falhas').text.content;
    assert.match(falhas, /E_LINK_TARGET_MISSING/);
    assert.match(falhas, /E_IMAGE_NOT_FOUND/);
    assert.equal((falhas.match(/<li>/g) ?? []).length, 2);
});

test('gate 3 (stub): JSON inválido não trava: E_JSON_INVALID, nada gravado e relatório criado', async () => {
    const { deps, calls } = stubDeps();
    const result = await runPackImport('{ "format": "lumenn-frame-pack", oops }', deps, { fileName: 'quebrado.json' });
    assert.deepEqual(codes(result), ['E_JSON_INVALID']);
    assert.equal(result.ok, false);
    assert.equal(result.written, false);
    assert.equal(result.rootGraphId, null);
    assert.equal(calls.scenes.length, 0);
    assert.equal(calls.graphs, null);
    assert.equal(calls.journals.length, 1);
    assert.match(calls.journals[0].name, /^Relatório · quebrado\.json · /);
    assert.match(calls.journals[0].pages[0].text.content, /não pôde ser lido/);
    assert.equal(calls.notes[0].level, 'warn');
});

test('consulta que nunca responde estoura o prazo e vira falha só daquela sala', async () => {
    const { deps, calls } = stubDeps({
        srcExists: (src) => (src.includes('lenta') ? new Promise(() => {}) : Promise.resolve(true)),
        probeSize: (src) => (src.includes('medida') ? new Promise(() => {}) : Promise.resolve(null)),
    });
    const text = rawPack([
        { id: 'H', name: 'Vila', parent: null, rooms: [room('a'), room('b', { image: 'img/lenta.webp' }), room('c', { image: 'img/medida.webp' })] },
    ]);
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(fails(result), [['E_IMAGE_NOT_FOUND', 'hives[0].rooms[1].image']]);
    assert.match(result.issues.find((issue) => issue.code === 'E_IMAGE_NOT_FOUND').message, /sem resposta em/);
    assert.deepEqual(calls.scenes.map((scene) => scene.name), ['Sala a', 'Sala c']);
    assert.equal(calls.scenes[1].width, undefined, 'sem medida: tamanho padrão do Foundry');
});

test('reuse: 1 Scene com o mesmo nome é reaproveitada; 2 viram Scene nova', async () => {
    const text = rawPack([{ id: 'H', name: 'Vila', parent: null, rooms: [room('a'), room('b')] }]);
    const world = [
        { id: 'w1', name: 'Sala a' },
        { id: 'w2', name: 'sala b' },
        { id: 'w3', name: 'Sala b' },
    ];
    const { deps, calls } = stubDeps({ worldScenes: () => world });
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(
        result.issues.filter((issue) => issue.code === 'W_SCENE_REUSED').map((issue) => issue.path),
        ['hives[0].rooms[0].name']
    );
    assert.deepEqual(calls.scenes.map((scene) => scene.name), ['Sala b']);
    const a = calls.graphs[0].nodes.find((node) => node.data.title === 'Sala a');
    assert.equal(a.data.sceneId, 'w1');
    assert.deepEqual(fails(result), []);
});

test('sceneName sem Scene no mundo e sem imagem: E_IMAGE_NOT_FOUND em .sceneName', async () => {
    const text = rawPack(
        [{ id: 'H', name: 'Vila', parent: null, rooms: [{ id: 'a', name: 'Sala a', sceneName: 'Mapa Velho' }] }],
        [],
        { defaults: { sceneMatch: 'create' } }
    );
    const { deps, calls } = stubDeps({ worldScenes: () => [{ id: 'w1', name: 'Mapa Velho' }, { id: 'w2', name: 'Mapa Velho' }] });
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(fails(result), [['E_IMAGE_NOT_FOUND', 'hives[0].rooms[0].sceneName']]);
    assert.match(result.issues[0].message, /há 2 Scenes com esse nome/);
    assert.equal(calls.scenes.length, 0);
});

test('Scene que falha ao gravar vira E_WRITE_FAILED da sala; as outras seguem', async () => {
    const text = rawPack([{ id: 'H', name: 'Vila', parent: null, rooms: [room('a'), room('b'), room('c')] }]);
    let count = 0;
    const { deps, calls } = stubDeps({
        createScene: async (data) => {
            count += 1;
            if (data.name === 'Sala b') throw new Error('disco cheio');
            calls.scenes.push(data);
            return { id: `scene_${count}`, name: data.name };
        },
    });
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(fails(result), [['E_WRITE_FAILED', 'hives[0].rooms[1]']]);
    assert.match(result.issues[0].message, /disco cheio/);
    assert.deepEqual(calls.scenes.map((scene) => scene.name), ['Sala a', 'Sala c']);
    assert.equal(result.written, true);
});

test('gravação das Hives recusada: E_WRITE_FAILED, sem Hive no relatório e Scenes criadas listadas', async () => {
    const text = rawPack([{ id: 'H', name: 'Vila', parent: null, rooms: [room('a'), room('b')] }], [], {
        defaults: { sceneMatch: 'create' },
    });
    const { deps, calls } = stubDeps({ importGraphs: async () => null });
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(fails(result), [['E_WRITE_FAILED', '']]);
    assert.equal(result.written, false);
    assert.equal(result.rootGraphId, null);
    assert.deepEqual(
        result.created.map((item) => [item.kind, item.id]),
        [
            ['scene', 'scene_1'],
            ['scene', 'scene_2'],
        ],
        'só as Scenes que existem de fato ficam em Criados'
    );
    assert.equal(calls.scenes.length, 2, 'Scenes criadas não são desfeitas');
    assert.match(calls.journals[0].pages[0].text.content, /gravação dos storyboards falhou/);
});

test('jogador não importa; segunda importação simultânea é recusada', async () => {
    const player = stubDeps({ isGM: () => false });
    const denied = await runPackImport(TEMPLATE, player.deps);
    assert.equal(denied.ok, false);
    assert.deepEqual(player.calls.notes.map((note) => note.key), ['LUMENN_FRAME.Pack.NotGM']);
    assert.equal(player.calls.journals.length, 0);

    let release;
    const gate = new Promise((resolve) => {
        release = resolve;
    });
    const slow = stubDeps({ srcExists: () => gate.then(() => true) });
    const first = runPackImport(rawPack([{ id: 'H', name: 'Vila', parent: null, rooms: [room('a')] }]), slow.deps, { open: false });
    const other = stubDeps();
    const second = await runPackImport(TEMPLATE, other.deps);
    assert.equal(second.busy, true);
    assert.deepEqual(other.calls.notes.map((note) => note.key), ['LUMENN_FRAME.Pack.Busy']);
    release();
    const done = await first;
    assert.equal(done.written, true);
    const again = await runPackImport(TEMPLATE, stubDeps({ audioPool: () => [GALERIA_MUSIC] }).deps);
    assert.equal(again.ok, true, 'a trava solta no fim');
});

test('relatório que não grava avisa erro e não prende a próxima importação', async () => {
    const { deps, calls } = stubDeps({
        createJournal: async () => {
            throw new Error('sem permissão');
        },
    });
    const result = await runPackImport(rawPack([{ id: 'H', name: 'Vila', parent: null, rooms: [room('a')] }]), deps);
    assert.equal(result.journalId, null);
    assert.deepEqual(calls.notes.map((note) => [note.level, note.key]), [['error', 'LUMENN_FRAME.Pack.ReportFailed']]);
    assert.match(calls.notes[0].data.error, /sem permissão/);
    const next = await runPackImport(rawPack([{ id: 'H', name: 'Vila', parent: null, rooms: [room('a')] }]), stubDeps().deps);
    assert.ok(next.journalId);
});

test('imagem de compêndio: cria a Scene a partir do documento; ausente vira E_IMAGE_NOT_FOUND', async () => {
    const text = rawPack(
        [
            {
                id: 'H',
                name: 'Vila',
                parent: null,
                rooms: [
                    { id: 'a', name: 'Sala a', image: { pack: 'world.mapas', entry: 'Cais' } },
                    { id: 'b', name: 'Sala b', image: { pack: 'world.mapas', entry: 'Sumiu' } },
                ],
            },
        ],
        [],
        { defaults: { sceneMatch: 'create' } }
    );
    const { deps, calls } = stubDeps({
        loadCompendiumScene: async ({ pack, entry }) =>
            entry === 'Cais'
                ? { data: { name: 'Cais', width: 3000, height: 2000, active: true, levels: [] }, name: 'Cais' }
                : { reason: `"${entry}" não está no compêndio` },
    });
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(fails(result), [['E_IMAGE_NOT_FOUND', 'hives[0].rooms[1].image']]);
    assert.match(result.issues[0].message, /"Sumiu" não está no compêndio/);
    assert.equal(calls.scenes.length, 1);
    assert.equal(calls.scenes[0].name, 'Cais');
    assert.equal(calls.scenes[0].active, false, 'o pacote nunca ativa a Scene, nem a do compêndio');
    assert.equal(calls.scenes[0].width, 3000);
});

test('retrato que falta sai da Nota GM e é falha só dele', async () => {
    const text = rawPack(
        [
            {
                id: 'H',
                name: 'Vila',
                parent: null,
                rooms: [room('a', { beat: { emotion: 'calma' }, portraits: ['img/npc.webp', 'img/missing-npc.webp'] })],
            },
        ],
        [],
        { defaults: { sceneMatch: 'create' } }
    );
    const { deps, calls } = stubDeps();
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(fails(result), [['E_IMAGE_NOT_FOUND', 'hives[0].rooms[0].portraits[1]']]);
    const note = calls.graphs[0].nodes.find((node) => node.type === 'note');
    assert.match(note.data.body, /- img\/npc\.webp/);
    assert.ok(!note.data.body.includes('missing-npc'));
});

test('áudio: música tenta playlist antes, efeito tenta faixa antes; ambíguo não casa', () => {
    const pool = [
        { id: 'p1', name: 'Chuva', type: 'playlist' },
        { id: 't1', name: 'Chuva', type: 'track' },
        { id: 't2', name: 'Trovão', type: 'track' },
        { id: 't3', name: 'Sino', type: 'track' },
        { id: 't4', name: 'sino', type: 'track' },
        { id: 'p2', name: 'Sino', type: 'playlist' },
    ];
    assert.equal(matchAudio('Chuva', 'music', pool).ref.id, 'p1');
    assert.equal(matchAudio('Chuva', 'sfx', pool).ref.id, 't1');
    assert.equal(matchAudio('Trovão', 'music', pool).ref.id, 't2', 'sem playlist, cai na faixa');
    assert.deepEqual(matchAudio('Sino', 'sfx', pool), { ref: null, reason: 'ambiguous', count: 2 });
    assert.equal(matchAudio('Sino', 'music', pool).ref.id, 'p2');
    assert.deepEqual(matchAudio('Nada', 'music', pool), { ref: null, reason: 'missing' });
});

test('efeito sonoro casado vira nó de áudio com o caminho do arquivo', async () => {
    const text = rawPack(
        [{ id: 'H', name: 'Vila', parent: null, rooms: [room('a', { audio: { music: 'Chuva', sfx: ['Trovão', 'Nada'] } })] }],
        [],
        { defaults: { sceneMatch: 'create' } }
    );
    const pool = [
        { id: 'p1', name: 'Chuva', type: 'playlist' },
        { id: 'Playlist.x.PlaylistSound.y', name: 'Trovão', type: 'track' },
    ];
    const { deps, calls } = stubDeps({ audioPool: () => pool });
    const result = await runPackImport(text, deps, { open: false });
    assert.deepEqual(fails(result), [['E_AUDIO_NOT_FOUND', 'hives[0].rooms[0].audio.sfx[1]']]);
    const audio = calls.graphs[0].nodes.filter((node) => node.type === 'audio');
    assert.deepEqual(audio.map((node) => [node.data.audioRole, node.data.audioType, node.data.audioId]), [
        ['music', 'playlist', 'p1'],
        ['sfx', 'track', 'Playlist.x.PlaylistSound.y'],
    ]);
});

test('buildScenePayload: v14 põe o fundo na Level inicial; v13 em background; medida inválida sai', () => {
    assert.deepEqual(buildScenePayload({ name: 'A', src: 'a.webp', width: 1999.6, height: 1000 }, { v14: true }), {
        name: 'A',
        active: false,
        navigation: false,
        width: 2000,
        height: 1000,
        levels: [{ _id: 'defaultLevel0000', name: 'Level', background: { src: 'a.webp' } }],
        initialLevel: 'defaultLevel0000',
    });
    assert.deepEqual(buildScenePayload({ name: 'A', src: 'a.webp', width: 0, height: 900 }, { v14: false }), {
        name: 'A',
        active: false,
        navigation: false,
        background: { src: 'a.webp' },
    });
    const custom = buildScenePayload({ name: 'A', src: 'a.webp' }, { v14: true, levelId: 'lvl0000000000001', levelName: 'Nível' });
    assert.equal(custom.initialLevel, 'lvl0000000000001');
    assert.equal(custom.levels[0].name, 'Nível');
});

test('buildReportJournalData, rootGraphOf e withTimeout', async () => {
    const report = buildReport({ packName: 'P', startedAt: AT });
    const data = buildReportJournalData(report, { format: 1, none: 0 });
    assert.equal(data.name, report.name);
    assert.deepEqual(data.flags, { 'lumenn-frame': { packReport: true } });
    assert.deepEqual(data.pages.map((page) => page.sort), [100000, 200000, 300000, 400000]);

    const graphs = [
        { id: 'child', nodes: [] },
        { id: 'root', nodes: [{ type: 'hive-ref', data: { graphId: 'child' } }] },
    ];
    assert.equal(rootGraphOf(graphs), 'root');
    assert.equal(rootGraphOf([]), null);
    assert.equal(rootGraphOf(null), null);

    await assert.rejects(withTimeout(() => new Promise(() => {}), 20), PackTimeoutError);
    await assert.rejects(
        withTimeout(() => {
            throw new Error('síncrono');
        }, 20),
        /síncrono/
    );
    assert.equal(await withTimeout(() => 7, 20), 7);
});

test('LF-QA-01/02: verifyGraphs falha em divergência; showReport evita Journal compartilhado; splitPrivateNotes isola notas GM', async () => {
    const text = rawPack([{ id: 'H', name: 'Yusung', parent: null, rooms: [room('a', { gmNote: 'SEGREDO_QA_MARKER' })] }]);

    const badVerify = stubDeps({ verifyGraphs: () => false });
    const failRes = await runPackImport(text, badVerify.deps, { open: false });
    assert.equal(failRes.written, false);
    assert.deepEqual(fails(failRes), [['E_WRITE_FAILED', '']]);
    assert.equal(failRes.created.length, 1);

    let shown = null;
    const gmOnly = stubDeps({
        createJournal: null,
        showReport: (report) => {
            shown = report;
        },
    });
    const okRes = await runPackImport(text, gmOnly.deps, { open: true });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.journalId, null);
    assert.equal(gmOnly.calls.journals.length, 0);
    assert.equal(shown.pages.length, 4);

    const { graphs: redacted, privateNotes } = splitPrivateNotes(gmOnly.calls.graphs);
    const noteNode = redacted[0].nodes.find((n) => n.type === 'note');
    assert.equal(noteNode.data.body, '');
    assert.equal(noteNode.data.title, 'Nota GM');
    assert.equal(noteNode.data.privateStored, true);
    assert.match(privateNotes[noteNode.id].body, /SEGREDO_QA_MARKER/);

    const safe = buildSafeReportSummary(shown, okRes.issues);
    assert.deepEqual(Object.keys(safe).sort(), ['codes', 'created', 'failures', 'warnings']);
    assert.equal(JSON.stringify(safe).includes('Yusung'), false);
    assert.equal(JSON.stringify(safe).includes('SEGREDO_QA_MARKER'), false);
});
