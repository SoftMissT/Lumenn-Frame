import { packIssue, validatePack } from './pack-schema.mjs';
import { planPack } from './pack-plan.mjs';
import { buildReport } from './pack-report.mjs';
import { matchNamedResources } from './hive-runtime.mjs';
import { LumennGraphStore } from './graph-store.mjs';
import { LumennSettings } from './settings.mjs';
import { LumennCompat } from './foundry-compat.mjs';

/**
 * Importação de pacote `lumenn-frame-pack` v1 (SDD/Blueprint-Pack-Import.md), camada Foundry.
 * Fluxo: validar → resolver (Scenes, retratos, áudio) → `planPack` → `importGraphs` → Journal.
 * `runPackImport` recebe as dependências por parâmetro (testável em Node); `importPackText`
 * usa as do Foundry. Nunca lança e gera relatório em toda importação, inclusive JSON ilegível
 * e falha de gravação. GM-only. Só cria o que já existe no módulo: Scene, Hive, nós e Journal.
 */
const MODULE_ID = 'lumenn-frame';
export const PACK_TIMEOUT_MS = 10000;
const SORT_STEP = 100000;
const VIDEO_EXT = /\.(webm|mp4|m4v|ogv)$/i;
const DEFAULT_PACK_NAME = 'Pacote importado';

/** Prazo estourado em uma consulta (HEAD, medida da imagem, compêndio). */
export class PackTimeoutError extends Error {
    constructor(ms) {
        super(`sem resposta em ${Math.round(ms / 100) / 10} s`);
        this.name = 'PackTimeoutError';
    }
}

/** Roda `fn()` com prazo. Erro síncrono de `fn` vira rejeição. */
export function withTimeout(fn, ms) {
    let timer = null;
    const work = new Promise((resolve) => resolve(fn()));
    if (!(ms > 0)) return work;
    const limit = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new PackTimeoutError(ms)), ms);
    });
    return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

const errorText = (error) => String(error?.message ?? error ?? 'erro desconhecido');
const positive = (value) => (Number.isFinite(value) && value > 0 ? Math.round(value) : null);

/**
 * Dados de criação da Scene a partir de uma imagem. v14: fundo na `Level` inicial
 * (`levels` + `initialLevel`); v13: `background.src`. `active: false` sempre: sem isso o
 * core ativa a Scene nova quando o mundo não tem Scene ativa.
 * @param {{ name: string, src: string, width?: number, height?: number }} input
 * @param {{ v14: boolean, levelId?: string, levelName?: string }} format
 */
export function buildScenePayload({ name, src, width, height }, format) {
    const data = { name, active: false, navigation: false };
    const w = positive(width);
    const h = positive(height);
    if (w && h) Object.assign(data, { width: w, height: h });
    if (format?.v14) {
        const levelId = format.levelId || 'defaultLevel0000';
        data.levels = [{ _id: levelId, name: format.levelName || 'Level', background: { src } }];
        data.initialLevel = levelId;
    } else data.background = { src };
    return data;
}

/** JournalEntry do relatório: só o GM vê (`ownership.default = NONE`), páginas HTML em ordem. */
export function buildReportJournalData(report, { format = 1, none = 0 } = {}) {
    return {
        name: report.name,
        ownership: { default: none },
        flags: { [MODULE_ID]: { packReport: true } },
        pages: report.pages.map((page, index) => ({
            name: page.name,
            type: 'text',
            sort: (index + 1) * SORT_STEP,
            text: { format, content: page.html },
        })),
    };
}

/**
 * Resumo seguro para armazenamento compartilhado (lista explícita: estado, contagens e códigos).
 * Nunca inclui nomes de pacote/sala/arquivo, caminhos de mídia ou texto de notas.
 */
export function buildSafeReportSummary(report, issues = []) {
    const counts = report?.counts ?? { created: 0, warnings: 0, failures: 0 };
    const codes = [...new Set((issues ?? []).map((issue) => issue?.code).filter(Boolean))];
    return {
        created: Number(counts.created ?? 0),
        warnings: Number(counts.warnings ?? 0),
        failures: Number(counts.failures ?? 0),
        codes,
    };
}

