/**
 * Modelo do editor de grafo do site (docs/editor.html). Puro: sem DOM, testável em node.
 *
 * O grafo do editor guarda Hives, salas e ligações com uma chave interna (`key`) que nunca
 * muda. As ligações apontam para chaves, não para ids; por isso renomear uma sala troca o
 * `id` dela no arquivo sem quebrar nenhuma ligação. Posições (x, y) ficam só aqui: o formato
 * lumenn-frame-pack v1 não tem campo de posição.
 *
 * As funções mudam o grafo recebido e devolvem `{ ok, ... }` ou `{ ok: false, reason }`.
 * As regras de ligação copiam a lógica de `planPack` (scripts/pack-plan.mjs) para salas:
 * mesma Hive, pai ↔ filha e irmãs; par repetido no mesmo grafo é fundido pelo importador.
 */
import { TRANSITION_TYPES } from './transition-types.mjs';

export const GRAPH_VERSION = 1;
export const MAX_NAME = 120;

/** Texto → id legível: sem acento, minúsculo, só letras, números e hífen. */
export function slugify(text, fallback = 'item') {
    const slug = String(text ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60)
        .replace(/-+$/g, '');
    return slug || fallback;
}

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

export function emptyGraph() {
    return { version: GRAPH_VERSION, name: '', seq: 0, extra: {}, hives: [], rooms: [], links: [] };
}

/** Estado inicial: uma Hive raiz pronta, para o primeiro passo ser "+ Sala". */
export function starterGraph() {
    const graph = emptyGraph();
    graph.name = 'Meu pacote';
    addHive(graph, { name: 'Hive principal' });
    return graph;
}

const nextKey = (graph, prefix) => `${prefix}${++graph.seq}`;
const allItems = (graph) => [...graph.hives, ...graph.rooms, ...graph.links];

/** Id único no arquivo inteiro (Hives, salas e ligações), como exige o formato. */
export function uniqueId(graph, base, exceptKey = null) {
    const taken = new Set(allItems(graph).filter((item) => item.key !== exceptKey).map((item) => item.id));
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n += 1;
    return `${base}-${n}`;
}

function defaultName(list, prefix) {
    const names = new Set(list.map((item) => item.name.toLocaleLowerCase()));
    let n = list.length + 1;
    while (names.has(`${prefix} ${n}`.toLocaleLowerCase())) n += 1;
    return `${prefix} ${n}`;
}

export const hiveByKey = (graph, key) => graph.hives.find((hive) => hive.key === key) ?? null;
export const roomByKey = (graph, key) => graph.rooms.find((room) => room.key === key) ?? null;
export const linkByKey = (graph, key) => graph.links.find((link) => link.key === key) ?? null;
export const childrenOf = (graph, key) => graph.hives.filter((hive) => hive.parent === key);
export const roomsOf = (graph, hiveKey) => graph.rooms.filter((room) => room.hive === hiveKey);
export const linksOfRoom = (graph, roomKey) =>
    graph.links.filter((link) => link.from === roomKey || link.to === roomKey);

/** Troca o nome e refaz o id a partir dele. Nome vazio é recusado (o importador descartaria). */
function rename(graph, item, name, fallback) {
    const value = clean(name).slice(0, MAX_NAME);
    if (!value) return { ok: false, reason: 'O nome não pode ficar vazio.' };
    item.name = value;
    item.id = uniqueId(graph, slugify(value, fallback), item.key);
    return { ok: true };
}

/* ---------------- Hives ---------------- */

export function addHive(graph, { name = '', parent = null } = {}) {
    if (parent !== null) {
        const host = hiveByKey(graph, parent);
        if (!host) return { ok: false, reason: 'A Hive pai não existe.' };
        if (host.parent !== null)
            return { ok: false, reason: 'Uma mini Hive não pode ter outra dentro. O formato usa no máximo 2 níveis.' };
    }
    const label = clean(name) || defaultName(graph.hives, parent ? 'Mini Hive' : 'Hive');
    const hive = { key: nextKey(graph, 'h'), id: '', name: '', parent, extra: {} };
    graph.hives.push(hive);
    rename(graph, hive, label, 'hive');
    return { ok: true, hive };
}

