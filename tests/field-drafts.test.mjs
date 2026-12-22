import test from 'node:test';
import assert from 'node:assert/strict';
import { FieldDrafts } from '../scripts/field-drafts.mjs';

/** Relógio de mentira: os temporizadores só disparam quando o teste manda. */
function setup(write) {
    const timers = new Map();
    let next = 0;
    const calls = [];
    const errors = [];
    const drafts = new FieldDrafts({
        write:
            write ??
            ((target, values) => {
                calls.push([target.id, Object.fromEntries(values)]);
            }),
        schedule: (fn) => {
            timers.set(++next, fn);
            return next;
        },
        cancel: (id) => timers.delete(id),
        onError: (error) => errors.push(error.message),
    });
    const tick = () => {
        const due = [...timers.values()];
        timers.clear();
        due.forEach((fn) => fn());
        return drafts.flush();
    };
    return { drafts, calls, errors, timers, tick };
}

const note = (id, graphId = 'g1') => ({ graphId, kind: 'node', id });

test('dois campos digitados em sequência rápida são gravados juntos', async () => {
    const { drafts, calls, tick } = setup();
    drafts.put(note('a'), 'data.title', 'Título');
    drafts.put(note('a'), 'data.body', 'Corpo');
    await tick();
    assert.deepEqual(calls, [['a', { 'data.title': 'Título', 'data.body': 'Corpo' }]]);
});

test('escrever em outra nota não cancela a primeira', async () => {
    const { drafts, calls, tick } = setup();
    drafts.put(note('a'), 'data.body', 'um');
    drafts.put(note('b'), 'data.body', 'dois');
    await tick();
    assert.deepEqual(calls, [
        ['a', { 'data.body': 'um' }],
        ['b', { 'data.body': 'dois' }],
    ]);
});

test('só o último valor de cada campo é gravado, uma vez', async () => {
    const { drafts, calls, timers, tick } = setup();
    for (const value of ['o', 'ol', 'olá']) drafts.put(note('a'), 'data.body', value);
    assert.equal(timers.size, 1);
    await tick();
    await tick();
    assert.deepEqual(calls, [['a', { 'data.body': 'olá' }]]);
});

test('o mesmo id em grafos diferentes não se mistura', async () => {
    const seen = [];
    const { drafts, tick } = setup((target, values) => {
        seen.push([target.graphId, values.get('data.body')]);
    });
    drafts.put(note('a', 'g1'), 'data.body', 'um');
    drafts.put(note('a', 'g2'), 'data.body', 'dois');
    await tick();
    assert.deepEqual(seen, [
        ['g1', 'um'],
        ['g2', 'dois'],
    ]);
});

test('get mostra o rascunho até ele ser entregue para gravar', async () => {
    const { drafts, timers } = setup();
    assert.equal(drafts.get(note('a'), 'data.body'), undefined);
    drafts.put(note('a'), 'data.body', '');
    assert.equal(drafts.get(note('a'), 'data.body'), '');
    await drafts.flush();
    assert.equal(drafts.get(note('a'), 'data.body'), undefined);
    assert.equal(timers.size, 0);
});

test('as gravações saem em fila e um erro não trava as próximas', async () => {
    const log = [];
    const { drafts, errors } = setup(async (target) => {
        log.push(`início ${target.id}`);
        await new Promise((resolve) => setImmediate(resolve));
        if (target.id === 'a') throw new Error('falhou');
        log.push(`fim ${target.id}`);
    });
    drafts.put(note('a'), 'data.body', '1');
    drafts.put(note('b'), 'data.body', '2');
    drafts.put(note('c'), 'data.body', '3');
    await drafts.flush();
    assert.deepEqual(log, ['início a', 'início b', 'fim b', 'início c', 'fim c']);
    assert.deepEqual(errors, ['falhou']);
});