function reportAsHtmlDocument(report) {
    const sections = (report?.pages ?? [])
        .map((page) => `<section><h2>${page.name}</h2>${page.html}</section>`)
        .join('\n');
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${report?.name ?? 'Relatório Lumenn Frame'}</title></head><body><h1>${report?.name ?? 'Relatório Lumenn Frame'}</h1>${sections}</body></html>`;
}

/** Exibe o relatório completo apenas na sessão do GM, com download local opcional (.html). */
async function showGmPackReportDialog(report) {
    const DialogV2 = foundry.applications?.api?.DialogV2;
    const content = (report?.pages ?? [])
        .map((page) => `<section class="lf-pack-report-section"><h3>${page.name}</h3>${page.html}</section>`)
        .join('');
    if (!DialogV2) return;
    await DialogV2.wait({
        window: { title: report?.name ?? 'Relatório de Importação', resizable: true },
        position: { width: 680, height: 560 },
        content: `<div class="lf-pack-report-dialog" style="max-height:440px;overflow:auto;padding-right:6px;">${content}</div>`,
        buttons: [
            {
                action: 'download',
                label: 'Baixar relatório (.html)',
                icon: 'fas fa-download',
                callback: () => {
                    const blob = new Blob([reportAsHtmlDocument(report)], { type: 'text/html;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'lumenn-pack-report.html';
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                },
            },
            {
                action: 'close',
                label: 'Fechar',
                default: true,
            },
        ],
    });
}

/** Storyboard de entrada: o grafo que nenhum `hive-ref` do lote aponta. */
export function rootGraphOf(graphs) {
    const list = Array.isArray(graphs) ? graphs : [];
    const referenced = new Set(
        list.flatMap((graph) =>
            (graph.nodes ?? []).filter((node) => node.type === 'hive-ref').map((node) => node.data?.graphId)
        )
    );
    return list.find((graph) => !referenced.has(graph.id))?.id ?? list[0]?.id ?? null;
}

/** Existe? `false` com motivo quando a consulta falha ou estoura o prazo. */
async function checkSource(src, ctx) {
    try {
        return { ok: (await withTimeout(() => ctx.deps.srcExists(src), ctx.timeoutMs)) === true, why: '' };
    } catch (error) {
        return { ok: false, why: ` (${errorText(error)})` };
    }
}

/** Grava a Scene e anota para o relatório. Erro aqui = `E_WRITE_FAILED`, tratado por quem chama. */
async function writeScene(data, ctx) {
    const scene = await ctx.deps.createScene(data);
    if (!scene?.id) throw new Error('a criação da Scene foi cancelada');
    ctx.scenesMade.push({ id: scene.id, name: scene.name ?? data.name });
    return { sceneId: scene.id, sceneName: scene.name ?? data.name, reused: false };
}

/**
 * Scene da sala. Ordem: reutilizar pelo nome (só com 1 candidata), senão criar da imagem ou
 * do compêndio. Sem Scene = sala pendente (`pendingName`), com o motivo no relatório.
 */
async function resolveRoomScene(room, ctx) {
    const { issues } = ctx;
    const wanted = room.sceneName || room.name;
    const pending = { sceneId: null, sceneName: wanted, reused: false };
    // `sceneName` pede reaproveitamento explícito; `sceneMatch: "reuse"` vale para as demais.
    if (room.sceneName || ctx.sceneMatch === 'reuse') {
        const { matches, pending: miss } = matchNamedResources([{ name: wanted }], ctx.worldScenes);
        if (matches.length) {
            const scene = matches[0].resource;
            issues.push(
                packIssue(
                    'W_SCENE_REUSED',
                    `${room.path}.${room.sceneName ? 'sceneName' : 'name'}`,
                    `Sala "${room.name}" usa a Scene "${scene.name}" que já existia no mundo (casada pelo nome); nenhuma Scene nova.`
                )
            );
            return { sceneId: scene.id, sceneName: scene.name, reused: true };
        }
        if (!room.image && room.sceneName) {
            const why =
                miss[0]?.reason === 'ambiguous'
                    ? `há ${miss[0].candidates.length} Scenes com esse nome`
                    : 'não há Scene com esse nome';
            issues.push(
                packIssue(
                    'E_IMAGE_NOT_FOUND',
                    `${room.path}.sceneName`,
                    `Sala "${room.name}": Scene "${room.sceneName}" não encontrada (${why}) e a sala não tem "image"; vira nó pendente.`
                )
            );
            return pending;
        }
    }
    if (!room.image) return pending; // a validação já anotou a falta de imagem e de sceneName

    if (typeof room.image === 'string') {
        const src = room.image;
        const found = await checkSource(src, ctx);
        if (!found.ok) {
            issues.push(
                packIssue(
                    'E_IMAGE_NOT_FOUND',
                    `${room.path}.image`,
                    `Sala "${room.name}": a imagem "${src}" não foi encontrada${found.why}; vira nó pendente.`
                )
            );
            return pending;
        }
        let size = null;
        try {
            size = await withTimeout(() => ctx.deps.probeSize(src), ctx.timeoutMs);
        } catch {
            size = null; // sem medida, a Scene nasce com o tamanho padrão do Foundry
        }
        return writeScene(
            buildScenePayload({ name: wanted, src, width: size?.width, height: size?.height }, ctx.sceneFormat),
            ctx
        );
    }

    const { pack, entry } = room.image;
    let loaded;
    try {
        loaded = await withTimeout(() => ctx.deps.loadCompendiumScene({ pack, entry }), ctx.timeoutMs);
    } catch (error) {
        loaded = { reason: errorText(error) };
    }
    if (!loaded?.data) {
        issues.push(
            packIssue(
                'E_IMAGE_NOT_FOUND',
                `${room.path}.image`,
                `Sala "${room.name}": Scene "${entry}" do compêndio "${pack}" não encontrada (${loaded?.reason ?? 'sem dados'}); vira nó pendente.`
            )
        );
        return pending;
    }
    const name = room.sceneName || loaded.name || loaded.data.name || room.name;
    return writeScene({ ...loaded.data, name, active: false, navigation: false }, ctx);
}

/** Retratos que não existem saem da Nota GM; cada um é uma falha só dele. */
async function resolvePortraits(room, ctx) {
    const missing = [];
    for (const [index, src] of (room.portraits ?? []).entries()) {
        const found = await checkSource(src, ctx);
        if (found.ok) continue;
        missing.push(src);
        ctx.issues.push(
            packIssue(
                'E_IMAGE_NOT_FOUND',
                `${room.path}.portraits[${index}]`,
                `Sala "${room.name}": retrato "${src}" não encontrado${found.why}; fica fora da Nota GM.`
            )
        );
    }
    return missing;
}

/** Ordem de busca por papel: música tenta playlist antes; efeito tenta faixa antes. */
const AUDIO_TIERS = Object.freeze({ music: ['playlist', 'track'], sfx: ['track', 'playlist'] });

/** Casa um nome de áudio; a primeira camada com candidata decide (1 = casa, >1 = ambíguo). */
export function matchAudio(name, role, pool) {
    for (const type of AUDIO_TIERS[role] ?? AUDIO_TIERS.music) {
        const tier = (pool ?? []).filter((item) => item?.type === type);
        const { matches, pending } = matchNamedResources([{ name }], tier);
        if (matches.length) return { ref: { ...matches[0].resource } };
        if (pending[0]?.reason === 'ambiguous') return { ref: null, reason: 'ambiguous', count: pending[0].candidates.length };
    }
    return { ref: null, reason: 'missing' };
}

function resolveRoomAudio(room, ctx) {
    const out = { music: null, sfx: [] };
    const uses = [];
    if (room.audio?.music) uses.push({ role: 'music', name: room.audio.music, path: `${room.path}.audio.music` });
    (room.audio?.sfx ?? []).forEach((name, index) =>
        uses.push({ role: 'sfx', name, path: `${room.path}.audio.sfx[${index}]` })
    );
    for (const use of uses) {
        const hit = matchAudio(use.name, use.role, ctx.audioPool);
        if (!hit.ref) {
            const why = hit.reason === 'ambiguous' ? `${hit.count} áudios com esse nome` : 'nenhuma playlist ou faixa com esse nome';
            ctx.issues.push(
                packIssue(
                    'E_AUDIO_NOT_FOUND',
                    use.path,
                    `Sala "${room.name}": áudio "${use.name}" não encontrado (${why}); a sala fica sem ele.`
                )
            );
            continue;
        }
        if (use.role === 'music') out.music = hit.ref;
        else out.sfx.push({ ...hit.ref, path: use.path });
    }
    return out;
}

/**
 * Resolve no mundo o que o plano precisa. Cada sala em try/catch próprio: erro numa sala
 * não para as outras. Devolve `resolved` no formato de `planPack`.
 */
export async function resolvePack(pack, deps, state = {}) {
    const issues = state.issues ?? [];
    const scenesMade = state.scenesMade ?? [];
    const resolved = { rooms: {}, audio: {} };
    const ctx = {
        deps,
        issues,
        scenesMade,
        timeoutMs: deps.timeoutMs ?? PACK_TIMEOUT_MS,
        sceneMatch: pack?.defaults?.sceneMatch === 'create' ? 'create' : 'reuse',
        // Foto do mundo antes da importação: "reuse" casa só o que já existia.
        worldScenes: Array.isArray(deps.worldScenes?.()) ? deps.worldScenes() : [],
        audioPool: Array.isArray(deps.audioPool?.()) ? deps.audioPool() : [],
        sceneFormat: deps.sceneFormat?.() ?? { v14: true },
    };
    for (const hive of pack?.hives ?? []) {
        for (const room of hive.rooms ?? []) {
            let entry = { sceneId: null, sceneName: room.sceneName || room.name, reused: false };
            try {
                entry = await resolveRoomScene(room, ctx);
            } catch (error) {
                issues.push(
                    packIssue(
                        'E_WRITE_FAILED',
                        room.path,
                        `Sala "${room.name}": a Scene não pôde ser criada (${errorText(error)}); vira nó pendente.`
                    )
                );
            }
            try {
                const missing = await resolvePortraits(room, ctx);
                if (missing.length) entry.missingPortraits = missing;
                resolved.audio[room.id] = resolveRoomAudio(room, ctx);
            } catch (error) {
                issues.push(
                    packIssue('E_WRITE_FAILED', room.path, `Sala "${room.name}": erro ao resolver mídia (${errorText(error)}).`)
                );
            }
            resolved.rooms[room.id] = entry;
        }
    }
    return { resolved, issues, scenesMade };
}

let running = false;

/**
 * Núcleo da importação com dependências injetadas. Nunca lança.
 * @param {string|object} text  conteúdo do arquivo (ou objeto já lido)
 * @param {object} deps         ver `foundryPackDeps()`
 * @param {{ fileName?: string, open?: boolean }} [options]
 * @returns {Promise<{ ok, written, busy?, report, journalId, rootGraphId, counts, issues, created }>}
 */
export async function runPackImport(text, deps, { fileName = '', open = true } = {}) {
    const empty = { ok: false, written: false, report: null, journalId: null, rootGraphId: null, counts: null, issues: [], created: [] };
    if (!deps?.isGM?.()) {
        deps?.notify?.('warn', 'LUMENN_FRAME.Pack.NotGM');
        return empty;
    }
    if (running) {
        deps.notify?.('warn', 'LUMENN_FRAME.Pack.Busy');
        return { ...empty, busy: true };
    }
    running = true;
    const startedAt = deps.now?.() ?? new Date();
    const issues = [];
    const scenesMade = [];
    let created = [];
    let packName = '';
    let parsed = true;
    let written = true;
    let graphs = [];
    try {
        const checked = validatePack(text);
        issues.push(...checked.issues);
        const pack = checked.pack;
        if (!pack) parsed = false;
        else {
            packName = pack.name;
            const { resolved } = await resolvePack(pack, deps, { issues, scenesMade });
            const plan = planPack(pack, resolved, deps.newId, {
                transitionDefaults: deps.transitionDefaults?.(),
                nodeDefaults: deps.nodeDefaults,
                existingGraphNames: deps.existingGraphNames?.() ?? [],
            });
            issues.push(...plan.issues);
            graphs = plan.graphs;
            created = plan.created;
            if (graphs.length) {
                let saved = null;
                let why = 'recusada pelo armazenamento (id repetido, grafo malformado ou usuário sem GM)';
                try {
                    saved = await deps.importGraphs(graphs);
                    if (saved && typeof deps.verifyGraphs === 'function') {
                        const verified = await deps.verifyGraphs(saved);
                        if (verified === false) {
                            saved = null;
                            why = 'os grafos gravados não apareceram na configuração canônica após a escrita';
                        }
                    }
                } catch (error) {
                    why = errorText(error);
                }
                if (!saved) {
                    written = false;
                    issues.push(
                        packIssue(
                            'E_WRITE_FAILED',
                            '',
                            `A gravação dos storyboards falhou: ${why}. Nenhuma Hive foi criada; as Scenes criadas nesta importação continuam no mundo.`
                        )
                    );
                    created = created.filter((item) => item.kind === 'scene' && !item.reused);
                    graphs = [];
                }
            }
        }
    } catch (error) {
        written = false;
        graphs = [];
        issues.push(packIssue('E_WRITE_FAILED', '', `Erro inesperado na importação: ${errorText(error)}.`));
        created = scenesMade.map((scene) => ({ kind: 'scene', id: scene.id, name: scene.name, path: '', reused: false }));
    }

    let report = null;
    let journalId = null;
    try {
        report = buildReport({
            packName: packName || fileName || DEFAULT_PACK_NAME,
            fileName,
            created,
            issues,
            startedAt,
            parsed,
            written,
        });
        if (typeof deps.createJournal === 'function') {
            const journal = await deps.createJournal(buildReportJournalData(report, deps.journalConstants?.()));
            journalId = journal?.id ?? null;
            if (!journalId) throw new Error('o Journal não foi criado');
            if (open) deps.openJournal?.(journal);
        } else if (typeof deps.showReport === 'function') {
            if (open) await deps.showReport(report);
        }
        const { created: made, warnings, failures } = report.counts;
        deps.notify?.(failures || !parsed || !written ? 'warn' : 'info', 'LUMENN_FRAME.Pack.Done', {
            name: packName || fileName || DEFAULT_PACK_NAME,
            created: made,
            warnings,
            failures,
            journal: report.name,
        });
    } catch (error) {
        deps.notify?.('error', 'LUMENN_FRAME.Pack.ReportFailed', { error: errorText(error) });
    } finally {
        running = false;
    }
    const counts = report?.counts ?? null;
    return {
        ok: parsed && written && !(counts?.failures ?? 1),
        written: parsed && written,
        report,
        journalId,
        rootGraphId: rootGraphOf(graphs),
        counts,
        issues,
        created,
    };
}

/** Mede a imagem (ou o vídeo) sem PIXI: elemento HTML com prazo; falha = null. */
function probeMediaSize(src, timeoutMs) {
    return new Promise((resolve) => {
        const isVideo = VIDEO_EXT.test(String(src).split(/[?#]/)[0]);
        const el = document.createElement(isVideo ? 'video' : 'img');
        let timer = null;
        const finish = (width, height) => {
            if (!el) return;
            clearTimeout(timer);
            el.onload = el.onerror = el.onloadedmetadata = null;
            if (isVideo) el.removeAttribute('src');
            const w = positive(width);
            const h = positive(height);
            resolve(w && h ? { width: w, height: h } : null);
        };
        timer = setTimeout(() => finish(0, 0), timeoutMs);
        el.onerror = () => finish(0, 0);
        if (isVideo) {
            el.preload = 'metadata';
            el.muted = true;
            el.onloadedmetadata = () => finish(el.videoWidth, el.videoHeight);
        } else el.onload = () => finish(el.naturalWidth, el.naturalHeight);
        el.src = src;
    });
}

/** Dependências reais do Foundry (v13 e v14). */
export function foundryPackDeps() {
    const v14 = LumennCompat.isV14();
    return {
        isGM: () => LumennCompat.isGM(),
        // v14: foundry.utils.srcExists (o de foundry.canvas é deprecated). v13: foundry.canvas.srcExists.
        srcExists: (src) => {
            const check = foundry.utils?.srcExists ?? foundry.canvas?.srcExists;
            if (typeof check === 'function') return check(src);
            return fetch(src, { method: 'HEAD' })
                .then((response) => response.status < 400)
                .catch(() => false);
        },
        probeSize: (src) => probeMediaSize(src, PACK_TIMEOUT_MS),
        worldScenes: () => [...game.scenes.values()].map((scene) => ({ id: scene.id, name: scene.name })),
        sceneFormat: () => {
            const levelClass = foundry.documents?.Level;
            const label = levelClass?.metadata?.label;
            return {
                v14,
                levelId: CONFIG.Scene.documentClass.metadata?.defaultLevelId ?? 'defaultLevel0000',
                levelName: label ? game.i18n.localize(label) : 'Level',
            };
        },
        createScene: async (data) => {
            const scene = await CONFIG.Scene.documentClass.create(data);
            return scene ? { id: scene.id, name: scene.name } : null;
        },
        loadCompendiumScene: async ({ pack, entry }) => {
            const collection = game.packs.get(pack);
            if (!collection) return { reason: `o compêndio "${pack}" não existe neste mundo` };
            if (collection.documentName !== 'Scene') return { reason: `o compêndio "${pack}" não guarda Scenes` };
            const index = await collection.getIndex();
            let id = index.get(entry)?._id ?? null;
            if (!id) {
                const { matches, pending } = matchNamedResources(
                    [{ name: entry }],
                    [...index.values()].map((item) => ({ id: item._id, name: item.name }))
                );
                if (!matches.length)
                    return {
                        reason:
                            pending[0]?.reason === 'ambiguous'
                                ? `"${entry}" casa com ${pending[0].candidates.length} Scenes do compêndio`
                                : `"${entry}" não está no compêndio`,
                    };
                id = matches[0].resource.id;
            }
            const doc = await collection.getDocument(id);
            if (!doc) return { reason: `"${entry}" não pôde ser lido do compêndio` };
            return { data: game.scenes.fromCompendium(doc), name: doc.name };
        },
        audioPool: () =>
            [...game.playlists.values()].flatMap((playlist) => [
                { id: playlist.id, name: playlist.name, type: 'playlist' },
                ...[...playlist.sounds.values()].map((sound) => ({ id: sound.uuid, name: sound.name, type: 'track' })),
            ]),
        existingGraphNames: () => LumennGraphStore.getAll().map((graph) => graph.name),
        transitionDefaults: () => LumennSettings.getTransitionDefaults(),
        nodeDefaults: (type) => LumennSettings.getNodeDefaults(type),
        newId: (prefix) => `${prefix}_${foundry.utils.randomID(16)}`,
        importGraphs: (graphs) => LumennGraphStore.importGraphs(graphs),
        verifyGraphs: (saved) => {
            const ids = new Set(LumennGraphStore.getAll().map((graph) => graph.id));
            return Array.isArray(saved) && saved.every((graph) => ids.has(graph.id));
        },
        journalConstants: () => ({
            format: CONST.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1,
            none: CONST.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0,
        }),
        showReport: (report) => showGmPackReportDialog(report),
        notify: (level, key, data) => ui.notifications?.[level]?.(game.i18n.format(key, data ?? {})),
        now: () => new Date(),
        timeoutMs: PACK_TIMEOUT_MS,
    };
}

/**
 * Importa o texto de um arquivo de pacote no mundo atual (GM).
 * @param {string|object} text
 * @param {{ open?: boolean, fileName?: string }} [options] `open: false` não abre o relatório
 */
export function importPackText(text, { open = true, fileName = '' } = {}) {
    return runPackImport(text, foundryPackDeps(), { open, fileName });
}
