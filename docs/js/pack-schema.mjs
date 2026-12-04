import { detectHiveCycles } from './hive-runtime.mjs';

/**
 * Validação pura do pacote `lumenn-frame-pack` v1 (SDD/Blueprint-Pack-Import.md). Sem Foundry.
 * `validatePack(raw)` nunca lança: devolve `{ pack, issues }`. `pack` sai normalizado (padrões
 * aplicados, chaves `_` removidas, itens inválidos fora) ou `null` quando o arquivo não serve.
 * Cada item normalizado leva `path` (caminho no JSON) para o relatório apontar a linha certa.
 */
export const PACK_FORMAT = 'lumenn-frame-pack';
export const PACK_SCHEMA_VERSION = 1;

/** Código → nível. `fail` = o item saiu do plano; `warn` = criado, mas degradado. */
export const ISSUE_CODES = Object.freeze({
    E_JSON_INVALID: 'fail',
    E_FIELD_REQUIRED: 'fail',
    E_ID_DUPLICATE: 'fail',
    E_LINK_TARGET_MISSING: 'fail',
    E_PARENT_MISSING: 'fail',
    E_HIVE_CYCLE: 'fail',
    E_IMAGE_NOT_FOUND: 'fail',
    E_AUDIO_NOT_FOUND: 'fail',
    E_LINK_CROSS_LEVEL: 'fail',
    E_WRITE_FAILED: 'fail',
    W_ONE_WAY: 'warn',
    W_TRANSITION_UNKNOWN: 'warn',
    W_SCENE_REUSED: 'warn',
    W_HIVE_NAME_REPEATED: 'warn',
    W_GM_NOTE: 'warn',
    W_NO_EMOTION: 'warn',
    W_RULE_CONFLICT: 'warn',
    W_INTRO_MULTIPLE: 'warn',
    W_LINK_MERGED: 'warn',
    W_FIELD_INVALID: 'warn',
});

/** Monta um item do relatório. `extra` só para dados auxiliares (ex.: linha/coluna do JSON). */
export function packIssue(code, path, message, extra = {}) {
    return { level: ISSUE_CODES[code] ?? 'fail', code, path: path ?? '', message, ...extra };
}

export const BEAT_PACES = Object.freeze(['slow', 'steady', 'fast']);
export const SHOT_SCALES = Object.freeze(['wide', 'medium', 'close']);
export const TIME_MODES = Object.freeze(['flashback', 'present', 'flashforward']);
const SCENE_MATCH = ['reuse', 'create'];
const PALETTE_MAX = 3;
const DEFAULT_PACK_NAME = 'Pacote importado';

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const has = (obj, key) => isObject(obj) && Object.hasOwn(obj, key) && obj[key] !== undefined;

/** Texto aparado; vazio ou não-texto vira null. */
function text(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed || null;
}

/** Id do arquivo: texto ou número finito, como texto. */
function idOf(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    return text(value);
}

/** Cópia sem as chaves de comentário (`_doc`, `_nota`...), em qualquer profundidade. */
function stripComments(value) {
    if (Array.isArray(value)) return value.map(stripComments);
    if (!isObject(value)) return value;
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
        if (key.startsWith('_')) continue;
        out[key] = stripComments(inner);
    }
    return out;
}

/** Linha e coluna (1-based) de um deslocamento no texto. */
function lineColumn(source, offset) {
    const before = source.slice(0, Math.max(0, Math.min(offset, source.length)));
    const lines = before.split('\n');
    return { line: lines.length, column: lines.at(-1).length + 1 };
}

/** Onde o `JSON.parse` parou: `(line X column Y)`, `position N` ou o fim do texto. */
function parseErrorPosition(message, source) {
    const lc = /line (\d+) column (\d+)/i.exec(message);
    if (lc) return { line: Number(lc[1]), column: Number(lc[2]) };
    const pos = /position (\d+)/i.exec(message);
    if (pos) return lineColumn(source, Number(pos[1]));
    if (/end of (json )?input/i.test(message)) return lineColumn(source, source.length);
    return null;
}

