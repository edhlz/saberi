// A part the tutor describes as a CAD program builds it (kx-model): sketches on the three planes,
// then extrusions, revolves, holes, fillets and chamfers, in order, as the feature tree of
// Onshape or SolidWorks. Read here and checked; built into a solid in build.ts.

export type Plane = "top" | "front" | "right";
export type Vec2 = [number, number];

export interface Sketch {
  op: "sketch";
  id: string;
  name: string;
  note?: string;
  plane: Plane;
  /** Along the plane's own axis (top: z, front: y, right: x). */
  offset: number;
  /** One closed outline, in the plane's coordinates; empty when the sketch is only circles. */
  profile: Vec2[];
  /** Circles: inside the outline they are holes in it; alone, discs. */
  circles: { c: Vec2; d: number }[];
}

export interface Extrude {
  op: "extrude";
  name: string;
  note?: string;
  sketch: string;
  /** null: through all. */
  depth: number | null;
  /** Both ways from the plane, half each. */
  both: boolean;
  /** Against the plane's normal. */
  flip: boolean;
  cut: boolean;
}

export interface Revolve {
  op: "revolve";
  name: string;
  note?: string;
  sketch: string;
  /** The sketch's vertical axis (u = 0) or its horizontal one (v = 0). */
  axis: "v" | "u";
  angle: number;
  cut: boolean;
}

export interface Hole {
  op: "hole";
  name: string;
  note?: string;
  plane: Plane;
  offset: number;
  at: Vec2[];
  d: number;
  /** null: through all. Blind holes go against the plane's normal, or along it with flip. */
  depth: number | null;
  flip: boolean;
}

export interface Corner {
  op: "fillet" | "chamfer";
  name: string;
  note?: string;
  sketch: string;
  /** Indices into the sketch's profile. */
  corners: number[];
  /** Fillet radius, or chamfer distance. */
  size: number;
}

export type Op = Sketch | Extrude | Revolve | Hole | Corner;

/** A section view: the part cut by a plane parallel to one of the three, at `offset` along its
 * axis (top: z, front: y, right: x), the near half taken away; null offset is the middle. */
export interface Section {
  plane: Plane;
  offset: number | null;
}

export interface ModelSpec {
  title?: string;
  units: string;
  ops: Op[];
  /** Opens cut, when the tutor asks about the inside. */
  section?: Section;
}

const MAX_OPS = 24;
const MAX_POINTS = 120;
const MAX = 10_000;

/** The names Onshape gives the planes, in the languages the tutor writes, and the usual others. */
const PLANE_NAMES: Record<string, Plane> = {
  top: "top", topo: "top", superior: "top", planta: "top", xy: "top", arriba: "top",
  front: "front", frente: "front", frontal: "front", xz: "front", alzado: "front",
  right: "right", direita: "right", lateral: "right", derecha: "right", yz: "right", "lado direito": "right",
};

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  return typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= MAX ? n : null;
};
const pos = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};
const vec2 = (v: unknown): Vec2 | null => {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [a, b] = [num(v[0]), num(v[1])];
  return a === null || b === null ? null : [a, b];
};
const text = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const plane = (v: unknown): Plane | null => (typeof v === "string" ? PLANE_NAMES[v.trim().toLowerCase()] ?? null : null);
const through = (v: unknown) => v === "through" || v === "all" || v === "passante" || v === null || v === undefined;

/** Drops repeated points and a last one equal to the first. */
function cleanProfile(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9) out.push(p);
  }
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-9) out.pop();
  return out;
}

/** Twice the signed area: positive when the outline runs anticlockwise. */
export function area2(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a;
}

