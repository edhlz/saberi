// Builds the part of a kx-model, feature by feature, with Manifold (exact booleans on triangle
// meshes): the solid after each step of the tree, every triangle marked with the feature that made
// it so the viewer can light the newest one, and the dimensions to show at each step. Fillets and
// chamfers round a corner of a sketch's outline along the whole feature made from it, the way an
// edge fillet on a straight extrusion does.
import type { CrossSection, Manifold, ManifoldToplevel, Mat4 } from "manifold-3d";
import { area2, type Corner, type ModelSpec, type Plane, type Sketch, type Vec2 } from "./parse";

export type V3 = [number, number, number];

/** A 2D region, made on demand: `swap` trades its coordinates. */
type Shape2 = (swap: boolean) => CrossSection;

export interface StepMesh {
  /** xyz per vertex. */
  positions: Float32Array;
  /** Three vertex indices per triangle. */
  triangles: Uint32Array;
  /** Per triangle: the index of the feature that made it, or -1. */
  made: Int16Array;
}

export interface Label {
  at: V3;
  /** The value; "@through" for a cut or hole through all. */
  text: string;
}

export interface StepView {
  /** The solid after this step; null while there is none yet (the first sketch). */
  mesh: StepMesh | null;
  /** A sketch step: its outline and circles, in space, and the plane around them. */
  sketch?: { outline: V3[]; circles: V3[][]; plane: V3[] };
  labels: Label[];
  /** Dimension lines. */
  lines: [V3, V3][];
}

export interface Built {
  steps: StepView[];
  /** The largest extent of the finished part, to frame the view. */
  size: number;
  /** Its extent along x, y and z. */
  extent: V3;
  center: V3;
}

const FRAMES: Record<Plane, { u: V3; v: V3; n: V3; axis: 0 | 1 | 2 }> = {
  // Onshape's planes: Top is XY, Front is XZ (seen from -Y), Right is YZ.
  top: { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], axis: 2 },
  front: { u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0], axis: 1 },
  right: { u: [0, 1, 0], v: [0, 0, 1], n: [1, 0, 0], axis: 0 },
};

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const neg = (a: V3): V3 => scale(a, -1);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function origin(plane: Plane, offset: number): V3 {
  const o: V3 = [0, 0, 0];
  o[FRAMES[plane].axis] = offset;
  return o;
}

/** A point of a sketch on `plane`, in space. */
function onPlane(plane: Plane, offset: number, [a, b]: Vec2): V3 {
  const f = FRAMES[plane];
  return add(origin(plane, offset), add(scale(f.u, a), scale(f.v, b)));
}

/** Column-major 4×4 matrix taking local x, y, z to the given axes, then moving to `o`. */
const mat = (x: V3, y: V3, z: V3, o: V3): Mat4 => [...x, 0, ...y, 0, ...z, 0, ...o, 1] as Mat4;

const circle = (c: Vec2, d: number, n = 48): Vec2[] =>
  Array.from({ length: n }, (_, i) => [c[0] + (d / 2) * Math.cos((2 * Math.PI * i) / n), c[1] + (d / 2) * Math.sin((2 * Math.PI * i) / n)] as Vec2);

/** Anticlockwise, as Manifold fills only positive areas. */
const ccw = (pts: Vec2[]) => (area2(pts) < 0 ? [...pts].reverse() : pts);

/** A number as a dimension: "80", "12.5". */
const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** The region a fillet (or chamfer) takes off or adds at corner `i` of an outline: between the
 * sharp corner and the arc. `convex` corners lose it; concave ones gain it. */