/**
 * Texto do arquivo → objeto. Nunca lança. BOM é ignorado.
 * @returns {{ ok: true, value: any } | { ok: false, issue: object }}
 */
export function parsePackText(source) {
    if (typeof source !== 'string')
        return {
            ok: false,
            issue: packIssue('E_JSON_INVALID', '', 'O conteúdo recebido não é texto JSON.'),
        };
    const body = source.replace(/^﻿/, '');
    if (!body.trim())
        return { ok: false, issue: packIssue('E_JSON_INVALID', '', 'O arquivo está vazio.') };
    try {
        return { ok: true, value: JSON.parse(body) };
    } catch (error) {
        const reason = String(error?.message ?? error);
        const at = parseErrorPosition(reason, body);
        const where = at ? ` na linha ${at.line}, coluna ${at.column}` : '';
        return {
            ok: false,
            issue: packIssue('E_JSON_INVALID', '', `JSON ilegível${where}: ${reason}`, at ?? {}),
        };
    }
}

/** `#abc` ou `#aabbcc` → `#aabbcc` minúsculo; outro valor → null. */
function hexColor(value) {
    const raw = text(value);
    if (!raw) return null;
    const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(raw);
    if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
    return /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : null;
}

/** Segundos ≥ 0 ou null. */
function seconds(value) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Validador de um pacote. Guarda os problemas e oferece leitores de campo que anotam
 * aviso quando o valor existe mas está fora do formato (o campo cai no padrão).
 */
function makeReader(issues) {
    const warn = (path, message) => issues.push(packIssue('W_FIELD_INVALID', path, message));
    const readers = {
        optText(obj, key, path) {
            if (!has(obj, key) || obj[key] === null) return null;
            const value = text(obj[key]);
            if (value === null && typeof obj[key] !== 'string')
                warn(`${path}.${key}`, `"${key}" precisa ser texto; ignorado.`);
            return value;
        },
        optEnum(obj, key, path, allowed) {
            if (!has(obj, key) || obj[key] === null) return null;
            const value = text(obj[key]);
            if (value && allowed.includes(value)) return value;
            warn(`${path}.${key}`, `"${key}" aceita ${allowed.join(', ')}; ignorado.`);
            return null;
        },
        optBool(obj, key, path, fallback) {
            if (!has(obj, key) || obj[key] === null) return fallback;
            if (typeof obj[key] === 'boolean') return obj[key];
            warn(`${path}.${key}`, `"${key}" precisa ser true ou false; usado ${fallback}.`);
            return fallback;
        },
        /** Lista de textos; um texto solto vira lista de um. */
        textList(obj, key, path) {
            if (!has(obj, key) || obj[key] === null) return [];
            const list = Array.isArray(obj[key]) ? obj[key] : [obj[key]];
            const out = [];
            list.forEach((entry, index) => {
                const value = text(entry);
                if (value) out.push(value);
                else warn(`${path}.${key}[${index}]`, `Item de "${key}" precisa ser texto; ignorado.`);
            });
            return out;
        },
        optSeconds(obj, key, path) {
            if (!has(obj, key) || obj[key] === null) return null;
            const value = seconds(obj[key]);
            if (value === null)
                warn(`${path}.${key}`, `"${key}" precisa ser um número de segundos ≥ 0; usado o padrão.`);
            return value;
        },
        optObject(obj, key, path) {
            if (!has(obj, key) || obj[key] === null) return null;
            if (isObject(obj[key])) return obj[key];
            warn(`${path}.${key}`, `"${key}" precisa ser um objeto; ignorado.`);
            return null;
        },
        warn,
    };
    return readers;
}

function normalizeDefaults(raw, read) {
    const src = read.optObject({ defaults: raw }, 'defaults', '') ?? {};
    const transition = read.optObject(src, 'transition', 'defaults') ?? {};
    let sceneMatch = 'reuse';
    if (has(src, 'sceneMatch') && src.sceneMatch !== null) {
        const value = text(src.sceneMatch);
        if (value && SCENE_MATCH.includes(value)) sceneMatch = value;
        else read.warn('defaults.sceneMatch', `"sceneMatch" aceita ${SCENE_MATCH.join(', ')}; usado reuse.`);
    }
    return {
        transition: {
            type: read.optText(transition, 'type', 'defaults.transition'),
            duration: read.optSeconds(transition, 'duration', 'defaults.transition'),
        },
        visitable: read.optBool(src, 'visitable', 'defaults', false),
        sceneMatch,
    };
}