export function renameHive(graph, key, name) {
    const hive = hiveByKey(graph, key);
    return hive ? rename(graph, hive, name, 'hive') : { ok: false, reason: 'Hive não encontrada.' };
}

/** Mudar a Hive pai. Recusa o que o importador não aceita e o que quebraria ligações. */
export function setHiveParent(graph, key, parent) {
    const hive = hiveByKey(graph, key);
    if (!hive) return { ok: false, reason: 'Hive não encontrada.' };
    const target = parent || null;
    if (target === hive.parent) return { ok: true };
    if (target !== null) {
        if (target === key) return { ok: false, reason: 'Uma Hive não pode ficar dentro dela mesma.' };
        const host = hiveByKey(graph, target);
        if (!host) return { ok: false, reason: 'A Hive pai não existe.' };
        if (host.parent !== null)
            return { ok: false, reason: 'Só uma Hive raiz pode ter mini Hives. O formato usa no máximo 2 níveis.' };
        if (childrenOf(graph, key).length)
            return {
                ok: false,
                reason: 'Esta Hive tem mini Hives dentro. Ela não pode virar mini Hive (seriam 3 níveis).',
            };
    }
    const trial = structuredClone(graph);
    hiveByKey(trial, key).parent = target;
    const before = new Set(auditLinks(graph).filter((r) => !r.ok).map((r) => r.link.key));
    const broken = auditLinks(trial).filter((r) => !r.ok && !before.has(r.link.key));
    if (broken.length)
        return {
            ok: false,
            reason: `Essa mudança quebraria ${broken.length} ligação(ões). Apague essas ligações antes.`,
            broken: broken.map((r) => r.link.key),
        };
    hive.parent = target;
    return { ok: true };
}

/** O que some junto ao apagar a Hive (para a confirmação). */
export function hiveFootprint(graph, key) {
    const hiveKeys = [key, ...childrenOf(graph, key).map((hive) => hive.key)];
    const roomKeys = new Set(graph.rooms.filter((room) => hiveKeys.includes(room.hive)).map((room) => room.key));
    const links = graph.links.filter((link) => roomKeys.has(link.from) || roomKeys.has(link.to));
    return { hiveKeys, children: hiveKeys.length - 1, rooms: roomKeys.size, links: links.length, roomKeys };
}

/** Apaga a Hive, as mini Hives dela, as salas e as ligações dessas salas. */
export function removeHive(graph, key) {
    if (!hiveByKey(graph, key)) return { ok: false, reason: 'Hive não encontrada.' };
    const { hiveKeys, roomKeys, children, rooms, links } = hiveFootprint(graph, key);
    graph.links = graph.links.filter((link) => !roomKeys.has(link.from) && !roomKeys.has(link.to));
    graph.rooms = graph.rooms.filter((room) => !roomKeys.has(room.key));
    graph.hives = graph.hives.filter((hive) => !hiveKeys.includes(hive.key));
    return { ok: true, children, rooms, links };
}

/* ---------------- Salas ---------------- */

const ROOM_TEXT = ['image', 'sceneName', 'narration', 'emotion', 'gmNote', 'fallback', 'music'];

export function addRoom(graph, hiveKey, { name = '', x = 40, y = 40 } = {}) {
    if (!hiveByKey(graph, hiveKey)) return { ok: false, reason: 'Escolha uma Hive antes.' };
    const room = {
        key: nextKey(graph, 'r'),
        id: '',
        name: '',
        hive: hiveKey,
        source: 'image',
        image: '',
        sceneName: '',
        intro: false,
        narration: '',
        emotion: '',
        gmNote: '',
        fallback: '',
        music: '',
        extra: {},
        x: Math.max(0, Math.round(x)),
        y: Math.max(0, Math.round(y)),
    };
    graph.rooms.push(room);
    rename(graph, room, clean(name) || defaultName(graph.rooms.slice(0, -1), 'Sala'), 'sala');
    return { ok: true, room };
}

