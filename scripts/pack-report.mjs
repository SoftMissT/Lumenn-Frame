import { ISSUE_CODES } from './pack-schema.mjs';

/**
 * Relatório da importação de pacote (SDD/Blueprint-Pack-Import.md). Puro: sem Foundry.
 * `buildReport(...)` → `{ name, pages: [{ name, html }], counts }`; o `pack-import` grava como
 * JournalEntry (páginas de texto HTML). Todo texto vindo do arquivo passa por `escapeHtml`.
 */
export const REPORT_PAGES = Object.freeze(['Resumo', 'Criados', 'Avisos', 'Falhas']);
const DEFAULT_NAME = 'Pacote importado';

const CREATED_GROUPS = Object.freeze([
    ['hive', 'Hives'],
    ['room', 'Salas'],
    ['scene', 'Scenes'],
    ['audio', 'Áudios'],
    ['link', 'Ligações'],
]);

/** Escapa `& < > " '` para o texto entrar em HTML sem virar marcação. */
export function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

const pad = (n) => String(n).padStart(2, '0');

/** `YYYY-MM-DD HH:MM` no horário local; data inválida cai em "agora". */
export function reportStamp(when) {
    let date = when instanceof Date ? when : new Date(when ?? Date.now());
    if (Number.isNaN(date.getTime())) date = new Date();
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Nível do item: o que veio nele, senão o da tabela de códigos, senão falha. */
export function issueLevel(issue) {
    if (issue?.level === 'warn' || issue?.level === 'fail') return issue.level;
    return ISSUE_CODES[issue?.code] ?? 'fail';
}

/** Caminho no JSON; vazio = o arquivo inteiro (com linha/coluna quando houver). */
function whereOf(issue) {
    const base = issue?.path ? String(issue.path) : '(arquivo)';
    if (Number.isFinite(issue?.line) && Number.isFinite(issue?.column))
        return `${base} · linha ${issue.line}, coluna ${issue.column}`;
    return base;
}

function issueList(items, empty) {
    if (!items.length) return `<p>${escapeHtml(empty)}</p>`;
    const rows = items.map(
        (issue) =>
            `<li><code>${escapeHtml(issue.code ?? '?')}</code> · <code>${escapeHtml(whereOf(issue))}</code> — ${escapeHtml(issue.message ?? '')}</li>`
    );
    return `<ul>${rows.join('')}</ul>`;
}

function createdLabel(entry) {
    const name = escapeHtml(entry.name || entry.id || '?');
    const path = entry.path ? ` · <code>${escapeHtml(entry.path)}</code>` : '';
    let tag = '';
    if (entry.kind === 'room' && entry.pending) tag = ' <em>(pendente: Scene não encontrada)</em>';
    if (entry.kind === 'scene') tag = entry.reused ? ' <em>(reutilizada)</em>' : ' <em>(criada)</em>';
    return `<li>${name}${tag}${path}</li>`;
}

function createdPage(created) {
    if (!created.length) return '<p>Nada foi criado.</p>';
    const parts = [];
    for (const [kind, title] of CREATED_GROUPS) {
        const items = created.filter((entry) => entry?.kind === kind);
        if (!items.length) continue;
        parts.push(`<h2>${escapeHtml(title)} (${items.length})</h2><ul>${items.map(createdLabel).join('')}</ul>`);
    }
    return parts.join('');
}

/** Frase de estado do Resumo. */
function statusOf({ parsed, written, failures }) {
    if (parsed === false) return 'O arquivo não pôde ser lido; nada foi criado.';
    if (written === false) return 'A gravação dos storyboards falhou; veja Falhas.';
    if (failures) return 'Importação concluída com falhas; os itens com falha ficaram de fora ou pendentes.';
    return 'Importação concluída sem falhas.';
}

/**
 * @param {object} input
 * @param {string} [input.packName]  nome do pacote (ou do arquivo, se o JSON não abriu)
 * @param {string} [input.fileName]  nome do arquivo escolhido, só para o Resumo
 * @param {object[]} [input.created] lista `created` do `planPack` (pode vir filtrada)
 * @param {object[]} [input.issues]  validação + resolução + plano + gravação, na ordem
 * @param {Date|number} [input.startedAt] início da importação (entra no nome e no Resumo)
 * @param {boolean} [input.parsed]   false quando o JSON não abriu ou o formato não serve
 * @param {boolean} [input.written]  false quando `importGraphs` falhou
 */
export function buildReport({
    packName,
    fileName = '',
    created = [],
    issues = [],
    startedAt,
    parsed = true,
    written = true,
} = {}) {
    const name = (typeof packName === 'string' && packName.trim()) || DEFAULT_NAME;
    const list = Array.isArray(issues) ? issues.filter(Boolean) : [];
    const made = Array.isArray(created) ? created.filter(Boolean) : [];
    const warnings = list.filter((issue) => issueLevel(issue) === 'warn');
    const failures = list.filter((issue) => issueLevel(issue) === 'fail');
    const stamp = reportStamp(startedAt);
    const counts = { created: made.length, warnings: warnings.length, failures: failures.length };

    const tally = CREATED_GROUPS.map(([kind, title]) => [title, made.filter((entry) => entry.kind === kind).length])
        .filter(([, n]) => n)
        .map(([title, n]) => `<li>${escapeHtml(title)}: ${n}</li>`)
        .join('');
    const summary = [
        `<h1>${escapeHtml(name)}</h1>`,
        `<p>${escapeHtml(statusOf({ parsed, written, failures: failures.length }))}</p>`,
        '<ul>',
        fileName ? `<li>Arquivo: <code>${escapeHtml(fileName)}</code></li>` : '',
        `<li>Data: ${escapeHtml(stamp)}</li>`,
        `<li>Criados: ${counts.created}</li>`,
        `<li>Avisos: ${counts.warnings}</li>`,
        `<li>Falhas: ${counts.failures}</li>`,
        '</ul>',
        tally ? `<ul>${tally}</ul>` : '',
        '<p>Cada linha de Avisos e Falhas traz o código, o caminho no JSON e o motivo.</p>',
    ].join('');

    return {
        name: `Relatório · ${name} · ${stamp}`,
        counts,
        pages: [
            { name: REPORT_PAGES[0], html: summary },
            { name: REPORT_PAGES[1], html: createdPage(made) },
            { name: REPORT_PAGES[2], html: issueList(warnings, 'Nenhum aviso.') },
            { name: REPORT_PAGES[3], html: issueList(failures, 'Nenhuma falha.') },
        ],
    };
}
