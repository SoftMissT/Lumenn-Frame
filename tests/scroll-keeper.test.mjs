import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    edgePathReshapesInspector,
    fieldSelector,
    keepScroll,
    pendingDraft,
    readCaret,
    readScroll,
    redrawInPlace,
    STORYBOARD_SCROLLERS,
    writeCaret,
    writeScroll,
} from '../scripts/scroll-keeper.mjs';

/** DOM mínimo: só o que o módulo lê. */
const rootWith = (boxes) => ({ querySelector: (selector) => boxes[selector] ?? null });

test('a rolagem volta para a caixa nova depois da troca do DOM', () => {
    const boxes = { '.a': { scrollTop: 420, scrollLeft: 3 }, '.b': { scrollTop: 0, scrollLeft: 0 } };
    const root = rootWith(boxes);
    const result = keepScroll(root, ['.a', '.b', '.sumiu'], () => {
        boxes['.a'] = { scrollTop: 0, scrollLeft: 0 };
        return 'desenhado';
    });
    assert.equal(result, 'desenhado');
    assert.equal(boxes['.a'].scrollTop, 420);
    assert.equal(boxes['.a'].scrollLeft, 3);
    assert.equal(boxes['.b'].scrollTop, 0);
});

test('caixa que deixou de existir não quebra a restauração', () => {
    const saved = readScroll(rootWith({ '.a': { scrollTop: 9, scrollLeft: 0 } }), ['.a']);
    assert.doesNotThrow(() => writeScroll(rootWith({}), saved));
});

test('o Inspector faz parte das caixas preservadas pelo render do Foundry', () => {
    assert.ok(STORYBOARD_SCROLLERS.includes('.lf-inspector'));
});

test('só os ajustes que mudam os campos do Inspector pedem redesenho', () => {
    for (const path of ['transition.scene.type', 'transition.scene.video.src', 'exitPortId'])
        assert.equal(edgePathReshapesInspector(path), true, path);
    for (const path of ['transition.scene.duration', 'transition.audio.fadeOut', 'label'])
        assert.equal(edgePathReshapesInspector(path), false, path);
});

/** Campo de texto falso com foco. */
function textField({ key = 'transition.scene.duration', value = '', saved = '' } = {}) {
    const listeners = {};
    return {
        type: 'text',
        dataset: { insp: key },
        value,
        defaultValue: saved,
        selectionStart: 2,
        selectionEnd: 4,
        isConnected: true,
        focused: 0,
        caret: null,
        changes: 0,
        matches: () => true,
        focus() {
            this.focused++;
        },
        setSelectionRange(...range) {
            this.caret = range;
        },
        addEventListener: (type, fn) => (listeners[type] = fn),
        dispatchEvent() {
            this.changes++;
        },
        fire: (type) => listeners[type]?.(),
    };
}
function boxAround(field) {
    const box = {
        scrollTop: 300,
        scrollLeft: 0,
        current: field,
        ownerDocument: { activeElement: field },
        contains: (el) => el === box.current,
        querySelector: () => box.current,
    };
    return box;
}

test('redesenhar no lugar devolve rolagem, foco, cursor e o texto ainda não gravado', () => {
    const old = textField({ value: '12', saved: '1' });
    const next = textField({ value: '1', saved: '1' });
    const box = boxAround(old);
    redrawInPlace(rootWith({ '.box': box }), '.box', () => {
        box.current = next;
        box.scrollTop = 0;
    });
    assert.equal(box.scrollTop, 300);
    assert.equal(next.focused, 1);
    assert.deepEqual(next.caret, [2, 4]);
    assert.equal(next.value, '12');
    next.fire('blur');
    assert.equal(next.changes, 1);
});

test('o campo que acabou de gravar fica com o valor do dado, sem gravar de novo', () => {
    const old = textField({ value: '99', saved: '1' });
    const next = textField({ value: '10', saved: '10' });
    const box = boxAround(old);
    redrawInPlace(rootWith({ '.box': box }), '.box', () => (box.current = next), {
        committed: fieldSelector(old),
    });
    assert.equal(next.value, '10');
    next.fire('blur');
    assert.equal(next.changes, 0);
    assert.equal(pendingDraft(old, fieldSelector(old)), null);
});

test('o render no meio da digitação devolve foco e cursor à mesma nota, sem rolar', () => {
    const field = (over) => ({ type: 'textarea', dataset: { noteId: 'n1', noteField: 'data.body' }, ...over });
    const typing = field({ selectionStart: 5, selectionEnd: 8 });
    const before = { ownerDocument: { activeElement: typing }, contains: (el) => el === typing };
    const saved = readCaret(before);
    assert.equal(saved.selector, '[data-note-id="n1"][data-note-field="data.body"]');
    const calls = [];
    const next = field({
        focus: (options) => calls.push(options),
        setSelectionRange: (...range) => calls.push(range),
    });
    writeCaret(rootWith({ [saved.selector]: next }), saved);
    assert.deepEqual(calls, [{ preventScroll: true }, [5, 8]]);
    writeCaret(rootWith({}), saved);
    writeCaret(rootWith({}), null);
    // Botão ou seletor em foco não é digitação.
    typing.type = 'checkbox';
    assert.equal(readCaret(before), null);
});