export function updateRoom(graph, key, patch = {}) {
    const room = roomByKey(graph, key);
    if (!room) return { ok: false, reason: 'Sala não encontrada.' };
    if ('name' in patch) {
        const result = rename(graph, room, patch.name, 'sala');
        if (!result.ok) return result;
    }
    if ('source' in patch) room.source = patch.source === 'scene' ? 'scene' : 'image';
    for (const field of ROOM_TEXT) if (field in patch) room[field] = typeof patch[field] === 'string' ? patch[field] : '';
    if ('intro' in patch) {
        room.intro = patch.intro === true;
        // Uma intro por Hive: marcar esta desmarca as outras.
        if (room.intro) for (const other of roomsOf(graph, room.hive)) if (other !== room) other.intro = false;
    }
    return { ok: true, room };
}

export function moveRoom(graph, key, x, y) {
    const room = roomByKey(graph, key);
    if (!room) return { ok: false };
    room.x = Math.max(0, Math.round(Number(x) || 0));
    room.y = Math.max(0, Math.round(Number(y) || 0));
    return { ok: true };
}

/** A sala vira nó pendente no Foundry (sem imagem e sem cena)? */
export function isPending(room) {
    if (room.source === 'scene') return !clean(room.sceneName);
    // Imagem de compêndio ({ pack, entry }) vinda de um JSON importado fica em extra.image.
    return !clean(room.image) && !isCompendiumImage(room.extra?.image);
}

export function isCompendiumImage(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value) && !!value.pack && value.entry != null;
}

export function removeRoom(graph, key) {
    if (!roomByKey(graph, key)) return { ok: false, reason: 'Sala não encontrada.' };
    const before = graph.links.length;
    graph.links = graph.links.filter((link) => link.from !== key && link.to !== key);
    graph.rooms = graph.rooms.filter((room) => room.key !== key);
    return { ok: true, links: before - graph.links.length };
}

/* ---------------- Ligações ---------------- */

const quote = (text) => `«${text}»`;

/**
 * Onde o importador põe a ligação (mesma lógica de `planPack`, só com salas):
 * o grafo onde as duas pontas aparecem e os nós de cada ponta. Sala de mini Hive, vista do
 * grafo do pai, aparece como o nó Hive (`hive:<key>`) e a aresta passa a ter sentido.
 */
export function linkPlacement(graph, fromKey, toKey) {
    const fromRoom = roomByKey(graph, fromKey);
    const toRoom = roomByKey(graph, toKey);
    if (!fromRoom || !toRoom) return { ok: false, code: 'missing', reason: 'Uma das salas não existe mais.' };
    const parentOf = (hiveKey) => {
        const parent = hiveByKey(graph, hiveKey)?.parent ?? null;
        return parent && hiveByKey(graph, parent) ? parent : null;
    };
    const placeIn = (room, graphKey) => {
        if (room.hive === graphKey) return { node: `room:${room.key}`, via: null };
        if (parentOf(room.hive) === graphKey) return { node: `hive:${room.hive}`, via: room.hive };
        return null;
    };
    const candidates = [
        ...new Set([fromRoom.hive, toRoom.hive, parentOf(fromRoom.hive), parentOf(toRoom.hive)]),
    ].filter(Boolean);
    for (const graphKey of candidates) {
        const a = placeIn(fromRoom, graphKey);
        const b = placeIn(toRoom, graphKey);
        if (!a || !b) continue;
        if (a.node === b.node) break;
        const directed = !!(a.via || b.via);
        const pair = directed ? `${a.node}>${b.node}` : [a.node, b.node].sort().join('~');
        return { ok: true, graphKey, a, b, directed, pairKey: `${graphKey}|${pair}` };
    }
    const where = (room) => `${quote(room.name)} (Hive ${quote(hiveByKey(graph, room.hive)?.name ?? '?')})`;
    return {
        ok: false,
        code: 'cross-level',
        reason: `${where(fromRoom)} e ${where(toRoom)} estão em níveis que não se tocam. Dá para ligar salas da mesma Hive, uma Hive com a mini Hive dela, ou mini Hives irmãs.`,
    };
}

