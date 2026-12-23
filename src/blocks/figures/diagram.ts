// Diagrams the tutor asks for with a kx-diagram block: labelled boxes joined by arrows, for the
// ideas of any subject that are a structure rather than a curve. A process or a chain of causes
// (flow, left to right), a hierarchy or classification (down), a cycle (the water cycle, the cell
// cycle, Krebs), events in order (timeline). The JSON only says what is joined to what; the
// layout is worked out here, so the drawing can't come out overlapping however the model wrote it.
import { visible, wrap } from "./rich";

export type DiagramLayout = "flow" | "down" | "cycle" | "timeline";

export interface DNode {
  id: string;
  lines: string[];
  sub: string[];
  /** Palette index 0–4, or undefined for the neutral box. */
  color?: number;
  round: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface DEdge {
  /** The SVG path, already routed between the boxes. */
  d: string;
  label?: string;
  lx: number;
  ly: number;
  dashed: boolean;
  head: boolean;
  tail: boolean;
}
export interface DiagramSpec {
  title?: string;
  /** The tutor's note under the drawing. */
  note?: string;
  layout: DiagramLayout;
  nodes: DNode[];
  edges: DEdge[];
  /** Timeline only: the axis the events hang from. */
  axis?: { x1: number; x2: number; y: number };
  view: [number, number, number, number];
}

const MAX_NODES = 18;
const MAX_EDGES = 32;
const CH = 7.3; // a character of the 13px label font, roughly
const SUB_CH = 6.6;

const COLORS: Record<string, number> = {
  blue: 0, sky: 0, azul: 0,
  orange: 1, peach: 1, laranja: 1, yellow: 1, amarelo: 1,
  green: 2, mint: 2, verde: 2,
  purple: 3, lilac: 3, roxo: 3, violet: 3,
  red: 4, rose: 4, vermelho: 4, pink: 4,
};
function color(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 4) return v;
  if (typeof v === "string" && Object.hasOwn(COLORS, v.toLowerCase())) return COLORS[v.toLowerCase()];
  return undefined;
}
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : undefined);

interface RawEdge {
  a: number;
  b: number;
  label?: string;
  dashed: boolean;
  head: boolean;
  tail: boolean;
}

/** The kx-diagram block's JSON as a laid-out drawing, or null when there is nothing to draw. */
export function parseDiagram(v: any): DiagramSpec | null {
  if (!v || typeof v !== "object" || !Array.isArray(v.nodes)) return null;
  const layout: DiagramLayout = ["flow", "down", "cycle", "timeline"].includes(v.layout) ? v.layout : "flow";
  const nodes: DNode[] = [];
  const index = new Map<string, number>();
  for (const n of v.nodes.slice(0, MAX_NODES)) {
    const label = typeof n === "string" ? text(n, 90) : text(n?.label, 90);
    if (!label) continue;
    const id = (typeof n === "object" && text(n.id, 40)) || label;
    if (index.has(id)) continue;
    const lines = wrap(label, 20);
    const subText = typeof n === "object" ? text(n.sub ?? n.note, 90) : undefined;
    const sub = subText ? wrap(subText, 26) : [];
    const w = Math.max(64, ...lines.map((l) => visible(l) * CH), ...sub.map((l) => visible(l) * SUB_CH)) + 24;
    const h = lines.length * 17 + sub.length * 15 + 16;
    index.set(id, nodes.length);
    nodes.push({ id, lines, sub, color: typeof n === "object" ? color(n.color) : undefined, round: n?.shape === "round", x: 0, y: 0, w, h });
  }
  if (!nodes.length) return null;

  // Edges by id, or by label when the model joined the names it wrote.
  const raw: RawEdge[] = [];
  for (const e of Array.isArray(v.edges) ? v.edges.slice(0, MAX_EDGES) : []) {
    const from = Array.isArray(e) ? e[0] : e?.from;
    const to = Array.isArray(e) ? e[1] : e?.to;
    const a = index.get(String(from));
    const b = index.get(String(to));
    if (a === undefined || b === undefined || a === b) continue;
    const both = e?.both === true;
    raw.push({
      a,
      b,
      label: text(Array.isArray(e) ? e[2] : e?.label, 40),
      dashed: e?.dashed === true,
      head: e?.arrow !== false,
      tail: both,
    });
  }

  const spec: DiagramSpec = { title: text(v.title, 120), note: text(v.note, 400), layout, nodes, edges: [], view: [0, 0, 0, 0] };
  if (layout === "cycle") placeCycle(nodes);
  else if (layout === "timeline") spec.axis = placeTimeline(nodes);
  else placeLayers(nodes, raw, layout === "down");
  if (layout !== "timeline") spec.edges = route(nodes, raw, layout);
  spec.view = bounds(spec);
  return spec;
}

