/**
 * Plano do pacote (lumenn-frame-pack v1), puro: pacote validado (`validatePack`) + recursos
 * já resolvidos no Foundry viram grafos novos para `LumennGraphStore.importGraphs`.
 * Só preenche recursos que já existem: Hive, nó `hive-ref`, cena, áudio, nota, FLOW/AUDIO e
 * portas. Nada de câmera, tela ou mecânica nova. Falha de um item vira aviso; o resto segue.
 *
 * planPack(pack, resolved, newId, options) → { graphs, created, issues }
 *  - resolved = { rooms: { [roomId]: { sceneId, sceneName, reused, error, missingPortraits? } },
 *                 audio: { [roomId]: { music: {type,id,name}|null, sfx: [{type,id,name}] } } }
 *  - options = { transitionDefaults, nodeDefaults(type), knownTransitionTypes, existingGraphNames }
 */
import { FILM_EFFECTS, FILM_PREFIX } from './film-transitions.mjs';
import { packIssue } from './pack-schema.mjs';

/** Mesmo formato de `LumennSettings.getTransitionDefaults()`; vale quando o mundo não manda. */
const WORLD_TRANSITION = Object.freeze({
    sceneType: 'fade',
    sceneDuration: 1000,
    dipColor: '#000000',
    audioMode: 'auto',
    crossfade: 3000,
    fadeIn: 1000,
    fadeOut: 1000,
    curve: 'linear',
});

/** Mesmo formato de `LumennSettings.getNodeDefaults(type)`. */
const NODE_STYLE = Object.freeze({
    scene: Object.freeze({ color: '#c8a84b', size: 'normal' }),
    audio: Object.freeze({ color: '#2dd4bf', size: 'normal' }),
    note: Object.freeze({ color: '#73707c', size: 'normal' }),
});
const HIVE_REF_STYLE = Object.freeze({ color: '#8b5cf6', size: 'normal' });

/** Tamanho do cartão no editor, [largura, altura], por tipo e `size`. */
const CARD = Object.freeze({
    scene: Object.freeze({ compact: [230, 160], normal: [320, 215], large: [400, 260] }),
    audio: Object.freeze({ compact: [210, 130], normal: [285, 165], large: [360, 205] }),
    note: Object.freeze({ compact: [200, 130], normal: [260, 170], large: [340, 220] }),
});

export const PACK_LAYOUT = Object.freeze({ originX: 100, originY: 100, gapX: 120, gapY: 80, satelliteGap: 20 });

const FOUNDRY_TRANSITIONS = [
    'crosshatch',
    'dots',
    'fade',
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
];
const LUMENN_TRANSITIONS = [
    'lumenn-zoom-in',
    'lumenn-zoom-out',
    'lumenn-cross-dissolve',
    'lumenn-bounce-in',
    'lumenn-slide',
    'lumenn-pixelate',
    'lumenn-dip-black',
    'lumenn-dip-white',
    'lumenn-glitch',
];

/** Tipos de transição de cena que o módulo sabe tocar (básicos, cinema, Foundry e LUMENN). */
export const KNOWN_TRANSITION_TYPES = Object.freeze([
    ...new Set([
        'cut',
        'fade',
        'dip',
        ...FILM_EFFECTS.map((effect) => `${FILM_PREFIX}${effect.id}`),
        ...FOUNDRY_TRANSITIONS,
        ...LUMENN_TRANSITIONS,
    ]),
]);

const PACE_LABEL = Object.freeze({ slow: 'lento', steady: 'constante', fast: 'rápido' });
const SCALE_LABEL = Object.freeze({ wide: 'aberto', medium: 'médio', close: 'fechado' });
const TIME_LABEL = Object.freeze({ flashback: 'flashback', present: 'presente', flashforward: 'flashforward' });
const AUDIO_TYPES = new Set(['playlist', 'track']);
const NOTE_NAMES_SHOWN = 5;