/** A ligação de `fromKey` para `toKey` pode existir? `ignoreKey` = ligação a não contar. */
export function linkCheck(graph, fromKey, toKey, ignoreKey = null, links = graph.links) {
    if (fromKey === toKey) return { ok: false, code: 'self', reason: 'Uma sala não pode ligar com ela mesma.' };
    const place = linkPlacement(graph, fromKey, toKey);
    if (!place.ok) return place;
    for (const other of links) {
        if (other.key === ignoreKey) continue;
        const otherPlace = linkPlacement(graph, other.from, other.to);
        if (!otherPlace.ok || otherPlace.pairKey !== place.pairKey) continue;
        const fromRoom = roomByKey(graph, fromKey);
        const toRoom = roomByKey(graph, toKey);
        if (!place.directed)
            return {
                ok: false,
                code: 'duplicate',
                existing: other.key,
                reason: `${quote(fromRoom.name)} e ${quote(toRoom.name)} já estão ligadas. Uma ligação já vale nos dois sentidos.`,
            };
        const side = (end, room) =>
            end.via ? `a mini Hive ${quote(hiveByKey(graph, end.via).name)}` : quote(room.name);
        const hint =
            place.a.via && place.b.via
                ? 'Entre duas mini Hives irmãs cabe uma ligação em cada sentido.'
                : 'Para chegar a outra sala da mini Hive, ligue de outra sala de origem ou ligue as salas por dentro da mini Hive.';
        return {
            ok: false,
            code: 'duplicate',
            existing: other.key,
            reason: `Já existe uma ligação de ${side(place.a, fromRoom)} para ${side(place.b, toRoom)}. O módulo juntaria as duas numa só. ${hint}`,
        };
    }
    return { ok: true, placement: place };
}

export function addLink(graph, fromKey, toKey) {
    const check = linkCheck(graph, fromKey, toKey);
    if (!check.ok) return check;
    const from = roomByKey(graph, fromKey);
    const to = roomByKey(graph, toKey);
    const link = {
        key: nextKey(graph, 'l'),
        id: '',
        from: fromKey,
        to: toKey,
        label: '',
        condition: '',
        transitionType: '',
        transitionDuration: null,
        oneWay: false,
        extra: {},
    };
    link.id = uniqueId(graph, slugify(`${from.id}-${to.id}`, 'ligacao'));
    graph.links.push(link);
    return { ok: true, link };
}

/** Segundos ≥ 0 ou null (vazio, texto ou negativo não entram no arquivo). */
export function parseSeconds(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = typeof value === 'number' ? value : Number.parseFloat(String(value).replace(',', '.'));
    return Number.isFinite(number) && number >= 0 ? number : null;
}

export function updateLink(graph, key, patch = {}) {
    const link = linkByKey(graph, key);
    if (!link) return { ok: false, reason: 'Ligação não encontrada.' };
    if ('label' in patch) link.label = typeof patch.label === 'string' ? patch.label : '';
    if ('condition' in patch) link.condition = typeof patch.condition === 'string' ? patch.condition : '';
    if ('transitionType' in patch)
        link.transitionType = TRANSITION_TYPES.includes(patch.transitionType) ? patch.transitionType : '';
    if ('transitionDuration' in patch) link.transitionDuration = parseSeconds(patch.transitionDuration);
    if ('oneWay' in patch) link.oneWay = patch.oneWay === true;
    return { ok: true, link };
}

export function removeLink(graph, key) {
    const before = graph.links.length;
    graph.links = graph.links.filter((link) => link.key !== key);
    return { ok: before !== graph.links.length };
}

/** Salas que podem receber ligação de `fromKey`, com o motivo das que não podem. */
export function linkTargets(graph, fromKey) {
    return graph.rooms
        .filter((room) => room.key !== fromKey)
        .map((room) => ({ room, check: linkCheck(graph, fromKey, room.key) }));
}

/** Confere todas as ligações na ordem do arquivo (a primeira de um par vale, como no importador). */
export function auditLinks(graph) {
    const seen = [];
    return graph.links.map((link) => {
        const check = linkCheck(graph, link.from, link.to, link.key, seen);
        seen.push(link);
        return { link, ...check };
    });
}