// ---------- layouts ----------

/** Layers along the arrows: each node one step after the furthest node that points to it. */
function placeLayers(nodes: DNode[], edges: RawEdge[], down: boolean) {
  const n = nodes.length;
  const out: number[][] = Array.from({ length: n }, () => []);
  // Dashed arrows are side links (a transformation between branches, a feedback): they don't
  // set the layers, unless every arrow is dashed.
  const solid = edges.some((e) => !e.dashed) ? edges.filter((e) => !e.dashed) : edges;
  for (const e of solid) out[e.a].push(e.b);
  // Arrows that close a loop are left out of the layering (they are drawn curving back).
  const state = new Array(n).fill(0);
  const order: number[] = [];
  const fwd: number[][] = Array.from({ length: n }, () => []);
  const visit = (u: number) => {
    state[u] = 1;
    for (const w of out[u]) {
      if (state[w] === 1) continue;
      fwd[u].push(w);
      if (state[w] === 0) visit(w);
    }
    state[u] = 2;
    order.push(u);
  };
  for (let i = 0; i < n; i++) if (state[i] === 0) visit(i);
  const layer = new Array(n).fill(0);
  const topo = order.reverse();
  for (const u of topo) for (const w of fwd[u]) layer[w] = Math.max(layer[w], layer[u] + 1);
  // A starting node sits just before the first node it points to, not at the far left with its
  // arrow running under the boxes between.
  const fed = new Array(n).fill(false);
  fwd.forEach((ws) => ws.forEach((w) => (fed[w] = true)));
  for (const u of [...topo].reverse()) if (!fed[u] && fwd[u].length) layer[u] = Math.min(...fwd[u].map((w) => layer[w])) - 1;

  const count = Math.max(...layer) + 1;
  const rows: number[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < n; i++) rows[layer[i]].push(i);
  // A few sweeps that put each node level with the nodes it joins, to cut crossings.
  const pos = new Array(n).fill(0);
  const setPos = () => rows.forEach((r) => r.forEach((u, i) => (pos[u] = i)));
  setPos();
  const pred: number[][] = Array.from({ length: n }, () => []);
  fwd.forEach((ws, u) => ws.forEach((w) => pred[w].push(u)));
  for (let sweep = 0; sweep < 4; sweep++) {
    const pass = sweep % 2 === 0 ? rows.slice(1) : rows.slice(0, -1).reverse();
    for (const r of pass) {
      const key = (u: number) => {
        const near = sweep % 2 === 0 ? pred[u] : fwd[u];
        return near.length ? near.reduce((s, w) => s + pos[w], 0) / near.length : pos[u];
      };
      r.sort((p, q) => key(p) - key(q));
      r.forEach((u, i) => (pos[u] = i));
    }
  }

  const labelled = edges.some((e) => e.label);
  const longest = Math.max(0, ...edges.map((e) => (e.label ? visible(e.label) * 6.6 : 0)));
  // Room between layers for the arrows, and for their labels when they have one.
  const gap = down ? (labelled ? 58 : 44) : Math.min(150, Math.max(54, labelled ? longest + 28 : 0));
  const size = (u: number) => (down ? nodes[u].h : nodes[u].w);
  const cross = (u: number) => (down ? nodes[u].w : nodes[u].h);
  const crossGap = down ? 22 : 20;
  const extent = rows.map((r) => r.reduce((s, u) => s + cross(u), 0) + crossGap * (r.length - 1));
  const widest = Math.max(...extent);
  let at = 0;
  rows.forEach((r, li) => {
    const thick = Math.max(...r.map(size));
    let c = (widest - extent[li]) / 2;
    for (const u of r) {
      const along = at + thick / 2;
      const mid = c + cross(u) / 2;
      nodes[u].x = down ? mid : along;
      nodes[u].y = down ? along : mid;
      c += cross(u) + crossGap;
    }
    at += thick + gap;
  });
}

/** Around a circle, clockwise from the top, in the order written. */
function placeCycle(nodes: DNode[]) {
  const n = nodes.length;
  if (n === 1) return;
  const diag = Math.max(...nodes.map((u) => Math.hypot(u.w, u.h)));
  const r = Math.max(n <= 3 ? 80 : 100, (diag + 34) / (2 * Math.sin(Math.PI / n)));
  nodes.forEach((u, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    u.x = r * Math.cos(a);
    u.y = r * Math.sin(a);
  });
}

