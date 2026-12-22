/**
 * Redesenhar sem perder o lugar: guarda a rolagem e o foco antes de trocar o DOM e devolve depois.
 * Sem dependência do Foundry; `root` só precisa de `querySelector`.
 */

/** Caixas com rolagem própria no template do storyboard (o core guarda e devolve no render). */
export const STORYBOARD_SCROLLERS = ['.lf-inspector', '.lf-notes-panel'];

/** Campos de ligação que mudam QUAIS campos o Inspector mostra; os demais só mudam valor. */
export function edgePathReshapesInspector(path) {
    return (
        path === 'transition.scene.type' ||
        path === 'exitPortId' ||
        String(path ?? '').endsWith('.video.src')
    );
}

/** Lê a rolagem de cada seletor presente. */
export function readScroll(root, selectors) {
    const saved = [];
    for (const selector of selectors) {
        const el = root?.querySelector(selector);
        if (el) saved.push({ selector, top: el.scrollTop, left: el.scrollLeft });
    }
    return saved;
}

/** Devolve a rolagem lida por `readScroll`; caixa que sumiu é ignorada. */
export function writeScroll(root, saved) {
    for (const { selector, top, left } of saved ?? []) {
        const el = root?.querySelector(selector);
        if (!el) continue;
        el.scrollTop = top;
        el.scrollLeft = left;
    }
}

/** Troca síncrona de conteúdo com a rolagem preservada (não há quadro pintado no meio). */
export function keepScroll(root, selectors, draw) {
    const saved = readScroll(root, selectors);
    const result = draw();
    writeScroll(root, saved);
    return result;
}

/** Atributos que identificam um controle (Inspector e estúdio) entre um desenho e outro. */
const FIELD_KEYS = [
    ['insp', 'data-insp'],
    ['inspInput', 'data-insp-input'],
    ['trPick', 'data-tr-pick'],
    ['stingerSrc', 'data-stinger-src'],
    ['inspAction', 'data-insp-action'],
    ['field', 'data-field'],
    ['scope', 'data-scope'],
    ['type', 'data-type'],
    ['stinger', 'data-stinger'],
    ['link', 'data-link'],
    ['visitable', 'data-visitable'],
];

/** Seletor que reencontra o mesmo controle depois da troca do DOM; null se não dá para identificar. */
export function fieldSelector(el) {
    if (!el) return null;
    const match = (attribute, value) =>
        `[${attribute}="${String(value).replace(/["\\]/g, '\\$&')}"]`;
    const { noteId, noteField } = el.dataset ?? {};
    // No painel de Notas o mesmo campo existe uma vez por nota: só o par identifica.
    if (noteId && noteField) return match('data-note-id', noteId) + match('data-note-field', noteField);
    for (const [key, attribute] of FIELD_KEYS) {
        const value = el.dataset?.[key];
        if (value) return match(attribute, value);
    }
    return null;
}

/** Campo de texto em foco dentro de `root` e o seu cursor; null se não há texto sendo digitado. */
export function readCaret(root) {
    const field = root?.ownerDocument?.activeElement;
    if (!field || !root.contains(field)) return null;
    if (field.type !== 'text' && field.type !== 'textarea') return null;
    const selector = fieldSelector(field);
    return selector && { selector, start: field.selectionStart, end: field.selectionEnd };
}

/** Devolve foco e cursor ao mesmo campo depois da troca do DOM, sem rolar a tela. */
export function writeCaret(root, saved) {
    const field = saved && root?.querySelector(saved.selector);
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(saved.start, saved.end);
}

/** Texto digitado e ainda não gravado; o campo que acabou de gravar não conta (o dado manda). */
export function pendingDraft(field, committed) {
    if (!field?.matches?.('input:not([type="checkbox"]):not([type="range"]), textarea')) return null;
    if (committed && fieldSelector(field) === committed) return null;
    return field.value === field.defaultValue ? null : field.value;
}

/**
 * Redesenha a caixa `selector` no lugar: rolagem, foco, cursor e rascunho voltam para onde estavam.
 * `committed` é o seletor do campo que disparou a gravação.
 */
export function redrawInPlace(root, selector, draw, { committed = null } = {}) {
    const box = root?.querySelector(selector);
    if (!box) return;
    const focused = box.ownerDocument?.activeElement;
    const active = focused && focused !== box && box.contains(focused) ? focused : null;
    const same = fieldSelector(active);
    const draft = pendingDraft(active, committed);
    const caret =
        active?.type === 'text' || active?.type === 'textarea'
            ? [active.selectionStart, active.selectionEnd]
            : null;
    keepScroll(root, [selector], () => {
        draw(box);
        const field = same ? box.querySelector(same) : null;
        if (!field) return;
        field.focus({ preventScroll: true });
        if (draft !== null && draft !== field.value) {
            field.value = draft;
            // Valor posto por código não gera `change` ao sair do campo; dispara para não perder o texto.
            field.addEventListener(
                'blur',
                () => {
                    if (field.isConnected) field.dispatchEvent(new Event('change', { bubbles: true }));
                },
                { once: true }
            );
        }
        if (caret) field.setSelectionRange(...caret);
    });
}