/** Tamanho [w, h] do cartão do nó no editor. `hive-ref` usa o tamanho de cena. */
export function nodeSize(node) {
    const table = CARD[node?.type === 'hive-ref' ? 'scene' : node?.type] ?? CARD.scene;
    return table[node?.size] ?? table.normal;
}

/** Copia `fallback` e sobrepõe só os valores definidos de `value`. */
function withFallback(value, fallback) {
    const out = { ...fallback };
    for (const [key, entry] of Object.entries(value ?? {})) {
        if (entry !== undefined && entry !== null) out[key] = entry;
    }
    return out;
}

const joinParts = (...parts) => parts.filter(Boolean).join(' · ');

/** Sugestão de corte (texto da Nota GM; não muda a ligação): tempo primeiro, depois ritmo. */
function suggestedTransition(room) {
    if (room.time === 'flashback') return 'film:dream (flashback)';
    if (room.time === 'flashforward') return 'film:flash (flashforward)';
    const pace = room.beat?.pace;
    if (pace === 'slow') return 'fade de 2 s (ritmo lento)';
    if (pace === 'steady') return 'fade de 1 s (ritmo constante)';
    if (pace === 'fast') return 'cut (ritmo rápido)';
    return null;
}

/** Linhas da Nota GM da sala, na ordem de leitura do mestre. Vazio = sala sem nota. */
function gmNoteLines(room, res, linkLines) {
    const lines = [];
    const add = (line) => {
        if (line) lines.push(line);
    };
    add(room.narration && `Narração: ${room.narration}`);
    add(room.tryHint && `Você pode tentar: ${room.tryHint}`);
    add(
        joinParts(
            room.beat?.emotion && `Emoção: ${room.beat.emotion}`,
            room.beat?.pace && `Ritmo: ${PACE_LABEL[room.beat.pace] ?? room.beat.pace}`
        )
    );
    add(
        joinParts(
            room.shot?.scale && `Plano: ${SCALE_LABEL[room.shot.scale] ?? room.shot.scale}`,
            room.shot?.focus && `Foco: ${room.shot.focus}`
        )
    );
    add(
        joinParts(
            room.palette?.length && `Paleta: ${room.palette.join(', ')}`,
            room.motif && `Motivo: ${room.motif}`
        )
    );
    add(
        joinParts(
            room.time && `Tempo: ${TIME_LABEL[room.time] ?? room.time}`,
            room.offscreen && `Fora do quadro: ${room.offscreen}`
        )
    );
    if (room.rules?.length) lines.push('Leis do lugar:', ...room.rules.map((rule) => `- ${rule}`));
    const missing = new Set(Array.isArray(res?.missingPortraits) ? res.missingPortraits : []);
    const portraits = (room.portraits ?? []).filter((path) => !missing.has(path));
    if (portraits.length) lines.push('Retratos:', ...portraits.map((path) => `- ${path}`));
    const suggestion = suggestedTransition(room);
    if (suggestion) lines.push(`Transição sugerida: ${suggestion}`);
    if (linkLines?.length) lines.push('Ligações:', ...linkLines.map((line) => `- ${line}`));
    add(room.fallback && `Se a mídia falhar: ${room.fallback}`);
    add(room.gmNote && `Nota do mestre: ${room.gmNote}`);
    const ref = joinParts(
        room.ref?.local && `local ${room.ref.local}`,
        room.ref?.scene && `cena ${room.ref.scene}`,
        room.ref?.beat && `beat ${room.ref.beat}`
    );
    // A referência sozinha não justifica uma nota; só acompanha conteúdo de verdade.
    if (lines.length && ref) lines.push(`Referência: ${ref}`);
    return lines;
}

/**
 * Camadas a partir da sala de pouso: BFS pelo FLOW (sem sentido) dá a coluna; cada bloco é o
 * cartão principal com seus satélites (nota, áudio) numa fileira embaixo. Coluna com a largura
 * do maior bloco, blocos empilhados: nenhum cartão encosta em outro. Muda `position` no lugar.
 */