/** Along a line in the order written, above and below it by turns so long labels fit. */
function placeTimeline(nodes: DNode[]) {
  const reach = 30;
  nodes.forEach((u, i) => {
    const prev = nodes[i - 1];
    const same = nodes[i - 2];
    let x = prev ? prev.x + 44 : u.w / 2;
    if (same) x = Math.max(x, same.x + (same.w + u.w) / 2 + 14);
    u.x = x;
    u.y = i % 2 === 0 ? -(reach + u.h / 2) : reach + u.h / 2;
  });
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  return { x1: Math.min(first.x - first.w / 2, 0) - 8, x2: last.x + last.w / 2 + 16, y: 0 };
}

// ---------- arrows ----------

/** Where the line from the box's centre toward (tx, ty) leaves the box, a few pixels out. */
function border(u: DNode, tx: number, ty: number, out = 3): [number, number] {
  const dx = tx - u.x;
  const dy = ty - u.y;
  if (!dx && !dy) return [u.x, u.y];
  const hw = u.w / 2 + out;
  const hh = u.h / 2 + out;
  const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return [u.x + dx * k, u.y + dy * k];
}

const f = (n: number) => n.toFixed(1);

function route(nodes: DNode[], edges: RawEdge[], layout: DiagramLayout): DEdge[] {
  const down = layout === "down";
  const cx = nodes.reduce((s, u) => s + u.x, 0) / nodes.length;
  const cy = nodes.reduce((s, u) => s + u.y, 0) / nodes.length;
  const pairs = new Set(edges.map((e) => `${e.a}>${e.b}`));
  return edges.map((e) => {
    const A = nodes[e.a];
    const B = nodes[e.b];
    const base = { label: e.label, dashed: e.dashed, head: e.head, tail: e.tail };
    const ahead = layout !== "cycle" && (down ? B.y - B.h / 2 > A.y + A.h / 2 : B.x - B.w / 2 > A.x + A.w / 2);
    if (ahead) {
      // Forward along the layers: an S-curve from the leading side of one box to the next.
      const [x1, y1] = down ? [A.x, A.y + A.h / 2 + 3] : [A.x + A.w / 2 + 3, A.y];
      const [x2, y2] = down ? [B.x, B.y - B.h / 2 - 3] : [B.x - B.w / 2 - 3, B.y];
      const [c1, c2] = down
        ? [[x1, (y1 + y2) / 2], [x2, (y1 + y2) / 2]]
        : [[(x1 + x2) / 2, y1], [(x1 + x2) / 2, y2]];
      return {
        ...base,
        d: `M${f(x1)},${f(y1)} C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(x2)},${f(y2)}`,
        lx: (x1 + 3 * c1[0] + 3 * c2[0] + x2) / 8,
        ly: (y1 + 3 * c1[1] + 3 * c2[1] + y2) / 8,
      };
    }
    // Everything else bends: around the outside of a cycle, and to one side for an arrow back
    // or a pair of arrows both ways between the same boxes.
    const mx = (A.x + B.x) / 2;
    const my = (A.y + B.y) / 2;
    const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    let nx = -(B.y - A.y) / len;
    let ny = (B.x - A.x) / len;
    let bend = pairs.has(`${e.b}>${e.a}`) ? 0.22 : 0;
    if (layout === "cycle") {
      const ox = mx - cx;
      const oy = my - cy;
      const o = Math.hypot(ox, oy);
      if (o > 1) [nx, ny] = [ox / o, oy / o];
      bend = Math.max(bend, 0.2);
    } else if (!ahead) bend = Math.max(bend, 0.35);
    const qx = mx + nx * bend * len;
    const qy = my + ny * bend * len;
    const [x1, y1] = border(A, qx, qy);
    const [x2, y2] = border(B, qx, qy);
    return {
      ...base,
      d: `M${f(x1)},${f(y1)} Q${f(qx)},${f(qy)} ${f(x2)},${f(y2)}`,
      lx: (x1 + 2 * qx + x2) / 4,
      ly: (y1 + 2 * qy + y2) / 4,
    };
  });
}

function bounds(spec: DiagramSpec): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const take = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const u of spec.nodes) {
    take(u.x - u.w / 2, u.y - u.h / 2);
    take(u.x + u.w / 2, u.y + u.h / 2);
  }
  for (const e of spec.edges) {
    const half = e.label ? (visible(e.label) * 6.6) / 2 + 4 : 0;
    take(e.lx - half, e.ly - 10);
    take(e.lx + half, e.ly + 10);
  }
  if (spec.axis) take(spec.axis.x1, spec.axis.y), take(spec.axis.x2, spec.axis.y);
  const pad = 12;
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad];
}
