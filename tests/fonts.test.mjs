import assert from 'node:assert/strict';
import test from 'node:test';

import { TITLE_FONTS, availableTitleFonts } from '../scripts/fonts.mjs';

test('sem definições, a lista é a do módulo', () => {
    assert.deepEqual(availableTitleFonts('', {}), [...TITLE_FONTS]);
});

test('soma as fontes registradas no Foundry, sem repetir e em ordem alfabética', () => {
    const list = availableTitleFonts('', { Zeta: {}, Alfa: {}, Orbitron: {} });
    assert.deepEqual(list.slice(0, TITLE_FONTS.length), [...TITLE_FONTS]);
    assert.deepEqual(list.slice(TITLE_FONTS.length), ['Alfa', 'Zeta']);
});

test('mantém visível a fonte já gravada, mesmo fora do registro', () => {
    assert.ok(availableTitleFonts('Minha Fonte', {}).includes('Minha Fonte'));
});

test('descarta nomes que quebrariam o CSS', () => {
    const list = availableTitleFonts('x"; color:red', { 'Bad;Name': {}, 'Good Name': {} });
    assert.ok(list.includes('Good Name'));
    assert.ok(!list.includes('Bad;Name'));
    assert.ok(!list.some((font) => font.includes('"')));
});