function layoutGraph(mains, satellitesOf, edges, startId) {
    const { originX, originY, gapX, gapY, satelliteGap } = PACK_LAYOUT;
    const byId = new Map(mains.map((node) => [node.id, node]));
    const adjacent = new Map(mains.map((node) => [node.id, []]));
    for (const edge of edges) {
        if (edge.type !== 'flow' || !adjacent.has(edge.from) || !adjacent.has(edge.to)) continue;
        adjacent.get(edge.from).push(edge.to);
        adjacent.get(edge.to).push(edge.from);
    }
    const start = byId.get(startId);
    const order = start ? [start, ...mains.filter((node) => node !== start)] : mains;
    const columns = [];
    const seen = new Set();
    for (const root of order) {
        if (seen.has(root.id)) continue;
        seen.add(root.id);
        const queue = [[root.id, 0]];
        while (queue.length) {
            const [id, depth] = queue.shift();
            (columns[depth] ??= []).push(id);
            for (const next of adjacent.get(id)) {
                if (seen.has(next)) continue;
                seen.add(next);
                queue.push([next, depth + 1]);
            }
        }
    }
    let x = originX;
    for (const column of columns) {
        const blocks = column.map((id) => {
            const node = byId.get(id);
            const [w, h] = nodeSize(node);
            const satellites = satellitesOf(node.id);
            const sizes = satellites.map(nodeSize);
            const rowWidth =
                sizes.reduce((sum, [sw]) => sum + sw, 0) + Math.max(0, sizes.length - 1) * satelliteGap;
            const rowHeight = Math.max(0, ...sizes.map(([, sh]) => sh));
            return {
                node,
                satellites,
                sizes,
                mainHeight: h,
                width: Math.max(w, rowWidth),
                height: h + (satellites.length ? satelliteGap + rowHeight : 0),
            };
        });
        let y = originY;
        for (const block of blocks) {
            block.node.position = { x, y };
            let sx = x;
            const sy = y + block.mainHeight + satelliteGap;
            block.satellites.forEach((satellite, index) => {
                satellite.position = { x: sx, y: sy };
                sx += block.sizes[index][0] + satelliteGap;
            });
            y += block.height + gapY;
        }
        x += Math.max(...blocks.map((block) => block.width)) + gapX;
    }
}

/**
 * Monta os grafos do pacote. Toda Hive (raiz inclusa) vira storyboard Hive; Hive com `parent`
 * vira nó `hive-ref` no grafo do pai. Ligações: mesma Hive, pai↔filho e irmãs; o resto é
 * `E_LINK_CROSS_LEVEL`. Portas como `planGroupToHive`: entrada por sala-alvo, saída por aresta.
 */
