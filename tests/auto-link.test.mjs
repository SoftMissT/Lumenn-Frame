import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAutoLink } from '../scripts/auto-link.mjs';
import { buildAddressIndex, listDestinations, planJump } from '../scripts/neural-address.mjs';

// Vale (raiz) com Praça, Mercado e as mini Hives Torre (Hall, Topo) e Poço (Fundo).
const graphs = () => [
    {
        id: 'vale',
        nodes: [
            { id: 'praca', type: 'scene' },
            { id: 'mercado', type: 'scene' },
            { id: 'ref-torre', type: 'hive-ref', data: { graphId: 'torre' } },
            { id: 'ref-poco', type: 'hive-ref', data: { graphId: 'poco' } },
        ],
        edges: [{ id: 'e1', type: 'flow', from: 'praca', to: 'mercado' }],
    },
    {
        id: 'torre',
        isHive: true,
        hive: { ports: [{ id: 'p-hall', direction: 'entry', nodeId: 'hall' }] },
        nodes: [
            { id: 'hall', type: 'scene' },
            { id: 'topo', type: 'scene' },
            { id: 'ref-sotao', type: 'hive-ref', data: { graphId: 'sotao' } },
        ],
        edges: [],
    },
    { id: 'poco', isHive: true, hive: { ports: [] }, nodes: [{ id: 'fundo', type: 'scene' }], edges: [] },
    { id: 'sotao', isHive: true, nodes: [{ id: 'bau', type: 'scene' }], edges: [] },
    { id: 'outra', nodes: [{ id: 'x', type: 'scene' }], edges: [] },
];

test('mesmo grafo sem ligação: cria entre os dois nós', () => {
    const plan = planAutoLink(graphs(), { graphId: 'vale', nodeId: 'mercado' }, { graphId: 'vale', nodeId: 'ref-poco' });
    assert.deepEqual(plan, { status: 'create', graphId: 'vale', from: 'mercado', to: 'ref-poco', entry: null });
});

test('ligação existente (nos dois sentidos) não é recriada', () => {
    const plan = planAutoLink(graphs(), { graphId: 'vale', nodeId: 'mercado' }, { graphId: 'vale', nodeId: 'praca' });
    assert.equal(plan.status, 'exists');
    assert.equal(plan.edge.id, 'e1');
});

test('raiz → sala da mini Hive: liga ao hive-ref e pede porta de entrada na sala', () => {
    const plan = planAutoLink(graphs(), { graphId: 'vale', nodeId: 'praca' }, { graphId: 'torre', nodeId: 'topo' });
    assert.deepEqual(plan, {
        status: 'create',
        graphId: 'vale',
        from: 'praca',
        to: 'ref-torre',
        entry: { hiveId: 'torre', nodeId: 'topo', portId: null },
    });
});

test('destino na sala da porta padrão: sem porta extra', () => {
    const plan = planAutoLink(graphs(), { graphId: 'vale', nodeId: 'praca' }, { graphId: 'torre', nodeId: 'hall' });
    assert.equal(plan.status, 'create');
    assert.equal(plan.entry, null);
});

test('mini Hive → mini Hive irmã: liga os dois hive-ref no pai', () => {
    const plan = planAutoLink(graphs(), { graphId: 'torre', nodeId: 'topo' }, { graphId: 'poco', nodeId: 'fundo' });
    assert.equal(plan.graphId, 'vale');
    assert.equal(plan.from, 'ref-torre');
    assert.equal(plan.to, 'ref-poco');
    assert.deepEqual(plan.entry, { hiveId: 'poco', nodeId: 'fundo', portId: null });
});

test('neto (2 níveis abaixo): liga ao hive-ref do ancestral, sem porta', () => {
    const plan = planAutoLink(graphs(), { graphId: 'vale', nodeId: 'praca' }, { graphId: 'sotao', nodeId: 'bau' });
    assert.equal(plan.status, 'create');
    assert.equal(plan.to, 'ref-torre');
    assert.equal(plan.entry, null);
});

test('dentro da mini Hive para o próprio hive-ref: mesmo nó, nada a criar', () => {
    const plan = planAutoLink(graphs(), { graphId: 'torre', nodeId: 'hall' }, { graphId: 'vale', nodeId: 'ref-torre' });
    assert.deepEqual(plan, { status: 'none', reason: 'same-node' });
});