export function cornerPiece(profile: Vec2[], i: number, size: number, kind: "fillet" | "chamfer"): { piece: Vec2[]; convex: boolean; mid: Vec2 } | null {
  const n = profile.length;
  const P = profile[i];
  const A = profile[(i - 1 + n) % n];
  const B = profile[(i + 1) % n];
  const la = Math.hypot(A[0] - P[0], A[1] - P[1]);
  const lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
  const d1: Vec2 = [(A[0] - P[0]) / la, (A[1] - P[1]) / la];
  const d2: Vec2 = [(B[0] - P[0]) / lb, (B[1] - P[1]) / lb];
  const cos = Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1]));
  const theta = Math.acos(cos);
  // A straight run or a spike: no corner to round.
  if (theta < 1e-3 || Math.PI - theta < 1e-3) return null;
  const turn = (P[0] - A[0]) * (B[1] - P[1]) - (P[1] - A[1]) * (B[0] - P[0]);
  const convex = Math.sign(turn) === Math.sign(area2(profile));
  if (kind === "chamfer") {
    if (size >= Math.min(la, lb)) return null;
    const T1: Vec2 = [P[0] + d1[0] * size, P[1] + d1[1] * size];
    const T2: Vec2 = [P[0] + d2[0] * size, P[1] + d2[1] * size];
    return { piece: ccw([P, T1, T2]), convex, mid: [(T1[0] + T2[0]) / 2, (T1[1] + T2[1]) / 2] };
  }
  const t = size / Math.tan(theta / 2);
  if (t >= Math.min(la, lb)) return null;
  const T1: Vec2 = [P[0] + d1[0] * t, P[1] + d1[1] * t];
  const T2: Vec2 = [P[0] + d2[0] * t, P[1] + d2[1] * t];
  const bl = Math.hypot(d1[0] + d2[0], d1[1] + d2[1]);
  const bis: Vec2 = [(d1[0] + d2[0]) / bl, (d1[1] + d2[1]) / bl];
  const h = size / Math.sin(theta / 2);
  const C: Vec2 = [P[0] + bis[0] * h, P[1] + bis[1] * h];
  let a1 = Math.atan2(T1[1] - C[1], T1[0] - C[0]);
  let a2 = Math.atan2(T2[1] - C[1], T2[0] - C[0]);
  // The short way round: the arc that faces the corner.
  let sweep = a2 - a1;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const steps = Math.max(4, Math.ceil((Math.abs(sweep) / (Math.PI / 2)) * 12));
  const arc: Vec2[] = [];
  for (let k = 0; k <= steps; k++) {
    const a = a1 + (sweep * k) / steps;
    arc.push([C[0] + size * Math.cos(a), C[1] + size * Math.sin(a)]);
  }
  const am = a1 + sweep / 2;
  return { piece: ccw([P, ...arc]), convex, mid: [C[0] + size * Math.cos(am), C[1] + size * Math.sin(am)] };
}

