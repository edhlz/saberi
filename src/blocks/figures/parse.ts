// Graphs the tutor asks for with a kx-plot block: functions of x, points, segments and
// arrows, and sliders that move a parameter. The block is the model's JSON, so nothing in
// it runs: expressions go through the small parser below, never eval (the CSP forbids it
// anyway), and every list has a ceiling.

export type Expr = (vars: Record<string, number>) => number;

const FUNCS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sen: Math.sin,
  tg: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  arcsin: Math.asin,
  arccos: Math.acos,
  arctan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  log2: Math.log2,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
  min: Math.min,
  max: Math.max,
};
const CONSTS: Record<string, number> = { pi: Math.PI, "π": Math.PI, e: Math.E };

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function lex(src: string): Tok[] | null {
  // The usual ways models write the same thing: "·", "×", "−", "**", "\pi", "\sin".
  const s = src
    .replace(/\*\*/g, "^")
    .replace(/[·×⋅]/g, "*")
    .replace(/[−–]/g, "-")
    .replace(/÷/g, "/")
    .replace(/\\cdot/g, "*")
    .replace(/\\left|\\right/g, "")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/[{[]/g, "(")
    .replace(/[}\]]/g, ")");
  const out: Tok[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)|([a-zA-Zπ][a-zA-Z0-9_]*)|([-+*/^(),]))/y;
  let i = 0;
  while (i < s.length) {
    if (/\s/.test(s[i])) {
      i++;
      continue;
    }
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m) return null;
    i = re.lastIndex;
    if (m[1]) out.push({ t: "num", v: Number(m[1]) });
    else if (m[2]) out.push({ t: "id", v: m[2] });
    else out.push({ t: "op", v: m[3] });
  }
  return out;
}

/**
 * Compiles an expression in x and the given parameter names: + - * / ^, parentheses,
 * implicit products ("2x", "3(x+1)", "x sin(x)"), the functions above and pi, e.
 * Returns null for anything it can't read.
 */
function compile(src: string, names: string[] = ["x"]): Expr | null {
  if (src.length > 300) return null;
  const lexed = lex(src);
  if (!lexed?.length) return null;
  const toks: Tok[] = lexed;
  const known = new Set(names);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;

  // An unknown run of letters like "ax" is read as a product of known names, "a*x".
  function ident(name: string): Expr | null {
    if (known.has(name)) return (v) => v[name];
    if (Object.hasOwn(CONSTS, name)) return () => CONSTS[name];
    const parts = [...name];
    if (parts.length > 1 && parts.every((c) => known.has(c) || Object.hasOwn(CONSTS, c))) {
      const fs = parts.map((c) => ident(c)!);
      return (v) => fs.reduce((acc, f) => acc * f(v), 1);
    }
    return null;
  }

  function primary(): Expr | null {
    const tok = peek();
    if (!tok) return null;
    if (tok.t === "num") {
      p++;
      return () => tok.v;
    }
    if (tok.t === "op" && tok.v === "(") {
      p++;
      const e = expr();
      if (!e || !isOp(")")) return null;
      p++;
      return e;
    }
    if (tok.t === "id") {
      p++;
      const f = Object.hasOwn(FUNCS, tok.v) ? FUNCS[tok.v] : undefined;
      if (f && isOp("(")) {
        p++;
        const args: Expr[] = [];
        if (!isOp(")")) {
          for (;;) {
            const a = expr();
            if (!a) return null;
            args.push(a);
            if (isOp(",")) p++;
            else break;
          }
        }
        if (!isOp(")")) return null;
        p++;
        return (v) => f(...args.map((a) => a(v)));
      }
      // "sin x", "ln x": a function applied to the factor that follows.
      if (f) {
        const a = power();
        return a ? (v) => f(a(v)) : null;
      }
      return ident(tok.v);
    }
    return null;
  }

  function power(): Expr | null {
    const base = primary();
    if (!base) return null;
    if (isOp("^")) {
      p++;
      const ex = unary();
      if (!ex) return null;
      return (v) => base(v) ** ex(v);
    }
    return base;
  }

  function unary(): Expr | null {
    if (isOp("-")) {
      p++;
      const e = unary();
      return e ? (v) => -e(v) : null;
    }
    if (isOp("+")) {
      p++;
      return unary();
    }
    return power();
  }

  function term(): Expr | null {
    let left = unary();
    if (!left) return null;
    for (;;) {
      const tok = peek();
      if (tok?.t === "op" && (tok.v === "*" || tok.v === "/")) {
        p++;
        const right = unary();
        if (!right) return null;
        const l: Expr = left;
        left = tok.v === "*" ? (v) => l(v) * right(v) : (v) => l(v) / right(v);
      } else if (tok && (tok.t === "num" || tok.t === "id" || (tok.t === "op" && tok.v === "("))) {
        const right = power();
        if (!right) return null;
        const l: Expr = left;
        left = (v) => l(v) * right(v);
      } else return left;
    }
  }

  function expr(): Expr | null {
    let left = term();
    if (!left) return null;
    while (isOp("+") || isOp("-")) {
      const op = toks[p++].v;
      const right = term();
      if (!right) return null;
      const l: Expr = left;
      left = op === "+" ? (v) => l(v) + right(v) : (v) => l(v) - right(v);
    }
    return left;
  }

  const e = expr();
  return e && p === toks.length ? e : null;
}