test('raízes sem parentesco: pede um portal na raiz de origem', () => {
    const plan = planAutoLink(graphs(), { graphId: 'vale', nodeId: 'praca' }, { graphId: 'outra', nodeId: 'x' });
    assert.deepEqual(plan, {
        status: 'create-portal',
        graphId: 'vale',
        from: 'praca',
        portalId: null,
        target: { graphId: 'outra', nodeId: 'x' },
    });
});

// Vale já tem o portal p1 → Outra/x, ligado à Praça.
const withPortal = () => {
    const gs = graphs();
    gs[0].nodes.push({ id: 'p1', type: 'portal', data: { graphId: 'outra', nodeId: 'x' } });
    gs[0].edges.push({ id: 'ep', type: 'flow', from: 'praca', to: 'p1' });
    return gs;
};

test('portal existente: ida e volta reaproveitam a mesma aresta', () => {
    const ida = planAutoLink(withPortal(), { graphId: 'vale', nodeId: 'praca' }, { graphId: 'outra', nodeId: 'x' });
    const volta = planAutoLink(withPortal(), { graphId: 'outra', nodeId: 'x' }, { graphId: 'vale', nodeId: 'praca' });
    assert.equal(ida.status, 'exists');
    assert.equal(ida.edge.id, 'ep');
    assert.equal(volta.status, 'exists');
    assert.equal(volta.edge.id, 'ep');
});

test('outra sala para o mesmo destino: reusa o nó portal, cria só a aresta', () => {
    const plan = planAutoLink(withPortal(), { graphId: 'vale', nodeId: 'mercado' }, { graphId: 'outra', nodeId: 'x' });
    assert.equal(plan.status, 'create-portal');
    assert.equal(plan.portalId, 'p1');
    assert.equal(plan.from, 'mercado');
});

test('origem dentro de mini Hive: o portal liga ao hive-ref na raiz', () => {
    const plan = planAutoLink(graphs(), { graphId: 'torre', nodeId: 'topo' }, { graphId: 'outra', nodeId: 'x' });
    assert.equal(plan.status, 'create-portal');
    assert.equal(plan.graphId, 'vale');
    assert.equal(plan.from, 'ref-torre');
});

test('destino inexistente: nenhum portal', () => {
    const plan = planAutoLink(graphs(), { graphId: 'vale', nodeId: 'praca' }, { graphId: 'sumiu', nodeId: 'x' });
    assert.equal(plan.status, 'none');
});

test('clicar no portal salta para a sala que ele aponta', () => {
    const plan = planJump(withPortal(), 'vale', 'p1');
    assert.equal(plan.status, 'found');
    assert.equal(plan.graphId, 'outra');
    assert.equal(plan.nodeId, 'x');
    assert.equal(plan.portalId, 'p1');
});

test('portal apontando para portal não é seguido', () => {
    const gs = withPortal();
    gs[4].nodes.push({ id: 'p2', type: 'portal', data: { graphId: 'vale', nodeId: 'p1' } });
    gs[0].nodes.find((n) => n.id === 'p1').data.nodeId = 'p2';
    assert.equal(planJump(gs, 'vale', 'p1').status, 'not-found');
});

test('Destinos não lista portais', () => {
    const listed = listDestinations(buildAddressIndex(withPortal()));
    assert.ok(!listed.some((entry) => entry.id === 'p1'));
    assert.ok(listed.some((entry) => entry.id === 'x'));
});

test('porta de entrada existente na sala é reaproveitada', () => {
    const gs = graphs();
    gs[1].hive.ports.push({ id: 'p-topo', direction: 'entry', nodeId: 'topo' });
    const plan = planAutoLink(gs, { graphId: 'vale', nodeId: 'praca' }, { graphId: 'torre', nodeId: 'topo' });
    assert.deepEqual(plan.entry, { hiveId: 'torre', nodeId: 'topo', portId: 'p-topo' });
});

test('ciclo de hive-ref não trava', () => {
    const gs = [
        { id: 'a', nodes: [{ id: 'ra', type: 'hive-ref', data: { graphId: 'b' } }, { id: 'n1', type: 'scene' }], edges: [] },
        { id: 'b', nodes: [{ id: 'rb', type: 'hive-ref', data: { graphId: 'a' } }, { id: 'n2', type: 'scene' }], edges: [] },
    ];
    const plan = planAutoLink(gs, { graphId: 'a', nodeId: 'n1' }, { graphId: 'b', nodeId: 'n2' });
    assert.ok(['create', 'none'].includes(plan.status));
});