/** The part, or null when it can't be built: no solid feature, an unknown sketch, bad numbers. */
export function parseModel(json: unknown): ModelSpec | null {
  const v = json as Record<string, unknown> | null;
  if (!v || !Array.isArray(v.ops)) return null;
  const ops: Op[] = [];
  const sketches = new Map<string, Sketch>();
  // What each sketch was used for: a fillet needs the sketch to have made a solid.
  const used = new Set<string>();
  const count: Record<string, number> = {};
  /** The tutor's name for the feature; "" for the viewer to name it by its kind ("Sketch 2"). */
  const named = (raw: unknown, kind: string) => {
    count[kind] = (count[kind] ?? 0) + 1;
    return text(raw, 60) ?? `${kind}#${count[kind]}`;
  };
  /** The cut, where the tutor put it: at the top level, or written as one more step of the tree. */
  let sectionRaw = v.section as Record<string, unknown> | undefined;
  for (const raw of v.ops.slice(0, MAX_OPS)) {
    const o = raw as Record<string, unknown>;
    const note = text(o?.note);
    switch (o?.op) {
      case "section":
        sectionRaw ??= o;
        break;
      case "sketch": {
        const p = plane(o.plane);
        const profile = cleanProfile((Array.isArray(o.profile) ? o.profile : []).slice(0, MAX_POINTS).map(vec2).filter((x): x is Vec2 => !!x));
        const circles = (Array.isArray(o.circles) ? o.circles : [])
          .slice(0, 24)
          .map((c: any) => ({ c: vec2(c?.c ?? c?.center), d: pos(c?.d ?? (num(c?.r) ?? 0) * 2) }))
          .filter((c): c is { c: Vec2; d: number } => !!c.c && !!c.d);
        const id = text(o.id, 40) ?? `s${sketches.size + 1}`;
        if (!p || (profile.length < 3 && !circles.length) || (profile.length >= 3 && Math.abs(area2(profile)) < 1e-6)) return null;
        const s: Sketch = { op: "sketch", id, name: named(o.name, "sketch"), note, plane: p, offset: num(o.offset) ?? 0, profile: profile.length >= 3 ? profile : [], circles };
        sketches.set(id, s);
        ops.push(s);
        break;
      }
      case "extrude": {
        const sk = text(o.sketch, 40);
        if (!sk || !sketches.has(sk)) return null;
        const depth = through(o.depth) ? null : pos(o.depth);
        if (depth === null && !through(o.depth)) return null;
        const cut = o.cut === true || o.mode === "cut" || o.mode === "remove";
        // Through all only removes: added material needs a length.
        if (depth === null && !cut) return null;
        used.add(sk);
        ops.push({ op: "extrude", name: named(o.name, cut ? "cut" : "extrude"), note, sketch: sk, depth, both: o.both === true || o.symmetric === true, flip: o.flip === true, cut });
        break;
      }
      case "revolve": {
        const sk = text(o.sketch, 40);
        if (!sk || !sketches.has(sk)) return null;
        const angle = num(o.angle) ?? 360;
        if (!angle || Math.abs(angle) > 360) return null;
        const cut = o.cut === true || o.mode === "cut" || o.mode === "remove";
        used.add(sk);
        ops.push({ op: "revolve", name: named(o.name, "revolve"), note, sketch: sk, axis: o.axis === "u" || o.axis === "horizontal" ? "u" : "v", angle, cut });
        break;
      }
      case "hole": {
        const p = plane(o.plane);
        const at = (Array.isArray(o.at) ? (Array.isArray(o.at[0]) ? o.at : [o.at]) : []).slice(0, 32).map(vec2).filter((x): x is Vec2 => !!x);
        const d = pos(o.d ?? o.diameter);
        const depth = through(o.depth) ? null : pos(o.depth);
        if (!p || !at.length || !d || (depth === null && !through(o.depth))) return null;
        ops.push({ op: "hole", name: named(o.name, "hole"), note, plane: p, offset: num(o.offset) ?? 0, at, d, depth, flip: o.flip === true });
        break;
      }
      case "fillet":
      case "chamfer": {
        const sk = text(o.sketch, 40);
        const s = sk ? sketches.get(sk) : undefined;
        const size = pos(o.op === "fillet" ? o.r ?? o.radius : o.d ?? o.distance);
        const raw = Array.isArray(o.corners) ? o.corners : o.corner !== undefined ? [o.corner] : [];
        const corners = [...new Set(raw.map(Number).filter((i) => Number.isInteger(i) && s && i >= 0 && i < s.profile.length))];
        if (!s || !size || !corners.length || !used.has(sk!)) return null;
        ops.push({ op: o.op, name: named(o.name, o.op), note, sketch: sk!, corners, size });
        break;
      }
      default:
        return null;
    }
  }
  if (!ops.some((o) => (o.op === "extrude" || o.op === "revolve") && !o.cut)) return null;
  const sec = sectionRaw && typeof sectionRaw === "object" ? sectionRaw : undefined;
  // A cut with no plane named goes through the front, as a section view usually does.
  const section = sec ? { plane: plane(sec.plane) ?? ("front" as Plane), offset: num(sec.offset) ?? null } : undefined;
  return { title: text(v.title, 80), units: text(v.units, 8) ?? "mm", ops, ...(section ? { section } : {}) };
}

