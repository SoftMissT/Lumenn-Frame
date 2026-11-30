import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, escapeHtml, issueLevel, REPORT_PAGES, reportStamp } from '../scripts/pack-report.mjs';
import { packIssue, parsePackText } from '../scripts/pack-schema.mjs';

const AT = new Date(2026, 10, 29, 9, 5);
const page = (report, name) => report.pages.find((p) => p.name === name).html;

test('quatro páginas na ordem Resumo / Criados / Avisos / Falhas e nome com data local', () => {
    const report = buildReport({ packName: 'Vila', startedAt: AT });
    assert.deepEqual(report.pages.map((p) => p.name), [...REPORT_PAGES]);
    assert.equal(report.name, 'Relatório · Vila · 2026-11-29 09:05');
    assert.deepEqual(report.counts, { created: 0, warnings: 0, failures: 0 });
    assert.match(page(report, 'Avisos'), /Nenhum aviso\./);
    assert.match(page(report, 'Falhas'), /Nenhuma falha\./);
    assert.match(page(report, 'Resumo'), /Importação concluída sem falhas\./);
});

test('cada linha traz código, caminho no JSON e motivo; avisos e falhas separados pelo nível', () => {
    const issues = [
        packIssue('E_IMAGE_NOT_FOUND', 'hives[1].rooms[2].image', 'Imagem "x.webp" não existe.'),
        packIssue('W_ONE_WAY', 'links[0].oneWay', 'Mão única.'),
        packIssue('E_LINK_TARGET_MISSING', 'links[3].to', 'Alvo "zz" não existe.'),
    ];
    const report = buildReport({ packName: 'P', issues, startedAt: AT });
    assert.deepEqual(report.counts, { created: 0, warnings: 1, failures: 2 });
    const fails = page(report, 'Falhas');
    assert.match(fails, /<code>E_IMAGE_NOT_FOUND<\/code> · <code>hives\[1\]\.rooms\[2\]\.image<\/code> — Imagem &quot;x\.webp&quot; não existe\./);
    assert.match(fails, /<code>E_LINK_TARGET_MISSING<\/code> · <code>links\[3\]\.to<\/code>/);
    assert.ok(!fails.includes('W_ONE_WAY'));
    assert.match(page(report, 'Avisos'), /<code>W_ONE_WAY<\/code> · <code>links\[0\]\.oneWay<\/code> — Mão única\./);
    assert.match(page(report, 'Resumo'), /concluída com falhas/);
});

test('E_JSON_INVALID: caminho vazio vira "(arquivo)" com linha e coluna', () => {
    const parsed = parsePackText('{\n  "format": "lumenn-frame-pack",\n  oops\n}');
    assert.equal(parsed.ok, false);
    const report = buildReport({ packName: 'quebrado.json', issues: [parsed.issue], parsed: false, startedAt: AT });
    const fails = page(report, 'Falhas');
    assert.match(fails, /<code>E_JSON_INVALID<\/code> · <code>\(arquivo\) · linha 3, coluna \d+<\/code>/);
    assert.match(page(report, 'Resumo'), /não pôde ser lido/);
    assert.equal(report.counts.failures, 1);
});

test('Criados agrupa por tipo e marca sala pendente e Scene reutilizada', () => {
    const created = [
        { kind: 'hive', id: 'g1', name: 'Raiz', path: 'hives[0]' },
        { kind: 'room', id: 'n1', name: 'Praça', path: 'hives[0].rooms[0]', pending: false },
        { kind: 'room', id: 'n2', name: 'Porão', path: 'hives[0].rooms[1]', pending: true },
        { kind: 'scene', id: 's1', name: 'Praça', path: 'hives[0].rooms[0]', reused: true },
        { kind: 'link', id: 'e1', name: 'Praça → Porão', path: 'links[0]' },
    ];
    const report = buildReport({ packName: 'P', created, startedAt: AT });
    const html = page(report, 'Criados');
    assert.match(html, /<h2>Hives \(1\)<\/h2>/);
    assert.match(html, /<h2>Salas \(2\)<\/h2>/);
    assert.match(html, /Porão <em>\(pendente: Scene não encontrada\)<\/em>/);
    assert.match(html, /Praça <em>\(reutilizada\)<\/em>/);
    assert.match(html, /Praça → Porão · <code>links\[0\]<\/code>/);
    assert.ok(!html.includes('Áudios'));
    assert.equal(report.counts.created, 5);
});

test('texto do arquivo é escapado: nada vira marcação', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const report = buildReport({
        packName: evil,
        fileName: '"a".json',
        created: [{ kind: 'hive', id: 'g', name: evil, path: 'hives[0]' }],
        issues: [packIssue('W_GM_NOTE', 'hives[0]', evil)],
        startedAt: AT,
    });
    for (const p of report.pages) assert.ok(!p.html.includes('<img'), p.name);
    assert.ok(report.name.includes(evil), 'o nome do Journal é texto puro, o Foundry não o interpreta como HTML');
    assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
});

test('E_WRITE_FAILED muda o estado do Resumo; nível vem do item ou da tabela', () => {
    const report = buildReport({
        packName: 'P',
        written: false,
        issues: [packIssue('E_WRITE_FAILED', '', 'Falhou.')],
        startedAt: AT,
    });
    assert.match(page(report, 'Resumo'), /A gravação dos storyboards falhou/);
    assert.equal(issueLevel({ code: 'W_SCENE_REUSED' }), 'warn');
    assert.equal(issueLevel({ code: 'DESCONHECIDO' }), 'fail');
    assert.equal(issueLevel({ code: 'E_JSON_INVALID', level: 'warn' }), 'warn');
});

test('entrada vazia ou estranha não lança', () => {
    const report = buildReport();
    assert.equal(report.pages.length, 4);
    assert.match(report.name, /^Relatório · Pacote importado · \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    assert.doesNotThrow(() => buildReport({ created: null, issues: 'x', startedAt: 'nunca' }));
    assert.match(reportStamp('nunca'), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
});
