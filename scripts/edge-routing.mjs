// Roteamento puro das ligações do grafo (sem DOM, sem Foundry): testável com `node --test`.
// A: lado de ancoragem pela posição relativa dos cards. B: faixas para ligações paralelas.
// C: cor opcional por ligação (edge.color), validada aqui antes de ir para o SVG.

const SIDE_NORMAL = {
    right: { x: 1, y: 0 },
    left: { x: -1, y: 0 },
    top: { x: 0, y: -1 },
    bottom: { x: 0, y: 1 },
};
const OPPOSITE = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' };
const LANE_STEP = 14;
const LANE_EDGE_MARGIN = 12;
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Devolve '#rrggbb' minúsculo ou null quando o valor não é uma cor hexadecimal válida. */
export function normalizeEdgeColor(value) {
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (!HEX_COLOR.test(text)) return null;
    const hex = text.slice(1).toLowerCase();
    return `#${hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex}`;
}

const center = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** Escolhe os lados que se encaram: horizontal quando o vão maior é em X, vertical em Y. */
export function pickSides(from, to) {
    const gapX = Math.max(to.x - (from.x + from.width), from.x - (to.x + to.width));
    const gapY = Math.max(to.y - (from.y + from.height), from.y - (to.y + to.height));
    const a = center(from);
    const b = center(to);
    if (gapX >= gapY) {
        const fromSide = b.x >= a.x ? 'right' : 'left';
        return { fromSide, toSide: OPPOSITE[fromSide] };
    }
    const fromSide = b.y >= a.y ? 'bottom' : 'top';
    return { fromSide, toSide: OPPOSITE[fromSide] };
}

/** Ponto no meio do lado, deslocado `lane` px ao longo dele (sem sair do card). */
export function sideAnchor(rect, side, lane = 0) {
    const c = center(rect);
    if (side === 'right' || side === 'left') {
        const y = clamp(
            c.y + lane,
            rect.y + LANE_EDGE_MARGIN,
            rect.y + Math.max(LANE_EDGE_MARGIN, rect.height - LANE_EDGE_MARGIN)
        );
        return { x: side === 'right' ? rect.x + rect.width : rect.x, y };
    }
    const x = clamp(
        c.x + lane,
        rect.x + LANE_EDGE_MARGIN,
        rect.x + Math.max(LANE_EDGE_MARGIN, rect.width - LANE_EDGE_MARGIN)
    );
    return { x, y: side === 'bottom' ? rect.y + rect.height : rect.y };
}

/**
 * Faixa (px) de cada ligação num par de nós. Ligações entre os mesmos dois nós, em
 * qualquer sentido, ganham deslocamentos distintos e simétricos: nunca se sobrepõem.
 * `edges` já deve vir sem as gêmeas legadas.
 */
export function parallelLanes(edges) {
    const groups = new Map();
    for (const edge of edges ?? []) {
        const key = edge.from < edge.to ? `${edge.from}|${edge.to}` : `${edge.to}|${edge.from}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(edge);
    }
    const lanes = new Map();
    for (const group of groups.values()) {
        group.sort((x, y) => String(x.id).localeCompare(String(y.id)));
        group.forEach((edge, i) => lanes.set(edge.id, (i - (group.length - 1) / 2) * LANE_STEP));
    }
    return lanes;
}

/**
 * Curva da ligação: sai perpendicular ao lado de origem e chega perpendicular ao de destino.
 * Devolve o path SVG, as âncoras, o ponto médio e a normal (para rótulo e trilha de áudio).
 */
export function routeEdgeCurve(fromRect, toRect, { lane = 0 } = {}) {
    const { fromSide, toSide } = pickSides(fromRect, toRect);
    const a = sideAnchor(fromRect, fromSide, lane);
    const b = sideAnchor(toRect, toSide, lane);
    const handle = clamp(Math.hypot(b.x - a.x, b.y - a.y) * 0.45, 36, 200);
    const na = SIDE_NORMAL[fromSide];
    const nb = SIDE_NORMAL[toSide];
    const c1 = { x: a.x + na.x * handle, y: a.y + na.y * handle };
    const c2 = { x: b.x + nb.x * handle, y: b.y + nb.y * handle };
    const mid = {
        x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8,
        y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8,
    };
    const tx = b.x - a.x + (c2.x - c1.x);
    const ty = b.y - a.y + (c2.y - c1.y);
    const len = Math.max(1, Math.hypot(tx, ty));
    return {
        d: `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`,
        start: a,
        end: b,
        midX: mid.x,
        midY: mid.y,
        nx: -ty / len,
        ny: tx / len,
        fromSide,
        toSide,
    };
}