export function planPack(pack, resolved, newId, options = {}) {
    const graphs = [];
    const created = [];
    const issues = [];
    if (!pack || !Array.isArray(pack.hives) || typeof newId !== 'function') return { graphs, created, issues };

    const world = withFallback(options.transitionDefaults, WORLD_TRANSITION);
    const styleOf = (type) =>
        withFallback(typeof options.nodeDefaults === 'function' ? options.nodeDefaults(type) : null, NODE_STYLE[type]);
    const known = new Set(
        Array.isArray(options.knownTransitionTypes) ? options.knownTransitionTypes : KNOWN_TRANSITION_TYPES
    );
    const existingNames = new Set(
        (Array.isArray(options.existingGraphNames) ? options.existingGraphNames : [])
            .filter((name) => typeof name === 'string')
            .map((name) => name.toLocaleLowerCase())
    );
    const style = { scene: styleOf('scene'), audio: styleOf('audio'), note: styleOf('note') };
    const roomsResolved = resolved?.rooms ?? {};
    const audioResolved = resolved?.audio ?? {};

    const hives = pack.hives.filter((hive) => hive?.id);
    const hiveById = new Map(hives.map((hive) => [hive.id, hive]));
    const homeOf = new Map();
    const roomById = new Map();
    for (const hive of hives) {
        for (const room of hive.rooms ?? []) {
            roomById.set(room.id, room);
            homeOf.set(room.id, hive.id);
        }
    }
    const parentOf = (hiveId) => {
        const parent = hiveById.get(hiveId)?.parent ?? null;
        return parent && hiveById.has(parent) ? parent : null;
    };
    const landingOf = (hive) => (hive.rooms ?? []).find((room) => room.intro) ?? hive.rooms?.[0] ?? null;
    const makeNode = (type, look, data) => ({
        id: newId('node'),
        type,
        parentId: null,
        position: { x: 0, y: 0 },
        color: look.color,
        size: look.size,
        notes: '',
        data,
    });

    /* 1. Um grafo Hive por Hive do arquivo, com as salas. */
    const plans = new Map();
    for (const hive of hives) {
        if (hive.parent && !hiveById.has(hive.parent))
            issues.push(
                packIssue(
                    'E_PARENT_MISSING',
                    `${hive.path}.parent`,
                    `Hive "${hive.name}": "parent" "${hive.parent}" não está no plano; criada como raiz.`
                )
            );
        if (existingNames.has(hive.name.toLocaleLowerCase()))
            issues.push(
                packIssue(
                    'W_HIVE_NAME_REPEATED',
                    `${hive.path}.name`,
                    `Já existe um storyboard "${hive.name}" no mundo; a Hive nova é criada com o mesmo nome.`
                )
            );
        const plan = {
            hive,
            graphId: newId('graph'),
            roomNodes: new Map(),
            refNodes: new Map(),
            mains: [],
            notes: new Map(),
            audio: new Map(),
            audioByKey: new Map(),
            audioEdgeKeys: new Set(),
            flowEdges: [],
            audioEdges: [],
            pairs: new Map(),
            entries: new Map(),
            exits: [],
            linkLines: new Map(),
        };
        plans.set(hive.id, plan);
        created.push({ kind: 'hive', id: plan.graphId, name: hive.name, path: hive.path });
        for (const room of hive.rooms ?? []) {
            const res = roomsResolved[room.id] ?? null;
            const sceneId = res?.sceneId || null;
            const data = { sceneId, title: room.name, visitable: room.visitable === true };
            if (!sceneId) data.pendingName = res?.sceneName || room.sceneName || room.name;
            const node = makeNode('scene', { ...style.scene, color: room.palette?.[0] ?? style.scene.color }, data);
            plan.roomNodes.set(room.id, node);
            plan.mains.push(node);
            created.push({ kind: 'room', id: node.id, name: room.name, path: room.path, pending: !sceneId });
            if (sceneId)
                created.push({
                    kind: 'scene',
                    id: sceneId,
                    name: res.sceneName || room.sceneName || room.name,
                    path: room.path,
                    reused: res.reused === true,
                });
        }
    }

    /* 2. Mini Hive = nó `hive-ref` no grafo do pai. */
    for (const hive of hives) {
        const parent = parentOf(hive.id);
        if (!parent) continue;
        const ref = makeNode('hive-ref', HIVE_REF_STYLE, { graphId: plans.get(hive.id).graphId, portId: null });
        plans.get(parent).refNodes.set(hive.id, ref);
        plans.get(parent).mains.push(ref);
    }

    /* 3. Áudio resolvido: um nó por recurso e papel no grafo, AUDIO até cada sala que o usa. */
    for (const hive of hives) {
        const plan = plans.get(hive.id);
        for (const room of hive.rooms ?? []) {
            const res = audioResolved[room.id];
            const uses = [];
            if (res?.music) uses.push({ role: 'music', ref: res.music, path: `${room.path}.audio.music` });
            if (Array.isArray(res?.sfx))
                for (const ref of res.sfx) uses.push({ role: 'sfx', ref, path: ref?.path ?? `${room.path}.audio.sfx` });
            const roomNode = plan.roomNodes.get(room.id);
            for (const { role, ref, path } of uses) {
                if (!ref?.id || !AUDIO_TYPES.has(ref.type)) continue;
                const key = `${role}|${ref.type}|${ref.id}`;
                let audioNode = plan.audioByKey.get(key);
                if (!audioNode) {
                    audioNode = makeNode('audio', style.audio, {
                        audioRole: role,
                        audioType: ref.type,
                        audioId: ref.id,
                        volume: 0.75,
                        loop: role !== 'sfx',
                        fadeIn: null,
                        fadeOut: null,
                    });
                    plan.audioByKey.set(key, audioNode);
                    if (!plan.audio.has(roomNode.id)) plan.audio.set(roomNode.id, []);
                    plan.audio.get(roomNode.id).push(audioNode);
                    created.push({ kind: 'audio', id: audioNode.id, name: ref.name || ref.id, path });
                }
                const edgeKey = `${audioNode.id}>${roomNode.id}`;
                if (plan.audioEdgeKeys.has(edgeKey)) continue;
                plan.audioEdgeKeys.add(edgeKey);
                plan.audioEdges.push({ id: newId('edge'), type: 'audio', from: audioNode.id, to: roomNode.id });
            }
        }
    }

    /* 4. Ligações FLOW. */
    const packDefault = pack.defaults?.transition ?? {};
    let defaultType = world.sceneType;
    if (packDefault.type) {
        if (known.has(packDefault.type)) defaultType = packDefault.type;
        else
            issues.push(
                packIssue(
                    'W_TRANSITION_UNKNOWN',
                    'defaults.transition.type',
                    `Transição padrão "${packDefault.type}" não existe neste módulo; usado "${world.sceneType}".`
                )
            );
    }
    const transitionFor = (link) => {
        const asked = link.transition?.type ?? null;
        let type = defaultType;
        if (asked && known.has(asked)) type = asked;
        else if (asked)
            issues.push(
                packIssue(
                    'W_TRANSITION_UNKNOWN',
                    `${link.path}.transition.type`,
                    `Ligação "${link.id}": transição "${asked}" não existe neste módulo; usado "${defaultType}".`
                )
            );
        const secs = link.transition?.duration ?? packDefault.duration ?? null;
        return {
            scope: 'both',
            scene: {
                type,
                duration: Number.isFinite(secs) ? Math.round(secs * 1000) : world.sceneDuration,
                color: world.dipColor,
            },
            audio: {
                mode: world.audioMode,
                crossfadeDuration: world.crossfade,
                fadeInDuration: world.fadeIn,
                fadeOutDuration: world.fadeOut,
                curve: world.curve,
            },
        };
    };
    const endpointOf = (link, side) => {
        const id = link[side];
        const room = roomById.get(id);
        if (room) return { kind: 'room', home: homeOf.get(id), room, label: room.name };
        const hive = hiveById.get(id);
        const path = `${link.path}.${side}`;
        if (!hive)
            return {
                error: packIssue('E_LINK_TARGET_MISSING', path, `Ligação "${link.id}": "${id}" não existe; ligação ignorada.`),
            };
        const landing = landingOf(hive);
        if (!landing)
            return {
                error: packIssue(
                    'E_LINK_TARGET_MISSING',
                    path,
                    `Ligação "${link.id}": a Hive "${hive.name}" não tem salas para receber a ligação; ligação ignorada.`
                ),
            };
        return { kind: 'hive', home: parentOf(hive.id), hiveId: hive.id, room: landing, label: hive.name };
    };
    /** Como o ponto aparece no grafo `graphKey`: o próprio nó, ou o `hive-ref` da Hive filha. */
    const placeIn = (point, graphKey) => {
        if (!graphKey) return null;
        if (point.kind === 'hive')
            return point.home === graphKey
                ? { nodeId: plans.get(graphKey).refNodes.get(point.hiveId).id, via: point.hiveId, room: point.room, label: point.label }
                : null;
        if (point.home === graphKey)
            return { nodeId: plans.get(graphKey).roomNodes.get(point.room.id).id, via: null, room: point.room, label: point.label };
        if (parentOf(point.home) === graphKey)
            return {
                nodeId: plans.get(graphKey).refNodes.get(point.home).id,
                via: point.home,
                room: point.room,
                label: hiveById.get(point.home).name,
            };
        return null;
    };
    /** Linha de ligação na Nota GM da sala de origem. `mergedInto` = id da ligação que ficou com o caminho. */
    const linkNote = (point, target, link, mergedInto = null) => {
        const reason = link.transition?.reason;
        if (!reason && !link.condition) return false;
        const host = plans.get(homeOf.get(point.room.id));
        const line = joinParts(
            mergedInto ? `[fundida em ${mergedInto}] → ${target.label}` : `→ ${target.label}`,
            reason && `Por quê: ${reason}`,
            link.condition && `Condição: ${link.condition}`
        );
        if (!host.linkLines.has(point.room.id)) host.linkLines.set(point.room.id, []);
        host.linkLines.get(point.room.id).push(line);
        return true;
    };
    for (const link of Array.isArray(pack.links) ? pack.links : []) {
        const from = endpointOf(link, 'from');
        const to = endpointOf(link, 'to');
        if (from.error || to.error) {
            issues.push(from.error ?? to.error);
            continue;
        }
        const candidates = [...new Set([from.home, to.home, parentOf(from.home), parentOf(to.home)])].filter(Boolean);
        let graphKey = null;
        let a = null;
        let b = null;
        for (const key of candidates) {
            a = placeIn(from, key);
            b = placeIn(to, key);
            if (a && b) {
                graphKey = key;
                break;
            }
        }
        if (!graphKey) {
            issues.push(
                packIssue(
                    'E_LINK_CROSS_LEVEL',
                    link.path,
                    `Ligação "${link.id}": "${from.label}" e "${to.label}" estão em níveis que não se tocam (v1 liga só mesma Hive, pai↔filho e irmãs); ligação ignorada.`
                )
            );
            continue;
        }
        if (a.nodeId === b.nodeId) {
            issues.push(
                packIssue(
                    'E_LINK_CROSS_LEVEL',
                    link.path,
                    `Ligação "${link.id}": "${from.label}" e "${to.label}" caem no mesmo nó Hive (a Hive e uma sala dela); ligação ignorada.`
                )
            );
            continue;
        }
        const plan = plans.get(graphKey);
        // Sala↔sala: FLOW é ida e volta, então B→A repete A→B. Porta de Hive é dirigida
        // (entrada = aresta para o nó Hive com portId; saída = aresta dele com exitPortId,
        // como em planGroupToHive), então ali só repete quem tem a mesma origem e destino.
        const directed = !!(a.via || b.via);
        const pairKey = directed ? `${a.nodeId}>${b.nodeId}` : [a.nodeId, b.nodeId].sort().join('|');
        const first = plan.pairs.get(pairKey);
        if (first) {
            const why = directed
                ? 'já existe uma porta nesse sentido e o FLOW guarda uma por sentido'
                : 'FLOW já é ida e volta';
            // A travessia fundida não vira aresta, mas a condição e o motivo dela ficam na Nota GM.
            const kept = linkNote(from, to, link, first.id);
            const note = kept
                ? `a condição e o motivo dela foram preservados na Nota GM de "${from.room.name}", marcados como [fundida em ${first.id}]`
                : 'ela não tinha condição nem motivo para preservar';
            issues.push(
                packIssue(
                    'W_LINK_MERGED',
                    link.path,
                    `Ligação "${link.id}" repete o caminho de "${first.id}" entre "${a.label}" e "${b.label}"; ${why}, fica só a aresta da primeira; ${note}.`
                )
            );
            continue;
        }
        plan.pairs.set(pairKey, link);
        linkNote(from, to, link);
        const edge = { id: newId('edge'), type: 'flow', from: a.nodeId, to: b.nodeId, transition: transitionFor(link) };
        // Nome da rota (o "id" do arquivo, se não vier label) e a condição ficam na própria aresta,
        // visíveis no Inspector da ligação; a Nota GM continua com o resumo.
        edge.label = link.label ?? link.id;
        if (link.condition) edge.condition = link.condition;
        if (a.via) {
            const inner = plans.get(a.via);
            const port = {
                id: newId('port'),
                name: b.label,
                direction: 'exit',
                nodeId: inner.roomNodes.get(a.room.id).id,
            };
            inner.exits.push(port);
            edge.exitPortId = port.id;
        }
        if (b.via) {
            const inner = plans.get(b.via);
            let port = inner.entries.get(b.room.id);
            if (!port) {
                port = { id: newId('port'), name: b.room.name, direction: 'entry', nodeId: inner.roomNodes.get(b.room.id).id };
                inner.entries.set(b.room.id, port);
            }
            edge.portId = port.id;
        }
        plan.flowEdges.push(edge);
        created.push({ kind: 'link', id: edge.id, name: `${from.label} → ${to.label}`, path: link.path });
        if (link.oneWay)
            issues.push(
                packIssue(
                    'W_ONE_WAY',
                    `${link.path}.oneWay`,
                    `Ligação "${link.id}" é de mão única no arquivo; FLOW é ida e volta, a volta fica com o GM.`
                )
            );
    }

    /* 5. Nota GM por sala (direção de cena, mídia, mestre e ligações). */
    const noted = [];
    for (const hive of hives) {
        const plan = plans.get(hive.id);
        for (const room of hive.rooms ?? []) {
            const lines = gmNoteLines(room, roomsResolved[room.id] ?? null, plan.linkLines.get(room.id));
            if (!lines.length) continue;
            const roomNode = plan.roomNodes.get(room.id);
            const note = makeNode('note', style.note, {
                title: `Nota GM · ${room.name}`,
                body: lines.join('\n'),
                anchorNodeId: roomNode.id,
            });
            plan.notes.set(roomNode.id, note);
            noted.push(room);
        }
    }
    if (noted.length) {
        const names = noted.slice(0, NOTE_NAMES_SHOWN).map((room) => `"${room.name}"`);
        const more = noted.length > NOTE_NAMES_SHOWN ? ` e mais ${noted.length - NOTE_NAMES_SHOWN}` : '';
        issues.push(
            packIssue(
                'W_GM_NOTE',
                noted[0].path,
                `${noted.length} Nota(s) GM criada(s) (${names.join(', ')}${more}). O armazenamento do mundo pode expor o conteúdo a quem lê os dados do mundo.`,
                { count: noted.length }
            )
        );
    }

    /* 6. Grafos finais: porta de entrada no `hive-ref`, layout e âncora da intro. */
    for (const hive of hives) {
        const plan = plans.get(hive.id);
        const parent = parentOf(hive.id);
        const entries = [...plan.entries.values()];
        if (parent) plans.get(parent).refNodes.get(hive.id).data.portId = entries[0]?.id ?? null;
    }
    for (const hive of hives) {
        const plan = plans.get(hive.id);
        const landing = landingOf(hive);
        const startNode = landing ? plan.roomNodes.get(landing.id) : null;
        const satellitesOf = (nodeId) => [
            ...(plan.notes.has(nodeId) ? [plan.notes.get(nodeId)] : []),
            ...(plan.audio.get(nodeId) ?? []),
        ];
        const edges = [...plan.flowEdges, ...plan.audioEdges];
        layoutGraph(plan.mains, satellitesOf, edges, startNode?.id ?? null);
        const intro = (hive.rooms ?? []).find((room) => room.intro);
        const graph = {
            id: plan.graphId,
            name: hive.name,
            activeNodeId: startNode?.id ?? plan.mains[0]?.id ?? null,
            isHive: true,
            // Sem transição própria (null): a transição da ligação do pacote vale ao entrar.
            hive: { ports: [...plan.entries.values(), ...plan.exits], transition: null, exit: null },
            nodes: [...plan.mains, ...plan.notes.values(), ...[...plan.audio.values()].flat()],
            edges,
        };
        if (intro) graph.anchors = { intro: plan.roomNodes.get(intro.id).id, output: null };
        graphs.push(graph);
    }
    return { graphs, created, issues };
}