export function buildModel(M: ManifoldToplevel, spec: ModelSpec): Built {
  const { CrossSection: CS, Manifold: MF } = M;
  const trash: { delete(): void }[] = [];
  const keep = <T extends { delete(): void }>(x: T): T => (trash.push(x), x);
  // Long enough to pass through anything in the part, for cuts and holes through all.
  let reach = 10;
  for (const o of spec.ops) {
    if (o.op === "sketch") {
      reach = Math.max(reach, Math.abs(o.offset), ...o.profile.flat().map(Math.abs), ...o.circles.map((c) => Math.abs(c.c[0]) + Math.abs(c.c[1]) + c.d));
    } else if (o.op === "extrude" && o.depth) reach = Math.max(reach, o.depth);
    else if (o.op === "hole") reach = Math.max(reach, Math.abs(o.offset), ...o.at.flat().map(Math.abs), o.depth ?? 0);
  }
  const L = reach * 6;

  const sketches = new Map<string, Sketch>();
  /** The features made from each sketch: a fillet on it goes along each of them. */
  const madeFrom = new Map<string, { tool: (shape: Shape2, longer: number) => Manifold; cut: boolean }[]>();
  const opOf = new Map<number, number>();
  let solid: Manifold | null = null;
  const steps: StepView[] = [];

  /** A sketch's region as Manifold's 2D shape; `swap` trades its two coordinates (to revolve
   * about the sketch's horizontal axis). */
  const shapeOf =
    (outline: Vec2[], holes: Vec2[][] = []): Shape2 =>
    (swap) => {
      const sw = (pts: Vec2[]) => ccw(swap ? pts.map(([a, b]) => [b, a] as Vec2) : pts);
      let cs: CrossSection = keep(new CS(sw(outline)));
      if (holes.length) cs = keep(cs.subtract(keep(new CS(holes.map(sw)))));
      return cs;
    };
  const section = (s: Sketch): Shape2 => {
    if (s.profile.length) return shapeOf(s.profile, s.circles.map((c) => circle(c.c, c.d)));
    return (swap) => keep(CS.union(s.circles.map((c) => shapeOf(circle(c.c, c.d))(swap))));
  };
  const combine = (tool: Manifold, cut: boolean, i: number) => {
    const t = keep(tool.asOriginal());
    opOf.set(t.originalID(), i);
    if (cut) solid = solid ? keep(solid.subtract(t)) : solid;
    else solid = solid ? keep(solid.add(t)) : t;
  };

  spec.ops.forEach((op, i) => {
    const labels: Label[] = [];
    const lines: [V3, V3][] = [];
    let sketchView: StepView["sketch"];
    if (op.op === "sketch") {
      sketches.set(op.id, op);
      const w = (p: Vec2) => onPlane(op.plane, op.offset, p);
      const outline = op.profile.map(w);
      const circles = op.circles.map((c) => circle(c.c, c.d, 64).map(w));
      // The plane, a little larger than what's drawn on it.
      const pts = [...op.profile, ...op.circles.flatMap((c) => [[c.c[0] - c.d / 2, c.c[1] - c.d / 2] as Vec2, [c.c[0] + c.d / 2, c.c[1] + c.d / 2] as Vec2])];
      const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
      const [y0, y1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
      const m = Math.max(x1 - x0, y1 - y0) * 0.12 + 1;
      const plane: V3[] = [w([x0 - m, y0 - m]), w([x1 + m, y0 - m]), w([x1 + m, y1 + m]), w([x0 - m, y1 + m])];
      sketchView = { outline, circles, plane };
      if (op.profile.length <= 16)
        op.profile.forEach((p, k) => {
          const q = op.profile[(k + 1) % op.profile.length];
          labels.push({ at: w([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]), text: fmt(Math.hypot(q[0] - p[0], q[1] - p[1])) });
        });
      op.circles.slice(0, 6).forEach((c) => labels.push({ at: w([c.c[0] + c.d / 2, c.c[1]]), text: `Ø${fmt(c.d)}` }));
    } else if (op.op === "extrude") {
      const s = sketches.get(op.sketch)!;
      const f = FRAMES[s.plane];
      const dir = op.flip ? neg(f.n) : f.n;
      const o = origin(s.plane, s.offset);
      // Against the normal: built along it, then moved back, so the frame stays right-handed.
      const tool = (shape: Shape2, longer: number) => {
        const cs = shape(false);
        let e: Manifold;
        if (op.depth === null) e = keep(cs.extrude(L, 0, 0, [1, 1], true));
        else {
          e = keep(cs.extrude(op.depth + 2 * longer, 0, 0, [1, 1], op.both));
          if (!op.both) e = keep(e.translate(0, 0, op.flip ? -(op.depth + longer) : -longer));
        }
        return keep(e.transform(mat(f.u, f.v, f.n, o)));
      };
      combine(tool(section(s), 0), op.cut, i);
      (madeFrom.get(op.sketch) ?? madeFrom.set(op.sketch, []).get(op.sketch)!).push({ tool, cut: op.cut });
      const p0 = s.profile.length ? s.profile[0] : ([s.circles[0].c[0] + s.circles[0].d / 2, s.circles[0].c[1]] as Vec2);
      // The dimension stands off the part, away from the outline's middle, not on its edge.
      const pts = s.profile.length ? s.profile : s.circles.map((c) => c.c);
      const mid: Vec2 = [pts.reduce((x, p) => x + p[0], 0) / pts.length, pts.reduce((x, p) => x + p[1], 0) / pts.length];
      const span = Math.max(...pts.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1])), 1);
      const out = Math.hypot(p0[0] - mid[0], p0[1] - mid[1]) || 1;
      const a = onPlane(s.plane, s.offset, [p0[0] + ((p0[0] - mid[0]) / out) * span * 0.18, p0[1] + ((p0[1] - mid[1]) / out) * span * 0.18]);
      if (op.depth === null) labels.push({ at: a, text: "@through" });
      else {
        const from = op.both ? add(a, scale(dir, -op.depth / 2)) : a;
        const to = add(from, scale(dir, op.depth));
        lines.push([from, to]);
        labels.push({ at: scale(add(from, to), 0.5), text: fmt(op.depth) });
      }
    } else if (op.op === "revolve") {
      const s = sketches.get(op.sketch)!;
      const f = FRAMES[s.plane];
      const o = origin(s.plane, s.offset);
      // Manifold turns a 2D shape about its y axis, which becomes z: about the sketch's vertical
      // axis that is the sketch as drawn; about its horizontal one, the sketch with u and v traded.
      const tool = (shape: Shape2, _longer = 0) =>
        op.axis === "v"
          ? keep(keep(shape(false).revolve(96, op.angle)).transform(mat(f.u, neg(f.n), f.v, o)))
          : keep(keep(shape(true).revolve(96, op.angle)).transform(mat(f.v, f.n, f.u, o)));
      combine(tool(section(s), 0), op.cut, i);
      (madeFrom.get(op.sketch) ?? madeFrom.set(op.sketch, []).get(op.sketch)!).push({ tool, cut: op.cut });
      const pts = s.profile.length ? s.profile : s.circles.map((c) => c.c);
      const c: Vec2 = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
      labels.push({ at: onPlane(s.plane, s.offset, c), text: `${fmt(Math.abs(op.angle))}°` });
    } else if (op.op === "hole") {
      const f = FRAMES[op.plane];
      const a = op.flip ? f.n : neg(f.n);
      // Any two directions square to the hole's axis, right-handed with it.
      const helper: V3 = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const p = cross(helper, a);
      const pl = Math.hypot(...p);
      const pu = scale(p, 1 / pl);
      const q = cross(a, pu);
      const cyls = op.at.map((at) => {
        const P = onPlane(op.plane, op.offset, at);
        const c = keep(MF.cylinder(op.depth ?? L, op.d / 2, op.d / 2, 48, op.depth === null));
        return keep(c.transform(mat(pu, q, a, P)));
      });
      combine(keep(MF.union(cyls)), true, i);
      // Above the face it's drilled from, so it doesn't cover the hole.
      const first = add(onPlane(op.plane, op.offset, op.at[0]), scale(op.flip ? neg(f.n) : f.n, op.d * 1.2));
      labels.push({ at: first, text: `Ø${fmt(op.d)}${op.at.length > 1 ? ` · ${op.at.length}×` : ""}${op.depth === null ? "" : ` ↧${fmt(op.depth)}`}` });
    } else {
      const c = op as Corner;
      const s = sketches.get(c.sketch)!;
      const feats = madeFrom.get(c.sketch) ?? [];
      const pieces: { piece: Vec2[]; convex: boolean; mid: Vec2 }[] = [];
      for (const k of c.corners) {
        const p = cornerPiece(s.profile, k, c.size, c.op);
        if (p) pieces.push(p);
      }
      for (const p of pieces) {
        const shape = shapeOf(p.piece);
        for (const f of feats) {
          // A convex corner of added material loses the piece; a concave one gains it (and the
          // other way round for a cut).
          const take = p.convex !== f.cut;
          // Longer than the feature, so the piece's ends don't sit on the part's faces.
          combine(f.tool(shape, take ? 0.01 * reach : 0), take, i);
        }
      }
      if (pieces[0]) labels.push({ at: onPlane(s.plane, s.offset, pieces[0].mid), text: `${c.op === "fillet" ? "R" : "C"}${fmt(c.size)}` });
    }

    steps.push({ mesh: solid ? meshOf(solid as Manifold) : null, sketch: sketchView, labels, lines });
  });

  function meshOf(m: Manifold): StepMesh {
    const g = m.getMesh();
    const n = g.vertProperties.length / g.numProp;
    const positions = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = g.vertProperties[i * g.numProp + k];
    const tris = g.triVerts.length / 3;
    const made = new Int16Array(tris).fill(-1);
    for (let r = 0; r < g.runOriginalID.length; r++) {
      const op = opOf.get(g.runOriginalID[r]) ?? -1;
      made.fill(op, g.runIndex[r] / 3, g.runIndex[r + 1] / 3);
    }
    return { positions, triangles: new Uint32Array(g.triVerts), made };
  }

  // The frame: the finished part's bounds.
  const last = steps[steps.length - 1]?.mesh;
  let lo: V3 = [Infinity, Infinity, Infinity];
  let hi: V3 = [-Infinity, -Infinity, -Infinity];
  if (last)
    for (let i = 0; i < last.positions.length; i += 3)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], last.positions[i + k]);
        hi[k] = Math.max(hi[k], last.positions[i + k]);
      }
  if (!last || !Number.isFinite(lo[0])) [lo, hi] = [[-reach, -reach, -reach], [reach, reach, reach]];
  for (const t of trash.reverse()) {
    try {
      t.delete();
    } catch {
      // Already freed with what it was made from.
    }
  }
  const extent: V3 = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  return { steps, size: Math.max(...extent), extent, center: scale(add(lo, hi), 0.5) };
}

/** The part as an ASCII STL, to open in a CAD program or slicer. */
export function toStl(mesh: StepMesh, name: string): string {
  const p = mesh.positions;
  const out = [`solid ${name.replace(/\s+/g, "_")}`];
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    const [a, b, c] = [mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]].map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]] as V3);
    const nrm = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    const l = Math.hypot(...nrm) || 1;
    out.push(`facet normal ${nrm.map((x) => (x / l).toFixed(6)).join(" ")}`, " outer loop");
    for (const v of [a, b, c]) out.push(`  vertex ${v.map((x) => x.toFixed(4)).join(" ")}`);
    out.push(" endloop", "endfacet");
  }
  out.push(`endsolid ${name.replace(/\s+/g, "_")}`);
  return out.join("\n");
}