/** `image`: caminho (texto) ou `{ pack, entry }` de compêndio. Outro formato → null + motivo. */
function normalizeImage(value) {
    if (value === undefined || value === null) return { image: null, bad: false };
    const path = text(value);
    if (path) return { image: path, bad: false };
    if (isObject(value)) {
        const pack = text(value.pack);
        const entry = idOf(value.entry);
        if (pack && entry) return { image: { pack, entry }, bad: false };
    }
    return { image: null, bad: true };
}

/** Campos de Direção de cena da sala (todos opcionais). */
function normalizeDirection(src, path, read) {
    const beatSrc = read.optObject(src, 'beat', path);
    const shotSrc = read.optObject(src, 'shot', path);
    const refSrc = read.optObject(src, 'ref', path);
    const palette = [];
    if (has(src, 'palette') && src.palette !== null) {
        const list = Array.isArray(src.palette) ? src.palette : [src.palette];
        list.forEach((entry, index) => {
            const color = hexColor(entry);
            if (!color) read.warn(`${path}.palette[${index}]`, 'Cor da paleta precisa ser #hex; ignorada.');
            else if (palette.length >= PALETTE_MAX)
                read.warn(`${path}.palette[${index}]`, `A paleta aceita até ${PALETTE_MAX} cores; extra ignorada.`);
            else palette.push(color);
        });
    }
    const beat = beatSrc
        ? {
              emotion: read.optText(beatSrc, 'emotion', `${path}.beat`),
              pace: read.optEnum(beatSrc, 'pace', `${path}.beat`, BEAT_PACES),
          }
        : null;
    const shot = shotSrc
        ? {
              scale: read.optEnum(shotSrc, 'scale', `${path}.shot`, SHOT_SCALES),
              focus: read.optText(shotSrc, 'focus', `${path}.shot`),
          }
        : null;
    const ref = refSrc
        ? {
              local: idOf(refSrc.local),
              scene: idOf(refSrc.scene),
              beat: idOf(refSrc.beat),
          }
        : null;
    return {
        narration: read.optText(src, 'narration', path),
        tryHint: read.optText(src, 'tryHint', path),
        beat: beat && (beat.emotion || beat.pace) ? beat : null,
        shot: shot && (shot.scale || shot.focus) ? shot : null,
        palette,
        motif: read.optText(src, 'motif', path),
        time: read.optEnum(src, 'time', path, TIME_MODES),
        offscreen: read.optText(src, 'offscreen', path),
        rules: read.textList(src, 'rules', path),
        portraits: read.textList(src, 'portraits', path),
        ref: ref && (ref.local || ref.scene || ref.beat) ? ref : null,
    };
}

/** A sala usa algum campo de Direção de cena (o que pede `beat.emotion`)? */
export function usesSceneDirection(room) {
    return !!(
        room?.narration ||
        room?.tryHint ||
        room?.beat?.pace ||
        room?.palette?.length ||
        room?.motif ||
        room?.shot ||
        room?.time ||
        room?.offscreen ||
        room?.rules?.length ||
        room?.portraits?.length
    );
}

function normalizeAudio(src, path, read) {
    const audio = read.optObject(src, 'audio', path);
    if (!audio) return { music: null, sfx: [] };
    return {
        music: read.optText(audio, 'music', `${path}.audio`),
        sfx: read.textList(audio, 'sfx', `${path}.audio`),
    };
}

