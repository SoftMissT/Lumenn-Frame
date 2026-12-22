import test from 'node:test';
import assert from 'node:assert/strict';

/** Mesa simulada: cada cliente tem o seu canvas; o socket respeita `recipients`, como o servidor. */
class Application {}
globalThis.foundry = {
    applications: { api: { ApplicationV2: Application, HandlebarsApplicationMixin: (Base) => Base } },
    utils: { escapeHTML: String },
};
const notes = [];
globalThis.ui = {
    notifications: Object.fromEntries(
        ['info', 'warn', 'error'].map((kind) => [kind, (text) => notes.push([kind, text])])
    ),
};
globalThis.document = {
    getElementById: () => null,
    createElement: () => ({
        querySelector: () => ({ addEventListener() {} }),
        remove() {},
    }),
    body: { appendChild() {} },
};
globalThis.canvas = { loading: false };

const users = new Map(
    [
        { id: 'gm', name: 'Mestre', isGM: true, active: true },
        { id: 'ana', name: 'Ana', isGM: false, active: true },
        { id: 'bia', name: 'Bia', isGM: false, active: true },
        { id: 'caio', name: 'Caio', isGM: false, active: false },
    ].map((user) => [user.id, user])
);
const viewing = { gm: 'praca', ana: 'praca', bia: 'praca' };
const visionSeen = {};
const makeScene = (id, { active = false, tokens = [] } = {}) => ({
    id,
    name: id,
    navName: '',
    active,
    tokens,
    tokenVision: true,
    updateSource(changes) {
        Object.assign(this, changes);
    },
    async view() {
        if (canvas.loading) return;
        visionSeen[game.user.id] = this.tokenVision;
        viewing[game.user.id] = id;
    },
});
const sentry = {
    hidden: false,
    sight: { enabled: true },
    actor: { testUserPermission: (user) => user.id === 'bia' },
};
const scenes = new Map([
    ['praca', makeScene('praca', { active: true })],
    ['cripta', makeScene('cripta', { tokens: [sentry] })],
    ['torre', makeScene('torre')],
]);
Object.defineProperties(scenes, {
    active: { get: () => scenes.get('praca') },
    viewed: { get: () => scenes.get(viewing[game.user.id]) },
});
const wire = [];
globalThis.game = {
    user: users.get('gm'),
    users,
    scenes,
    i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}` },
    socket: { emit: (channel, payload, options) => wire.push({ payload, options }) },
};
const { handleVisitMessage, sendPlayerTo } = await import('../scripts/visit-ui.mjs');
const { LumennCompat } = await import('../scripts/foundry-compat.mjs');

const as = (id) => (game.user = users.get(id));
/** Entrega TUDO a TODOS os clientes: a validação tem de bastar mesmo se `recipients` falhar. */
async function broadcast(senderId) {
    for (const { payload } of wire.splice(0))
        for (const id of ['gm', 'ana', 'bia']) {
            as(id);
            await handleVisitMessage(payload, senderId);
        }
}

test('enviar Ana para a cripta move só a Ana', async () => {
    as('gm');
    assert.equal(sendPlayerTo('ana', 'cripta'), true);
    assert.deepEqual(wire[0].options, { recipients: ['ana'] });
    await broadcast('gm');
    assert.deepEqual(viewing, { gm: 'praca', ana: 'cripta', bia: 'praca' });
    // Sem token na cena, a visão é desligada só no cliente dela: nada de tela preta.
    assert.equal(visionSeen.ana, false);
});

test('mandar para a cena da mesa traz a jogadora de volta e religa a visão', async () => {
    as('gm');
    sendPlayerTo('ana', 'praca');
    await broadcast('gm');
    assert.equal(viewing.ana, 'praca');
    assert.equal(scenes.get('cripta').tokenVision, true);
});

test('quem tem token com visão na cena chega com a visão normal', async () => {
    as('gm');
    sendPlayerTo('bia', 'cripta');
    await broadcast('gm');
    assert.equal(viewing.bia, 'cripta');
    assert.equal(visionSeen.bia, true);
    assert.equal(viewing.ana, 'praca');
});

test('um jogador não move outro, e o mestre não envia quem saiu nem outro mestre', async () => {
    const before = { ...viewing };
    as('bia');
    assert.equal(sendPlayerTo('ana', 'torre'), false);
    wire.push({ payload: { type: 'visit:send', targetUserId: 'ana', sceneId: 'torre' } });
    await broadcast('bia');
    as('gm');
    assert.equal(sendPlayerTo('caio', 'torre'), false);
    assert.equal(sendPlayerTo('gm', 'torre'), false);
    assert.equal(sendPlayerTo('ana', 'apagada'), false);
    assert.equal(wire.length, 0);
    assert.deepEqual(viewing, before);
});

test('envio que chega com o canvas carregando espera, em vez de se perder', async () => {
    as('gm');
    sendPlayerTo('ana', 'torre');
    const [{ payload }] = wire.splice(0);
    as('ana');
    canvas.loading = true;
    const arriving = handleVisitMessage(payload, 'gm');
    setTimeout(() => (canvas.loading = false), 50);
    await arriving;
    assert.equal(viewing.ana, 'torre');
});

test('canvas que nunca termina de carregar: avisa e não anuncia uma mudança que não houve', async (t) => {
    const { canvasIdle } = LumennCompat;
    t.after(() => {
        LumennCompat.canvasIdle = canvasIdle;
        canvas.loading = false;
    });
    LumennCompat.canvasIdle = () => canvasIdle.call(LumennCompat, { timeoutMs: 20, stepMs: 5 });
    as('gm');
    sendPlayerTo('ana', 'cripta');
    const [{ payload }] = wire.splice(0);
    as('ana');
    canvas.loading = true;
    notes.length = 0;
    await handleVisitMessage(payload, 'gm');
    assert.equal(viewing.ana, 'torre');
    assert.deepEqual(notes, [['warn', 'LUMENN_FRAME.Visit.SendStuck']]);
});