export interface PlotFn {
  f: Expr;
  label?: string;
  dashed?: boolean;
  /** Shades the area between the curve and the x axis over [a, b]. */
  fill?: [Expr, Expr];
}
export interface PlotPoint {
  x: Expr;
  y: Expr;
  label?: string;
  /** Drawn hollow: a point left out, as at a jump or a hole. */
  open?: boolean;
}
export interface PlotSeg {
  from: [Expr, Expr];
  to: [Expr, Expr];
  arrow?: boolean;
  dashed?: boolean;
  label?: string;
}
export interface PlotSlider {
  name: string;
  min: number;
  max: number;
  step: number;
  value: number;
  label?: string;
}
export interface PlotSpec {
  title?: string;
  /** The tutor's note under the graph. */
  note?: string;
  x: [number, number];
  y?: [number, number];
  /** Same scale on both axes: for geometry and vectors. */
  equal?: boolean;
  functions: PlotFn[];
  points: PlotPoint[];
  segments: PlotSeg[];
  sliders: PlotSlider[];
  /** The x values of a table of the functions' values, shown under the graph. */
  table?: number[];
}

const RESERVED = new Set(["x", "y", ...Object.keys(FUNCS), ...Object.keys(CONSTS)]);
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const text = (v: unknown, max = 80) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

function range(v: unknown): [number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 2 || !finite(v[0]) || !finite(v[1]) || v[0] >= v[1]) return undefined;
  if (v[1] - v[0] > 1e6) return undefined;
  return [v[0], v[1]];
}

/** The kx-plot block's JSON as a spec, or null when there is nothing it could draw. */
export function parsePlot(v: any): PlotSpec | null {
  if (!v || typeof v !== "object") return null;
  const sliders: PlotSlider[] = [];
  for (const s of Array.isArray(v.sliders) ? v.sliders.slice(0, 3) : []) {
    const name = typeof s?.name === "string" ? s.name.trim() : "";
    if (!/^[a-zA-Z]$|^[a-zA-Z][a-zA-Z0-9_]{0,7}$/.test(name) || RESERVED.has(name) || sliders.some((o) => o.name === name)) continue;
    const r = range([s.min, s.max]);
    if (!r) continue;
    const step = finite(s.step) && s.step > 0 ? s.step : (r[1] - r[0]) / 100;
    const value = finite(s.value) ? Math.min(r[1], Math.max(r[0], s.value)) : (r[0] + r[1]) / 2;
    sliders.push({ name, min: r[0], max: r[1], step, value, label: text(s.label) });
  }
  const names = ["x", ...sliders.map((s) => s.name)];
  const params = sliders.map((s) => s.name);
  // Coordinates are numbers or expressions in the sliders ("a", "a^2").
  const val = (n: unknown): Expr | null => (finite(n) ? () => n : typeof n === "string" ? compile(n, params) : null);
  const pair = (p: unknown): [Expr, Expr] | null => {
    if (!Array.isArray(p) || p.length !== 2) return null;
    const a = val(p[0]);
    const b = val(p[1]);
    return a && b ? [a, b] : null;
  };

  const functions: PlotFn[] = [];
  for (const fn of Array.isArray(v.functions) ? v.functions.slice(0, 6) : []) {
    const src = typeof fn === "string" ? fn : fn?.expr;
    // "y = x^2" and "f(x) = x^2" are the expression after the sign.
    const f = typeof src === "string" ? compile(src.replace(/^\s*(?:y|[a-zA-Z]\s*\(\s*x\s*\))\s*=/, ""), names) : null;
    if (!f) continue;
    const fill = fn?.fill ? pair(fn.fill) : null;
    functions.push({ f, label: text(fn?.label), dashed: fn?.dashed === true, ...(fill ? { fill } : {}) });
  }
  const points: PlotPoint[] = [];
  for (const pt of Array.isArray(v.points) ? v.points.slice(0, 24) : []) {
    const xy = Array.isArray(pt) ? pair(pt) : pair([pt?.x, pt?.y]);
    if (xy) points.push({ x: xy[0], y: xy[1], label: text(pt?.label, 40), open: pt?.open === true });
  }
  const segments: PlotSeg[] = [];
  for (const sg of Array.isArray(v.segments) ? v.segments.slice(0, 24) : []) {
    const from = pair(sg?.from ?? [0, 0]);
    const to = pair(sg?.to);
    if (from && to) segments.push({ from, to, arrow: sg.arrow === true, dashed: sg.dashed === true, label: text(sg.label, 40) });
  }
  if (!functions.length && !points.length && !segments.length) return null;
  const table = Array.isArray(v.table) ? v.table.filter(finite).slice(0, 12) : [];
  return {
    ...(table.length && functions.length ? { table } : {}),
    title: text(v.title, 120),
    note: text(v.note, 400),
    x: range(v.x) ?? [-10, 10],
    y: range(v.y),
    equal: v.equal === true,
    functions,
    points,
    segments,
    sliders,
  };
}