function normalizeRoom(src, path, hiveId, defaults, ctx) {
    const { read, issues, claim } = ctx;
    if (!isObject(src)) {
        issues.push(packIssue('E_FIELD_REQUIRED', path, 'A sala precisa ser um objeto; ignorada.'));
        return null;
    }
    const id = idOf(src.id);
    const name = text(src.name);
    if (!id || !name) {
        const missing = [!id && 'id', !name && 'name'].filter(Boolean).join(' e ');
        issues.push(
            packIssue('E_FIELD_REQUIRED', `${path}.${id ? 'name' : 'id'}`, `Sala sem ${missing}; ignorada.`)
        );
        return null;
    }
    if (!claim(id, path, `Sala "${name}"`)) return null;
    const sceneName = read.optText(src, 'sceneName', path);
    const { image, bad } = normalizeImage(src.image);
    if (bad)
        issues.push(
            packIssue(
                'E_FIELD_REQUIRED',
                `${path}.image`,
                `Sala "${name}": "image" precisa ser um caminho ou { "pack", "entry" }; vira nó pendente.`
            )
        );
    else if (!image && !sceneName)
        issues.push(
            packIssue(
                'E_FIELD_REQUIRED',
                `${path}.image`,
                `Sala "${name}" sem "image" nem "sceneName"; vira nó pendente.`
            )
        );
    return {
        id,
        name,
        hiveId,
        path,
        image,
        sceneName,
        intro: src.intro === true,
        visitable: read.optBool(src, 'visitable', path, defaults.visitable),
        audio: normalizeAudio(src, path, read),
        gmNote: read.optText(src, 'gmNote', path),
        fallback: read.optText(src, 'fallback', path),
        ...normalizeDirection(src, path, read),
    };
}

function normalizeLink(src, path, ctx) {
    const { read, issues, claim } = ctx;
    if (!isObject(src)) {
        issues.push(packIssue('E_FIELD_REQUIRED', path, 'A ligação precisa ser um objeto; ignorada.'));
        return null;
    }
    const id = idOf(src.id);
    const from = idOf(src.from);
    const to = idOf(src.to);
    const missing = [!id && 'id', !from && 'from', !to && 'to'].filter(Boolean);
    if (missing.length) {
        issues.push(
            packIssue('E_FIELD_REQUIRED', `${path}.${missing[0]}`, `Ligação sem ${missing.join(', ')}; ignorada.`)
        );
        return null;
    }
    if (!claim(id, path, `Ligação "${id}"`)) return null;
    if (from === to) {
        issues.push(
            packIssue('E_FIELD_REQUIRED', `${path}.to`, `Ligação "${id}" liga "${from}" a ele mesmo; ignorada.`)
        );
        return null;
    }
    const transition = read.optObject(src, 'transition', path) ?? {};
    const label = read.optText(src, 'label', path);
    return {
        ...(label ? { label } : {}),
        id,
        from,
        to,
        path,
        oneWay: read.optBool(src, 'oneWay', path, false),
        transition: {
            type: read.optText(transition, 'type', `${path}.transition`),
            duration: read.optSeconds(transition, 'duration', `${path}.transition`),
            reason: read.optText(transition, 'reason', `${path}.transition`),
        },
        condition: read.optText(src, 'condition', path),
    };
}

/** Hives em ciclo e as que perderam o pai saem; o corte desce até os netos. */
function pruneHiveTree(hives, issues) {
    const cycles = detectHiveCycles(
        hives.map((hive) => ({
            id: hive.id,
            references: hives.filter((child) => child.parent === hive.id).map((child) => child.id),
        }))
    );
    const inCycle = new Map();
    for (const cycle of cycles) for (const id of cycle) if (!inCycle.has(id)) inCycle.set(id, cycle);
    const fileIds = new Set(hives.map((hive) => hive.id));
    let kept = hives.filter((hive) => {
        const cycle = inCycle.get(hive.id);
        if (!cycle) return true;
        const chain = [...cycle].reverse().join(' → ');
        issues.push(
            packIssue(
                'E_HIVE_CYCLE',
                `${hive.path}.parent`,
                `Hive "${hive.name}" está num ciclo de pais (${chain}); ignorada com ${hive.rooms.length} sala(s).`
            )
        );
        return false;
    });
    for (let changed = true; changed; ) {
        changed = false;
        const ids = new Set(kept.map((hive) => hive.id));
        kept = kept.filter((hive) => {
            if (hive.parent === null || ids.has(hive.parent)) return true;
            changed = true;
            const why = fileIds.has(hive.parent) ? 'foi descartada' : 'não existe no arquivo';
            issues.push(
                packIssue(
                    'E_PARENT_MISSING',
                    `${hive.path}.parent`,
                    `Hive "${hive.name}": a Hive pai "${hive.parent}" ${why}; ignorada com ${hive.rooms.length} sala(s).`
                )
            );
            return false;
        });
    }
    return kept;
}

