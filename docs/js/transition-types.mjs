/**
 * Tipos de transição aceitos pelo pacote, na mesma ordem de `KNOWN_TRANSITION_TYPES`
 * (scripts/pack-plan.mjs). O site não importa pack-plan (ele puxa film-transitions e mais),
 * então a lista mora aqui. tests/editor-site.test.mjs falha se ela divergir do original.
 */
export const TRANSITION_TYPES = Object.freeze([
    'cut',
    'fade',
    'dip',
    'film:cutscene',
    'film:video',
    'film:iris',
    'film:wipe',
    'film:curtain',
    'film:blinds',
    'film:flash',
    'film:dream',
    'film:burn',
    'film:battle',
    'crosshatch',
    'dots',
    'glitch',
    'hole',
    'holeSwirl',
    'hologram',
    'morph',
    'swirl',
    'waterDrop',
    'waves',
    'whiteNoise',
    'wind',
    'lumenn-zoom-in',
    'lumenn-zoom-out',
    'lumenn-cross-dissolve',
    'lumenn-bounce-in',
    'lumenn-slide',
    'lumenn-pixelate',
    'lumenn-dip-black',
    'lumenn-dip-white',
    'lumenn-glitch',
]);

/** Grupos para o seletor, com os nomes usados em docs/pack-format.md §6. */
export function transitionGroups(types = TRANSITION_TYPES) {
    const groups = [
        { label: 'Básicos', test: (t) => ['cut', 'fade', 'dip'].includes(t), items: [] },
        { label: 'Cinema', test: (t) => t.startsWith('film:'), items: [] },
        { label: 'LUMENN', test: (t) => t.startsWith('lumenn-'), items: [] },
        { label: 'Foundry', test: () => true, items: [] },
    ];
    for (const type of types) groups.find((group) => group.test(type)).items.push(type);
    return groups.map(({ label, items }) => ({ label, items }));
}