/* ---------------- Rascunho salvo ---------------- */

const str = (value) => (typeof value === 'string' ? value : '');
const num = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

/**
 * Rascunho do localStorage → grafo seguro, ou null se não serve. Nunca lança.
 * Itens quebrados saem; ids repetidos são refeitos; ligações proibidas saem.
 * @returns {{ graph: object, dropped: number } | null}
 */
export function normalizeGraph(raw) {
    try {
        if (!raw || typeof raw !== 'object' || raw.version !== GRAPH_VERSION) return null;
        if (![raw.hives, raw.rooms, raw.links].every(Array.isArray)) return null;
        const graph = emptyGraph();
        graph.name = str(raw.name).slice(0, MAX_NAME);
        let dropped = 0;
        const keys = new Set();
        const keyOk = (key) => typeof key === 'string' && key && !keys.has(key) && (keys.add(key), true);
        const named = (item) => item && typeof item === 'object' && clean(item.name);

        for (const hive of raw.hives) {
            if (!named(hive) || !keyOk(hive.key)) {
                dropped += 1;
                continue;
            }
            graph.hives.push({ key: hive.key, id: '', name: clean(hive.name).slice(0, MAX_NAME), parent: str(hive.parent) || null });
        }
        // Pai precisa existir e ser raiz; senão a Hive vira raiz (nunca 3 níveis).
        for (const hive of graph.hives) {
            const host = hive.parent && hiveByKey(graph, hive.parent);
            if (!host || host === hive) hive.parent = null;
        }
        for (const hive of graph.hives) {
            const host = hive.parent && hiveByKey(graph, hive.parent);
            if (host && host.parent !== null) hive.parent = null;
        }
        for (const room of raw.rooms) {
            if (!named(room) || !keyOk(room.key) || !hiveByKey(graph, room.hive)) {
                dropped += 1;
                continue;
            }
            graph.rooms.push({
                key: room.key,
                id: '',
                name: clean(room.name).slice(0, MAX_NAME),
                hive: room.hive,
                source: room.source === 'scene' ? 'scene' : 'image',
                image: str(room.image),
                sceneName: str(room.sceneName),
                intro: room.intro === true,
                narration: str(room.narration),
                emotion: str(room.emotion),
                gmNote: str(room.gmNote),
                fallback: str(room.fallback),
                music: str(room.music),
                x: Math.max(0, num(room.x, 40)),
                y: Math.max(0, num(room.y, 40)),
            });
        }
        for (const hive of graph.hives) {
            let intro = false;
            for (const room of roomsOf(graph, hive.key)) {
                if (room.intro && intro) room.intro = false;
                else if (room.intro) intro = true;
            }
        }
        for (const link of raw.links) {
            if (!link || typeof link !== 'object' || !keyOk(link.key) || !roomByKey(graph, link.from) || !roomByKey(graph, link.to)) {
                dropped += 1;
                continue;
            }
            graph.links.push({
                key: link.key,
                id: clean(link.id),
                from: link.from,
                to: link.to,
                label: str(link.label),
                condition: str(link.condition),
                transitionType: TRANSITION_TYPES.includes(link.transitionType) ? link.transitionType : '',
                transitionDuration: parseSeconds(link.transitionDuration),
                oneWay: link.oneWay === true,
            });
        }
        // Ids: refeitos do nome (Hives e salas) ou mantidos se únicos (ligações).
        for (const item of [...graph.hives, ...graph.rooms])
            item.id = uniqueId(graph, slugify(item.name, graph.hives.includes(item) ? 'hive' : 'sala'), item.key);
        for (const link of graph.links) link.id = uniqueId(graph, slugify(link.id, 'ligacao'), link.key);
        const bad = new Set(auditLinks(graph).filter((r) => !r.ok).map((r) => r.link.key));
        dropped += bad.size;
        graph.links = graph.links.filter((link) => !bad.has(link.key));
        graph.seq = Math.max(
            num(raw.seq, 0),
            ...allItems(graph).map((item) => Number.parseInt(item.key.replace(/^\D+/, ''), 10) || 0)
        );
        return { graph, dropped };
    } catch {
        return null;
    }
}
