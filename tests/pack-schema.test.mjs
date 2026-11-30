import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePack, parsePackText, ISSUE_CODES, usesSceneDirection } from '../scripts/pack-schema.mjs';

const base = (extra = {}) => ({
    format: 'lumenn-frame-pack',
    schemaVersion: 1,
    name: 'Pacote',
    hives: [{ id: 'h', name: 'Raiz', parent: null, rooms: [{ id: 'r1', name: 'Praça', image: 'a.webp' }] }],
    links: [],
    ...extra,
});
const codes = (issues) => issues.map((issue) => issue.code);
const find = (issues, code) => issues.filter((issue) => issue.code === code);

test('JSON ilegível nunca lança: E_JSON_INVALID com linha e coluna', () => {
    const { pack, issues } = validatePack('{\n  "format": "x",\n  hives: []\n}');
    assert.equal(pack, null);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].code, 'E_JSON_INVALID');
    assert.equal(issues[0].level, 'fail');
    assert.equal(issues[0].line, 3);
    assert.equal(issues[0].column, 3);
    assert.match(issues[0].message, /linha 3, coluna 3/);
});

test('JSON truncado aponta o fim do texto; BOM é ignorado', () => {
    const cut = validatePack('﻿{\n"a":');
    assert.equal(cut.pack, null);
    assert.deepEqual([cut.issues[0].code, cut.issues[0].line, cut.issues[0].column], ['E_JSON_INVALID', 2, 5]);
    const ok = validatePack(`﻿${JSON.stringify(base())}`);
    assert.ok(ok.pack);
    assert.deepEqual(ok.issues, []);
});

test('entrada que não é objeto JSON vira E_JSON_INVALID, sem lançar', () => {
    for (const raw of ['', '   ', '[]', '42', 'null', 7, null, undefined, ['x']]) {
        const { pack, issues } = validatePack(raw);
        assert.equal(pack, null, String(raw));
        assert.deepEqual(codes(issues), ['E_JSON_INVALID'], String(raw));
    }
    assert.equal(parsePackText(12).ok, false);
});

test('cabeçalho errado (format/schemaVersion) recusa o pacote inteiro', () => {
    const wrongFormat = validatePack(base({ format: 'lumenn-hive' }));
    assert.equal(wrongFormat.pack, null);
    assert.deepEqual([wrongFormat.issues[0].code, wrongFormat.issues[0].path], ['E_FIELD_REQUIRED', 'format']);
    const wrongVersion = validatePack(base({ schemaVersion: 2 }));
    assert.equal(wrongVersion.pack, null);
    assert.equal(wrongVersion.issues[0].path, 'schemaVersion');
});

test('pacote mínimo sai normalizado com padrões e caminho de cada item', () => {
    const { pack, issues } = validatePack(base({ links: undefined }));
    assert.deepEqual(issues, []);
    assert.deepEqual(pack.defaults, {
        transition: { type: null, duration: null },
        visitable: false,
        sceneMatch: 'reuse',
    });
    const [room] = pack.hives[0].rooms;
    assert.equal(pack.hives[0].path, 'hives[0]');
    assert.equal(room.path, 'hives[0].rooms[0]');
    assert.equal(room.hiveId, 'h');
    assert.equal(room.visitable, false);
    assert.equal(room.intro, false);
    assert.deepEqual(room.audio, { music: null, sfx: [] });
    assert.deepEqual([room.palette, room.rules, room.portraits], [[], [], []]);
    assert.deepEqual(pack.links, []);
});

test('chaves com _ são comentários e somem do pacote normalizado', () => {
    const raw = base({ _doc: 'nota', defaults: { _x: 1, visitable: true } });
    raw.hives[0]._nota = 'x';
    raw.hives[0].rooms[0]._dica = 'y';
    raw.hives[0].rooms[0].audio = { music: 'Tema', _sfxDoc: 'z' };
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(issues, []);
    assert.equal(JSON.stringify(pack).includes('"_'), false);
    assert.equal(pack.defaults.visitable, true);
    assert.equal(pack.hives[0].rooms[0].visitable, true, 'defaults.visitable vale para a sala');
    assert.equal(pack.hives[0].rooms[0].audio.music, 'Tema');
});