/** Leis do lugar comparáveis: aparadas, minúsculas, sem repetição, em ordem. */
const ruleKey = (rules) => [...new Set(rules.map((rule) => rule.toLocaleLowerCase()))].sort().join('\n');

/** Avisos entre salas: emoção ausente e leis diferentes para o mesmo `ref.local`. */
function crossRoomWarnings(hives, issues) {
    const firstByLocal = new Map();
    for (const hive of hives) {
        for (const room of hive.rooms) {
            if (usesSceneDirection(room) && !room.beat?.emotion)
                issues.push(
                    packIssue(
                        'W_NO_EMOTION',
                        `${room.path}.beat.emotion`,
                        `Sala "${room.name}" tem direção de cena sem "beat.emotion" (a emoção guia o corte).`
                    )
                );
            const local = room.ref?.local;
            if (!local || !room.rules.length) continue;
            const first = firstByLocal.get(local);
            if (!first) firstByLocal.set(local, room);
            else if (ruleKey(first.rules) !== ruleKey(room.rules))
                issues.push(
                    packIssue(
                        'W_RULE_CONFLICT',
                        `${room.path}.rules`,
                        `Sala "${room.name}" e "${first.name}" são o local "${local}" com leis diferentes.`
                    )
                );
        }
    }
}

/**
 * Valida e normaliza o pacote. `raw` é o texto do arquivo ou o objeto já lido.
 * @returns {{ pack: object|null, issues: Array<{level, code, path, message}> }}
 */