/** A y range that shows the drawing: the middle of the curves' values, the points and segments. */
export function autoY(spec: PlotSpec, vars: Record<string, number>): [number, number] {
  const ys: number[] = [];
  const [x0, x1] = spec.x;
  for (const fn of spec.functions)
    for (let i = 0; i <= 200; i++) {
      const y = fn.f({ ...vars, x: x0 + ((x1 - x0) * i) / 200 });
      if (Number.isFinite(y)) ys.push(y);
    }
  const fixed: number[] = [];
  for (const p of spec.points) fixed.push(p.y(vars));
  for (const s of spec.segments) fixed.push(s.from[1](vars), s.to[1](vars));
  ys.sort((a, b) => a - b);
  // The 5th to 95th percentile keeps an asymptote from flattening the rest of the curve.
  let lo = ys.length ? ys[Math.floor(ys.length * 0.05)] : Infinity;
  let hi = ys.length ? ys[Math.ceil(ys.length * 0.95) - 1] : -Infinity;
  for (const y of fixed) if (Number.isFinite(y)) (lo = Math.min(lo, y)), (hi = Math.max(hi, y));
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [-10, 10];
  // The x axis in view when it is close by.
  if (lo > 0 && lo < (hi - lo) * 0.5) lo = 0;
  if (hi < 0 && -hi < (hi - lo) * 0.5) hi = 0;
  if (hi - lo < 1e-9) (lo -= 1), (hi += 1);
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}

/** Tick spacing of 1, 2 or 5 times a power of ten, about `count` ticks across `span`. */
export function tickStep(span: number, count = 8): number {
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * pow;
}

/** A number for a label: no trailing zeros, no float noise ("0.30000000000000004"). */
export function fmt(n: number): string {
  if (Math.abs(n) < 1e-10) return "0";
  const s = Math.abs(n) >= 1e5 || Math.abs(n) < 1e-3 ? n.toExponential(2) : String(Number(n.toPrecision(4)));
  return s.replace("-", "−");
}

// ---------- number lines (kx-numberline) ----------

/** A value on a line: a number, an expression ("sqrt(2)", "-pi/2"), or null for no end (±∞). */
const constant = (v: unknown): number | null | undefined => {
  if (v === null || v === "-inf" || v === "inf" || v === "+inf" || v === "-∞" || v === "∞" || v === "+∞") return null;
  if (finite(v)) return v;
  if (typeof v !== "string") return undefined;
  const f = compile(v, []);
  const n = f?.({});
  return n !== undefined && Number.isFinite(n) ? n : undefined;
};