test('campos obrigatórios: item sem id/name sai do plano e o resto segue', () => {
    const raw = base();
    raw.hives.push({ name: 'Sem id', rooms: [] }, 'texto');
    raw.hives[0].rooms.push({ id: 'r2' }, { id: 'r3', name: 'Sem imagem' });
    raw.links = [{ id: 'l1', from: 'r1' }, { id: 'l2', from: 'r1', to: 'r1' }];
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(
        issues.map((issue) => [issue.code, issue.path]),
        [
            ['E_FIELD_REQUIRED', 'hives[0].rooms[1].name'],
            ['E_FIELD_REQUIRED', 'hives[0].rooms[2].image'],
            ['E_FIELD_REQUIRED', 'hives[1].id'],
            ['E_FIELD_REQUIRED', 'hives[2]'],
            ['E_FIELD_REQUIRED', 'links[0].to'],
            ['E_FIELD_REQUIRED', 'links[1].to'],
        ]
    );
    // Sala sem imagem nem sceneName fica (vira nó pendente); a sem nome sai.
    assert.deepEqual(pack.hives[0].rooms.map((room) => [room.id, room.image]), [['r1', 'a.webp'], ['r3', null]]);
    assert.equal(pack.links.length, 0);
});

test('pacote sem Hives é falha, mas não lança', () => {
    const { pack, issues } = validatePack(base({ hives: [] }));
    assert.deepEqual(codes(issues), ['E_FIELD_REQUIRED']);
    assert.deepEqual(pack.hives, []);
});

test('image aceita caminho ou compêndio; formato ruim vira pendente com E_FIELD_REQUIRED', () => {
    const raw = base();
    raw.hives[0].rooms.push(
        { id: 'r2', name: 'Compêndio', image: { pack: 'world.cenas', entry: 'Porto' } },
        { id: 'r3', name: 'Ruim', image: { pack: 'world.cenas' } },
        { id: 'r4', name: 'Por nome', sceneName: 'Taverna' }
    );
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(issues.map((issue) => [issue.code, issue.path]), [['E_FIELD_REQUIRED', 'hives[0].rooms[2].image']]);
    const rooms = Object.fromEntries(pack.hives[0].rooms.map((room) => [room.id, room]));
    assert.deepEqual(rooms.r2.image, { pack: 'world.cenas', entry: 'Porto' });
    assert.equal(rooms.r3.image, null);
    assert.deepEqual([rooms.r4.image, rooms.r4.sceneName], [null, 'Taverna']);
});

test('id duplicado no arquivo inteiro: o primeiro vale, o repetido sai', () => {
    const raw = base();
    raw.hives[0].rooms.push({ id: 'r1', name: 'Repetida', image: 'b.webp', palette: ['ruim'] });
    raw.hives.push({ id: 'r1', name: 'Hive com id de sala', parent: null, rooms: [] });
    raw.links = [
        { id: 'l1', from: 'r1', to: 'h' },
        { id: 'l1', from: 'h', to: 'r1' },
    ];
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(
        find(issues, 'E_ID_DUPLICATE').map((issue) => issue.path),
        ['hives[0].rooms[1].id', 'hives[1].id', 'links[1].id']
    );
    // A repetida sai antes de validar os campos: nenhum aviso da paleta dela.
    assert.equal(find(issues, 'W_FIELD_INVALID').length, 0);
    assert.deepEqual(pack.hives[0].rooms.map((room) => room.name), ['Praça']);
    assert.equal(pack.hives.length, 1);
    assert.deepEqual(pack.links.map((link) => link.id), ['l1']);
});

test('ids numéricos viram texto', () => {
    const raw = base();
    raw.hives[0].rooms.push({ id: 2, name: 'Dois', image: 'b.webp' });
    raw.links = [{ id: 9, from: 'r1', to: 2 }];
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(issues, []);
    assert.equal(pack.hives[0].rooms[1].id, '2');
    assert.deepEqual([pack.links[0].id, pack.links[0].to], ['9', '2']);
});