export function validatePack(raw) {
    const issues = [];
    let value = raw;
    if (typeof raw === 'string') {
        const parsed = parsePackText(raw);
        if (!parsed.ok) return { pack: null, issues: [parsed.issue] };
        value = parsed.value;
    }
    if (!isObject(value)) {
        issues.push(packIssue('E_JSON_INVALID', '', 'O arquivo precisa ser um objeto JSON { ... }.'));
        return { pack: null, issues };
    }
    const src = stripComments(value);
    if (src.format !== PACK_FORMAT) {
        issues.push(
            packIssue('E_FIELD_REQUIRED', 'format', `"format" precisa ser "${PACK_FORMAT}"; nada foi importado.`)
        );
        return { pack: null, issues };
    }
    if (src.schemaVersion !== PACK_SCHEMA_VERSION) {
        issues.push(
            packIssue(
                'E_FIELD_REQUIRED',
                'schemaVersion',
                `"schemaVersion" precisa ser ${PACK_SCHEMA_VERSION}; nada foi importado.`
            )
        );
        return { pack: null, issues };
    }
    const read = makeReader(issues);
    let name = text(src.name);
    if (!name) {
        name = DEFAULT_PACK_NAME;
        read.warn('name', `Pacote sem "name"; usado "${DEFAULT_PACK_NAME}".`);
    }
    const defaults = normalizeDefaults(src.defaults, read);
    const taken = new Map();
    /** Id único no arquivo inteiro (Hives, salas e ligações): o primeiro vale. */
    const claim = (id, path, label) => {
        const first = taken.get(id);
        if (!first) {
            taken.set(id, path);
            return true;
        }
        issues.push(packIssue('E_ID_DUPLICATE', `${path}.id`, `${label} usa o id "${id}", já usado em ${first}; ignorada.`));
        return false;
    };
    const ctx = { read, issues, claim };

    const hiveList = Array.isArray(src.hives) ? src.hives : [];
    if (!hiveList.length)
        issues.push(packIssue('E_FIELD_REQUIRED', 'hives', 'O pacote precisa de ao menos uma Hive em "hives".'));
    const hives = [];
    hiveList.forEach((hiveSrc, hiveIndex) => {
        const path = `hives[${hiveIndex}]`;
        if (!isObject(hiveSrc)) {
            issues.push(packIssue('E_FIELD_REQUIRED', path, 'A Hive precisa ser um objeto; ignorada.'));
            return;
        }
        const id = idOf(hiveSrc.id);
        const hiveName = text(hiveSrc.name);
        if (!id || !hiveName) {
            const missing = [!id && 'id', !hiveName && 'name'].filter(Boolean).join(' e ');
            issues.push(packIssue('E_FIELD_REQUIRED', `${path}.${id ? 'name' : 'id'}`, `Hive sem ${missing}; ignorada.`));
            return;
        }
        if (!claim(id, path, `Hive "${hiveName}"`)) return;
        const parent = hiveSrc.parent === null || hiveSrc.parent === undefined ? null : idOf(hiveSrc.parent);
        if (parent === null && hiveSrc.parent !== null && hiveSrc.parent !== undefined)
            read.warn(`${path}.parent`, `"parent" precisa ser o id de outra Hive ou null; usado null (raiz).`);
        const rooms = [];
        let intro = null;
        const roomList = Array.isArray(hiveSrc.rooms) ? hiveSrc.rooms : [];
        if (has(hiveSrc, 'rooms') && !Array.isArray(hiveSrc.rooms))
            read.warn(`${path}.rooms`, '"rooms" precisa ser uma lista; ignorado.');
        roomList.forEach((roomSrc, roomIndex) => {
            const roomPath = `${path}.rooms[${roomIndex}]`;
            const room = normalizeRoom(roomSrc, roomPath, id, defaults, ctx);
            if (!room) return;
            if (room.intro && intro) {
                issues.push(
                    packIssue(
                        'W_INTRO_MULTIPLE',
                        `${roomPath}.intro`,
                        `Hive "${hiveName}" já tem a intro "${intro.name}"; "${room.name}" fica sem intro.`
                    )
                );
                room.intro = false;
            } else if (room.intro) intro = room;
            rooms.push(room);
        });
        hives.push({ id, name: hiveName, parent, path, rooms });
    });

    const keptHives = pruneHiveTree(hives, issues);
    const seenNames = new Map();
    for (const hive of keptHives) {
        const key = hive.name.toLocaleLowerCase();
        const first = seenNames.get(key);
        if (first)
            issues.push(
                packIssue(
                    'W_HIVE_NAME_REPEATED',
                    `${hive.path}.name`,
                    `Hive "${hive.name}" tem o mesmo nome de ${first.path}; as duas são criadas.`
                )
            );
        else seenNames.set(key, hive);
    }
    crossRoomWarnings(keptHives, issues);

    const endpoints = new Set();
    for (const hive of keptHives) {
        endpoints.add(hive.id);
        for (const room of hive.rooms) endpoints.add(room.id);
    }
    const links = [];
    const linkList = Array.isArray(src.links) ? src.links : [];
    if (has(src, 'links') && !Array.isArray(src.links)) read.warn('links', '"links" precisa ser uma lista; ignorado.');
    linkList.forEach((linkSrc, linkIndex) => {
        const path = `links[${linkIndex}]`;
        const link = normalizeLink(linkSrc, path, ctx);
        if (!link) return;
        const lost = ['from', 'to'].filter((side) => !endpoints.has(link[side]));
        if (lost.length) {
            const names = lost.map((side) => `"${link[side]}"`).join(' e ');
            issues.push(
                packIssue(
                    'E_LINK_TARGET_MISSING',
                    `${path}.${lost[0]}`,
                    `Ligação "${link.id}": ${names} não existe (ou foi ignorado); ligação ignorada.`
                )
            );
            return;
        }
        links.push(link);
    });

    return {
        pack: {
            format: PACK_FORMAT,
            schemaVersion: PACK_SCHEMA_VERSION,
            name,
            defaults,
            hives: keptHives,
            links,
        },
        issues,
    };
}
