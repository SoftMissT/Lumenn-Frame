/**
 * Auto-conexão: depois de um salto sem ligação, onde a ligação deve morar.
 *
 * Puro (sem Foundry). Recebe a lista de grafos e as duas pontas `{ graphId, nodeId }`.
 * A ligação mora no grafo comum mais baixo; cada ponta vira o próprio nó (mesmo grafo)
 * ou o `hive-ref` da mini Hive que a contém naquele grafo.
 */
import { linkBetween } from './links.mjs';
import { portsOf } from './hive-runtime.mjs';

const refTarget = (node) => node?.data?.graphId ?? node?.data?.hiveId ?? null;

function parentIndex(graphs) {
    const parent = new Map();
    for (const graph of graphs ?? []) {
        for (const node of graph?.nodes ?? []) {
            const child = node?.type === 'hive-ref' ? refTarget(node) : null;
            if (child && child !== graph.id && !parent.has(child)) parent.set(child, { graphId: graph.id, refId: node.id });
        }
    }
    return parent;
}

/** Cadeia do grafo até a raiz: [graphId, pai, avô, ...]. Corta em ciclo. */
function chainOf(graphId, parent) {
    const chain = [];
    let id = graphId;
    while (id && !chain.includes(id)) {
        chain.push(id);
        id = parent.get(id)?.graphId ?? null;
    }
    return chain;
}

/** Nó que representa `point` dentro de `graphKey` (o próprio nó ou o hive-ref do ancestral). */
function placeIn(point, graphKey, parent) {
    if (point.graphId === graphKey) return { nodeId: point.nodeId, via: null };
    let child = point.graphId;
    while (child) {
        const up = parent.get(child);
        if (!up) return null;
        if (up.graphId === graphKey) return { nodeId: up.refId, via: child };
        child = up.graphId;
    }
    return null;
}

const rootOf = (graphId, parent) => chainOf(graphId, parent).at(-1) ?? null;
const portalTo = (node, point) =>
    node?.type === 'portal' && node.data?.graphId === point.graphId && node.data?.nodeId === point.nodeId;

/**
 * Hives raiz sem parentesco: a ligação vira um nó `portal` na raiz de origem, apontando
 * para a sala de destino. Nada muda de pai. A volta acha o mesmo portal (raiz de destino
 * olhada primeiro), então não nasce duplicata.
 */
function planPortal(graphs, from, to, parent) {
    const find = (id) => (graphs ?? []).find((g) => g?.id === id);
    for (const [src, dst] of [
        [from, to],
        [to, from],
    ]) {
        const rootId = rootOf(src.graphId, parent);
        const a = rootId ? placeIn(src, rootId, parent) : null;
        if (!a) continue;
        const root = find(rootId);
        for (const portal of (root?.nodes ?? []).filter((n) => portalTo(n, dst))) {
            const edge = linkBetween(root.edges, a.nodeId, portal.id);
            if (edge) return { status: 'exists', graphId: rootId, edge };
        }
    }
    const rootId = rootOf(from.graphId, parent);
    const a = rootId ? placeIn(from, rootId, parent) : null;
    if (!a || !find(rootId) || !find(to.graphId)) return { status: 'none', reason: 'no-common-graph' };
    const portal = (find(rootId).nodes ?? []).find((n) => portalTo(n, to)) ?? null;
    return {
        status: 'create-portal',
        graphId: rootId,
        from: a.nodeId,
        portalId: portal?.id ?? null,
        target: { graphId: to.graphId, nodeId: to.nodeId },
    };
}

/**
 * @returns {{ status: 'none', reason: string }
 *   | { status: 'create-portal', graphId: string, from: string, portalId: string|null, target: { graphId: string, nodeId: string } }
 *   | { status: 'exists', graphId: string, edge: object }
 *   | { status: 'create', graphId: string, from: string, to: string, entry: null | { hiveId: string, nodeId: string, portId: string|null } }}
 * `entry` só aparece quando o destino está numa mini Hive filha direta e não é a sala da porta padrão:
 * com `portId`, a ligação entra direto na sala; com `portId: null`, a porta precisa ser criada.
 */
export function planAutoLink(graphs, from, to) {
    if (!from?.graphId || !from?.nodeId || !to?.graphId || !to?.nodeId)
        return { status: 'none', reason: 'missing-endpoint' };
    const parent = parentIndex(graphs);
    const toChain = chainOf(to.graphId, parent);
    const common = chainOf(from.graphId, parent).find((id) => toChain.includes(id)) ?? null;
    if (!common) return planPortal(graphs, from, to, parent);
    const a = placeIn(from, common, parent);
    const b = placeIn(to, common, parent);
    if (!a || !b) return { status: 'none', reason: 'no-placement' };
    if (a.nodeId === b.nodeId) return { status: 'none', reason: 'same-node' };
    const graph = (graphs ?? []).find((g) => g?.id === common);
    const edge = linkBetween(graph?.edges, a.nodeId, b.nodeId);
    if (edge) return { status: 'exists', graphId: common, edge };
    let entry = null;
    if (b.via && b.via === to.graphId) {
        const hive = (graphs ?? []).find((g) => g?.id === b.via);
        const entries = portsOf(hive).filter((port) => port?.direction !== 'exit');
        const isDefault = entries[0]?.nodeId === to.nodeId;
        if (!isDefault) {
            const port = entries.find((p) => p?.nodeId === to.nodeId) ?? null;
            entry = { hiveId: b.via, nodeId: to.nodeId, portId: port?.id ?? null };
        }
    }
    return { status: 'create', graphId: common, from: a.nodeId, to: b.nodeId, entry };
}