test('parent inexistente: a Hive e as filhas dela saem em cascata', () => {
    const raw = base();
    raw.hives.push(
        { id: 'a', name: 'Órfã', parent: 'fantasma', rooms: [{ id: 'ra', name: 'A', image: 'a.webp' }] },
        { id: 'b', name: 'Neta', parent: 'a', rooms: [] },
        { id: 'c', name: 'Filha boa', parent: 'h', rooms: [] }
    );
    raw.links = [{ id: 'l1', from: 'r1', to: 'ra' }];
    const { pack, issues } = validatePack(raw);
    const missing = find(issues, 'E_PARENT_MISSING');
    assert.deepEqual(missing.map((issue) => issue.path), ['hives[1].parent', 'hives[2].parent']);
    assert.match(missing[0].message, /não existe/);
    assert.match(missing[0].message, /1 sala/);
    assert.match(missing[1].message, /descartada/);
    assert.deepEqual(pack.hives.map((hive) => hive.id), ['h', 'c']);
    // A ligação para a sala da Hive descartada também sai, com o motivo próprio.
    assert.deepEqual(
        find(issues, 'E_LINK_TARGET_MISSING').map((issue) => issue.path),
        ['links[0].to']
    );
});

test('ciclo de Hives (inclusive pai de si mesma) usa detectHiveCycles e não derruba as outras', () => {
    const raw = base();
    raw.hives.push(
        { id: 'x', name: 'X', parent: 'y', rooms: [] },
        { id: 'y', name: 'Y', parent: 'x', rooms: [] },
        { id: 'z', name: 'Z', parent: 'z', rooms: [] },
        { id: 'w', name: 'Filha de X', parent: 'x', rooms: [] }
    );
    const { pack, issues } = validatePack(raw);
    const cycle = find(issues, 'E_HIVE_CYCLE');
    assert.deepEqual(cycle.map((issue) => issue.path).sort(), ['hives[1].parent', 'hives[2].parent', 'hives[3].parent']);
    assert.match(cycle.find((issue) => issue.path === 'hives[3].parent').message, /z → z/);
    assert.deepEqual(find(issues, 'E_PARENT_MISSING').map((issue) => issue.path), ['hives[4].parent']);
    assert.deepEqual(pack.hives.map((hive) => hive.id), ['h']);
});

test('ligação com ponta inexistente sai com E_LINK_TARGET_MISSING; as outras ficam', () => {
    const raw = base();
    raw.hives[0].rooms.push({ id: 'r2', name: 'Rua', image: 'b.webp' });
    raw.links = [
        { id: 'l1', from: 'r1', to: 'r2' },
        { id: 'l2', from: 'nada', to: 'r2' },
        { id: 'l3', from: 'r1', to: 'h' },
    ];
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(issues.map((issue) => [issue.code, issue.path]), [['E_LINK_TARGET_MISSING', 'links[1].from']]);
    assert.deepEqual(pack.links.map((link) => link.id), ['l1', 'l3']);
});

test('ligação normalizada: oneWay, transição em segundos, motivo e condição', () => {
    const raw = base();
    raw.hives[0].rooms.push({ id: 'r2', name: 'Rua', image: 'b.webp' });
    raw.links = [
        {
            id: 'l1',
            from: 'r1',
            to: 'r2',
            oneWay: true,
            transition: { type: 'film:iris', duration: 1.5, reason: 'o medo fecha o olhar' },
            condition: 'só se abrirem o portão',
        },
        { id: 'l2', from: 'r2', to: 'r1', oneWay: 'sim', transition: { duration: -2 } },
    ];
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(pack.links[0], {
        id: 'l1',
        from: 'r1',
        to: 'r2',
        path: 'links[0]',
        oneWay: true,
        transition: { type: 'film:iris', duration: 1.5, reason: 'o medo fecha o olhar' },
        condition: 'só se abrirem o portão',
    });
    assert.deepEqual([pack.links[1].oneWay, pack.links[1].transition.duration], [false, null]);
    assert.deepEqual(
        issues.map((issue) => [issue.code, issue.path]),
        [
            ['W_FIELD_INVALID', 'links[1].oneWay'],
            ['W_FIELD_INVALID', 'links[1].transition.duration'],
        ]
    );
});