export interface LineInterval {
  /** null: unbounded on that side. */
  from: number | null;
  to: number | null;
  /** Ends left out (an open ball): strict inequalities. */
  fromOpen: boolean;
  toOpen: boolean;
  label?: string;
}
export interface LinePoint {
  x: number;
  open: boolean;
  label?: string;
}
export interface NumberLineSpec {
  title?: string;
  note?: string;
  range: [number, number];
  /** Labels under these values instead of evenly spaced ticks (e.g. the roots). */
  marks?: { x: number; label?: string }[];
  intervals: LineInterval[];
  points: LinePoint[];
}

export function parseNumberLine(v: any): NumberLineSpec | null {
  if (!v || typeof v !== "object") return null;
  const intervals: LineInterval[] = [];
  for (const it of Array.isArray(v.intervals) ? v.intervals.slice(0, 6) : []) {
    const from = constant(it?.from ?? null);
    const to = constant(it?.to ?? null);
    if (from === undefined || to === undefined || (from !== null && to !== null && from > to)) continue;
    intervals.push({ from, to, fromOpen: it.from_open === true || from === null, toOpen: it.to_open === true || to === null, label: text(it.label, 60) });
  }
  const points: LinePoint[] = [];
  for (const pt of Array.isArray(v.points) ? v.points.slice(0, 16) : []) {
    const x = constant(pt?.x);
    if (typeof x === "number") points.push({ x, open: pt.open === true, label: text(pt.label, 30) });
  }
  const marks: { x: number; label?: string }[] = [];
  for (const m of Array.isArray(v.marks) ? v.marks.slice(0, 16) : []) {
    const x = constant(typeof m === "object" && m ? m.x : m);
    if (typeof x === "number") marks.push({ x, label: typeof m === "object" ? text(m?.label, 20) : undefined });
  }
  if (!intervals.length && !points.length) return null;
  let r = range(v.range);
  if (!r) {
    // Around every finite end and point, with room for the arrows to ±∞.
    const xs = [...intervals.flatMap((i) => [i.from, i.to]), ...points.map((p) => p.x), ...marks.map((m) => m.x)].filter((x): x is number => x !== null);
    const lo = xs.length ? Math.min(...xs) : -5;
    const hi = xs.length ? Math.max(...xs) : 5;
    const pad = Math.max(1, (hi - lo) * 0.25);
    r = [Math.floor(lo - pad), Math.ceil(hi + pad)];
  }
  return { title: text(v.title, 120), note: text(v.note, 400), range: r, ...(marks.length ? { marks } : {}), intervals, points };
}

// ---------- probability trees (kx-tree) ----------

export interface TreeNode {
  label: string;
  /** The branch's probability as the tutor wrote it ("1/2", "0.3", "p"). */
  p?: string;
  /** At a leaf: the outcome's probability, the product along the path. */
  result?: string;
  /** A path the tutor points at: its branches are drawn in colour. */
  highlight?: boolean;
  children: TreeNode[];
}
export interface TreeSpec {
  title?: string;
  note?: string;
  root: TreeNode;
  /** Leaves, for the drawing's height. */
  leaves: number;
  depth: number;
}

const TREE_DEPTH = 4;
const TREE_LEAVES = 32;

export function parseTree(v: any): TreeSpec | null {
  if (!v || typeof v !== "object") return null;
  let leaves = 0;
  let depth = 0;
  const node = (n: any, d: number): TreeNode | null => {
    if (!n || typeof n !== "object" || leaves >= TREE_LEAVES) return null;
    const kids = d < TREE_DEPTH && Array.isArray(n.children) ? n.children.slice(0, 6).map((c: any) => node(c, d + 1)).filter((c: TreeNode | null): c is TreeNode => !!c) : [];
    if (!kids.length) leaves++;
    depth = Math.max(depth, d);
    const label = text(n.label, 40) ?? "";
    const p = finite(n.p) ? String(n.p) : text(n.p, 16);
    return { label, ...(p ? { p } : {}), ...(text(n.result, 24) ? { result: text(n.result, 24) } : {}), highlight: n.highlight === true, children: kids };
  };
  // The root is the starting point; a bare list of branches is a root with no label.
  const root = node(Array.isArray(v.children) ? { label: v.root ?? "", children: v.children } : v.root, 0);
  if (!root || !root.children.length) return null;
  return { title: text(v.title, 120), note: text(v.note, 400), root, leaves, depth };
}
