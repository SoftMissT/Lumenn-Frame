import test from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeEdgeColor,
    parallelLanes,
    pickSides,
    routeEdgeCurve,
    sideAnchor,
} from '../scripts/edge-routing.mjs';

const card = (x, y, width = 200, height = 100) => ({ x, y, width, height });

test('cor da ligação: aceita hex válido, normaliza e recusa lixo', () => {
    assert.equal(normalizeEdgeColor('#FFAA00'), '#ffaa00');
    assert.equal(normalizeEdgeColor('  #fa0 '), '#ffaa00');
    for (const bad of ['red', '#12', '#gggggg', '', null, undefined, 42, 'url(#x)'])
        assert.equal(normalizeEdgeColor(bad), null);
});

test('lados: card à direita liga direita→esquerda; à esquerda, o inverso', () => {
    assert.deepEqual(pickSides(card(0, 0), card(400, 10)), { fromSide: 'right', toSide: 'left' });
    assert.deepEqual(pickSides(card(400, 0), card(0, 10)), { fromSide: 'left', toSide: 'right' });
});

test('lados: card empilhado liga por baixo/cima, em vez de cruzar o card', () => {
    assert.deepEqual(pickSides(card(0, 0), card(20, 300)), { fromSide: 'bottom', toSide: 'top' });
    assert.deepEqual(pickSides(card(0, 300), card(20, 0)), { fromSide: 'top', toSide: 'bottom' });
});

test('âncora com faixa não sai do card', () => {
    const r = card(0, 0, 200, 100);
    const p = sideAnchor(r, 'right', 9999);
    assert.equal(p.x, 200);
    assert.ok(p.y <= 100 && p.y >= 0);
});

test('paralelas: A→B e B→A ganham faixas simétricas e distintas', () => {
    const lanes = parallelLanes([
        { id: 'e1', from: 'A', to: 'B' },
        { id: 'e2', from: 'B', to: 'A' },
        { id: 'solo', from: 'A', to: 'C' },
    ]);
    assert.equal(lanes.get('solo'), 0);
    assert.notEqual(lanes.get('e1'), lanes.get('e2'));
    assert.equal(lanes.get('e1') + lanes.get('e2'), 0);
});

test('rota: saída é perpendicular ao lado e a curva termina nas âncoras', () => {
    const r = routeEdgeCurve(card(0, 0), card(500, 40));
    assert.equal(r.fromSide, 'right');
    assert.equal(r.start.x, 200);
    assert.equal(r.end.x, 500);
    // Saída horizontal em y=50 (mesma altura da âncora) e chegada horizontal em y=90.
    assert.match(r.d, /^M 200 50 C [\d.]+ 50, [\d.]+ 90, 500 90$/);
    assert.ok(Number.isFinite(r.midX) && Number.isFinite(r.midY));
});

test('rota: A→B e B→A não desenham o mesmo caminho', () => {
    const a = card(0, 0);
    const b = card(500, 0);
    const lanes = parallelLanes([
        { id: 'e1', from: 'A', to: 'B' },
        { id: 'e2', from: 'B', to: 'A' },
    ]);
    const ab = routeEdgeCurve(a, b, { lane: lanes.get('e1') });
    const ba = routeEdgeCurve(b, a, { lane: lanes.get('e2') });
    assert.notEqual(ab.start.y, ba.end.y);
});