test('defaults inválidos caem no padrão com aviso', () => {
    const { pack, issues } = validatePack(
        base({ defaults: { transition: { type: 'fade', duration: 'rápido' }, visitable: 'não', sceneMatch: 'talvez' } })
    );
    assert.deepEqual(pack.defaults, { transition: { type: 'fade', duration: null }, visitable: false, sceneMatch: 'reuse' });
    assert.deepEqual(
        issues.map((issue) => issue.path).sort(),
        ['defaults.sceneMatch', 'defaults.transition.duration', 'defaults.visitable']
    );
    assert.ok(issues.every((issue) => issue.level === 'warn'));
});

test('nome do pacote ausente usa um padrão com aviso', () => {
    const { pack, issues } = validatePack(base({ name: '  ' }));
    assert.equal(pack.name, 'Pacote importado');
    assert.deepEqual(issues.map((issue) => [issue.code, issue.path]), [['W_FIELD_INVALID', 'name']]);
});

test('mais de uma intro na mesma Hive: vale a primeira', () => {
    const raw = base();
    raw.hives[0].rooms[0].intro = true;
    raw.hives[0].rooms.push({ id: 'r2', name: 'Rua', image: 'b.webp', intro: true });
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(issues.map((issue) => [issue.code, issue.path]), [['W_INTRO_MULTIPLE', 'hives[0].rooms[1].intro']]);
    assert.deepEqual(pack.hives[0].rooms.map((room) => room.intro), [true, false]);
});

test('nome de Hive repetido no arquivo é aviso; as duas ficam', () => {
    const raw = base();
    raw.hives.push({ id: 'h2', name: ' raiz ', parent: null, rooms: [] });
    const { pack, issues } = validatePack(raw);
    assert.deepEqual(issues.map((issue) => [issue.code, issue.path]), [['W_HIVE_NAME_REPEATED', 'hives[1].name']]);
    assert.equal(pack.hives.length, 2);
});

test('Direção de cena: campos normalizados (paleta até 3 #hex, enums, listas)', () => {
    const raw = base();
    Object.assign(raw.hives[0].rooms[0], {
        narration: 'A névoa cobre a praça.',
        tryHint: 'Vocês podem tentar seguir o sino.',
        beat: { emotion: 'inquietação', pace: 'slow' },
        shot: { scale: 'wide', focus: 'o sino rachado' },
        palette: ['#ABC', '#102030', 'azul', '#FFF', '#000000'],
        motif: 'sino',
        time: 'flashback',
        offscreen: 'o culto se reúne no porão',
        rules: ['A névoa não deixa mentir', 7],
        portraits: 'npcs/velha.webp',
        ref: { local: 'L-PRACA', scene: 'C-01', beat: 'B-03' },
    });
    const { pack, issues } = validatePack(raw);
    const [room] = pack.hives[0].rooms;
    assert.deepEqual(room.palette, ['#aabbcc', '#102030', '#ffffff']);
    assert.deepEqual(room.beat, { emotion: 'inquietação', pace: 'slow' });
    assert.deepEqual(room.shot, { scale: 'wide', focus: 'o sino rachado' });
    assert.deepEqual([room.time, room.motif, room.offscreen], ['flashback', 'sino', 'o culto se reúne no porão']);
    assert.deepEqual(room.rules, ['A névoa não deixa mentir']);
    assert.deepEqual(room.portraits, ['npcs/velha.webp']);
    assert.deepEqual(room.ref, { local: 'L-PRACA', scene: 'C-01', beat: 'B-03' });
    assert.deepEqual(
        issues.map((issue) => issue.path),
        ['hives[0].rooms[0].palette[2]', 'hives[0].rooms[0].palette[4]', 'hives[0].rooms[0].rules[1]']
    );
    assert.ok(issues.every((issue) => issue.code === 'W_FIELD_INVALID'));
});

test('enum fora da lista é ignorado com aviso (pace, scale, time)', () => {
    const raw = base();
    Object.assign(raw.hives[0].rooms[0], {
        beat: { emotion: 'raiva', pace: 'turbo' },
        shot: { scale: 'drone' },
        time: 'ontem',
    });
    const { pack, issues } = validatePack(raw);
    const [room] = pack.hives[0].rooms;
    assert.deepEqual(room.beat, { emotion: 'raiva', pace: null });
    assert.equal(room.shot, null);
    assert.equal(room.time, null);
    assert.deepEqual(
        issues.map((issue) => issue.path),
        ['hives[0].rooms[0].beat.pace', 'hives[0].rooms[0].shot.scale', 'hives[0].rooms[0].time']
    );
});

test('W_NO_EMOTION: direção de cena sem beat.emotion avisa; com emoção ou sem direção não', () => {
    const raw = base();
    raw.hives[0].rooms.push(
        { id: 'r2', name: 'Sem emoção', image: 'b.webp', beat: { pace: 'fast' }, motif: 'faca' },
        { id: 'r3', name: 'Com emoção', image: 'c.webp', beat: { emotion: 'alívio', pace: 'slow' } },
        { id: 'r4', name: 'Só nota', image: 'd.webp', gmNote: 'nota simples' }
    );
    const { issues } = validatePack(raw);
    assert.deepEqual(issues.map((issue) => [issue.code, issue.path]), [['W_NO_EMOTION', 'hives[0].rooms[1].beat.emotion']]);
    assert.equal(issues[0].level, 'warn');
    assert.equal(usesSceneDirection({ gmNote: 'x', fallback: 'y' }), false);
    assert.equal(usesSceneDirection({ portraits: ['a.webp'] }), true);
});

test('W_RULE_CONFLICT: mesmo ref.local com leis diferentes; mesmas leis em outra ordem não', () => {
    const raw = base();
    const room = (id, local, rules) => ({
        id,
        name: id,
        image: `${id}.webp`,
        beat: { emotion: 'calma' },
        ref: { local },
        rules,
    });
    raw.hives[0].rooms.push(
        room('a', 'L1', ['Sem magia', 'Silêncio']),
        room('b', 'L1', ['silêncio', ' Sem magia ']),
        room('c', 'L1', ['Fogo proibido']),
        room('d', 'L2', ['Fogo proibido']),
        room('e', 'L1', [])
    );
    const { issues } = validatePack(raw);
    const conflicts = find(issues, 'W_RULE_CONFLICT');
    assert.deepEqual(conflicts.map((issue) => issue.path), ['hives[0].rooms[3].rules']);
    assert.match(conflicts[0].message, /"c" e "a"/);
    assert.match(conflicts[0].message, /L1/);
});

test('ISSUE_CODES cobre a taxonomia do blueprint e todo item tem level/code/path/message', () => {
    for (const code of [
        'E_JSON_INVALID',
        'E_FIELD_REQUIRED',
        'E_ID_DUPLICATE',
        'E_LINK_TARGET_MISSING',
        'E_PARENT_MISSING',
        'E_HIVE_CYCLE',
        'E_IMAGE_NOT_FOUND',
        'E_AUDIO_NOT_FOUND',
        'E_LINK_CROSS_LEVEL',
        'E_WRITE_FAILED',
    ])
        assert.equal(ISSUE_CODES[code], 'fail', code);
    for (const code of ['W_ONE_WAY', 'W_TRANSITION_UNKNOWN', 'W_SCENE_REUSED', 'W_HIVE_NAME_REPEATED', 'W_GM_NOTE', 'W_NO_EMOTION', 'W_RULE_CONFLICT'])
        assert.equal(ISSUE_CODES[code], 'warn', code);
    const raw = base();
    raw.hives.push({ id: 'q', name: 'Q', parent: 'q', rooms: [] });
    raw.links = [{ id: 'l', from: 'r1', to: 'zz' }];
    for (const issue of validatePack(raw).issues) {
        assert.deepEqual(Object.keys(issue).sort(), ['code', 'level', 'message', 'path']);
        assert.equal(issue.level, ISSUE_CODES[issue.code]);
        assert.ok(issue.message.length > 0);
    }
});

test('validatePack não altera o objeto recebido', () => {
    const raw = base({ _doc: 'x' });
    raw.hives[0].rooms[0].palette = ['#ABC'];
    const before = structuredClone(raw);
    validatePack(raw);
    assert.deepEqual(raw, before);
});
