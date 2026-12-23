// Structural formulas the tutor asks for with a kx-molecule block: the atoms and the bonds
// between them, nothing about where they go. The drawing is laid out here by stress
// majorization: each pair of atoms pulled toward the distance a flat drawing would give it
// (a bond, 120° between neighbours, regular polygons for rings), so the model only has to get
// the chemistry right, never the coordinates.

export interface MAtom {
  label: string;
  /** The element, for its colour: the label's first symbol ("C" in "CH3"). */
  el: string;
  charge?: string;
  lone: number;
  highlight: boolean;
  /** Drawn without a label: a carbon in a skeletal formula. */
  hidden: boolean;
  x: number;
  y: number;
  /** Angles (radians) of the lone pairs, and of the charge. */
  pairs: number[];
  chargeAt: number;
}
export interface MBond {
  a: number;
  b: number;
  order: 1 | 1.5 | 2 | 3;
  dashed: boolean;
}
export interface MoleculeSpec {
  title?: string;
  /** The tutor's note under the drawing. */
  note?: string;
  atoms: MAtom[];
  bonds: MBond[];
  view: [number, number, number, number];
}

const MAX_ATOMS = 40;
const MAX_BONDS = 60;
/** A bond's length in the drawing. */
export const BOND = 46;

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

export function parseMolecule(v: any): MoleculeSpec | null {
  if (!v || typeof v !== "object" || !Array.isArray(v.atoms)) return null;
  const skeletal = v.skeletal === true;
  const atoms: MAtom[] = [];
  const index = new Map<string, number>();
  v.atoms.slice(0, MAX_ATOMS).forEach((a: any, i: number) => {
    const label = typeof a === "string" ? text(a, 6) : text(a?.el ?? a?.label, 6);
    if (!label || !/^[A-Za-z][A-Za-z0-9]{0,5}$/.test(label)) return;
    const el = /^[A-Z][a-z]?/.exec(label)?.[0] ?? label;
    const charge = typeof a === "object" ? (typeof a.charge === "number" ? (a.charge > 0 ? `${a.charge === 1 ? "" : a.charge}+` : a.charge < 0 ? `${a.charge === -1 ? "" : -a.charge}−` : undefined) : text(a.charge, 4)?.replace(/-/g, "−")) : undefined;
    const lone = typeof a === "object" && Number.isInteger(a.lone) ? Math.max(0, Math.min(4, a.lone)) : 0;
    // Atoms are named by their id or by their place in the list.
    index.set(String(i), atoms.length);
    if (typeof a === "object" && text(a.id, 20)) index.set(text(a.id, 20)!, atoms.length);
    atoms.push({ label, el, charge, lone, highlight: a?.highlight === true, hidden: false, x: 0, y: 0, pairs: [], chargeAt: -Math.PI / 4 });
  });
  if (!atoms.length) return null;

  const bonds: MBond[] = [];
  const seen = new Set<string>();
  for (const b of Array.isArray(v.bonds) ? v.bonds.slice(0, MAX_BONDS) : []) {
    const [ra, rb, ro] = Array.isArray(b) ? b : [b?.from ?? b?.a, b?.to ?? b?.b, b?.order];
    const a = index.get(String(ra));
    const c = index.get(String(rb));
    if (a === undefined || c === undefined || a === c) continue;
    const key = a < c ? `${a}-${c}` : `${c}-${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const order = ro === 2 || ro === 3 || ro === 1.5 ? ro : ro === "aromatic" ? 1.5 : 1;
    bonds.push({ a, b: c, order, dashed: !Array.isArray(b) && b?.dashed === true });
  }

  const degree = new Array(atoms.length).fill(0);
  for (const b of bonds) degree[b.a]++, degree[b.b]++;
  if (skeletal) for (const [i, a] of atoms.entries()) a.hidden = a.label === "C" && degree[i] > 0 && !a.charge && !a.highlight;

  layout(atoms, bonds);
  decorate(atoms, bonds);

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of atoms) {
    const r = a.lone || a.charge ? 26 : 14;
    x0 = Math.min(x0, a.x - r - (a.label.length - 1) * 5);
    x1 = Math.max(x1, a.x + r + (a.label.length - 1) * 5);
    y0 = Math.min(y0, a.y - r);
    y1 = Math.max(y1, a.y + r);
  }
  const pad = 8;
  return { title: text(v.title, 120), note: text(v.note, 400), atoms, bonds, view: [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad] };
}

// ---------- layout ----------

/** The distance between the ends of a zigzag chain of k bonds, in bond lengths. */
const zigzag = (k: number) => Math.sqrt((k * Math.sqrt(3)) ** 2 / 4 + (k % 2 ? 0.25 : 0));

function layout(atoms: MAtom[], bonds: MBond[]) {
  const n = atoms.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const b of bonds) adj[b.a].push(b.b), adj[b.b].push(b.a);

  // Bonds between every pair, by breadth-first search.
  const dist = Array.from({ length: n }, (_, s) => {
    const d = new Array(n).fill(Infinity);
    d[s] = 0;
    const q = [s];
    for (let h = 0; h < q.length; h++) for (const w of adj[q[h]]) if (d[w] === Infinity) (d[w] = d[q[h]] + 1), q.push(w);
    return d;
  });

  // The smallest ring through each bond (up to 8 atoms): the shortest way round without it.
  const rings: number[][] = [];
  const ringKeys = new Set<string>();
  for (const b of bonds) {
    const prev = new Array(n).fill(-1);
    prev[b.a] = b.a;
    const q = [b.a];
    for (let h = 0; h < q.length && prev[b.b] < 0; h++)
      for (const w of adj[q[h]]) {
        if (prev[w] >= 0 || (q[h] === b.a && w === b.b)) continue;
        prev[w] = q[h];
        q.push(w);
      }
    if (prev[b.b] < 0) continue;
    const path = [b.b];
    while (path[path.length - 1] !== b.a) path.push(prev[path[path.length - 1]]);
    if (path.length > 8) continue;
    const key = [...path].sort((p, q) => p - q).join(",");
    if (!ringKeys.has(key)) ringKeys.add(key), rings.push(path);
  }

  // The distance each pair would have in a tidy drawing, and how much it counts.
  const target: number[][] = [];
  const weight: number[][] = [];
  for (let i = 0; i < n; i++) {
    target.push([]);
    weight.push([]);
    for (let j = 0; j < n; j++) {
      const k = dist[i][j];
      const t = k === Infinity ? 3.2 : zigzag(k);
      target[i][j] = t * BOND;
      weight[i][j] = k === Infinity ? 0.02 / (t * t) : 1 / (t * t);
    }
  }
  // Across an atom with a triple bond or two double bonds (CO2, an alkyne), a straight line.
  const multiple = (i: number, order: number) => bonds.filter((b) => (b.a === i || b.b === i) && b.order === order).length;
  for (let j = 0; j < n; j++) {
    if (adj[j].length !== 2 || !(multiple(j, 3) >= 1 || multiple(j, 2) >= 2)) continue;
    const [i, k] = adj[j];
    target[i][k] = target[k][i] = 2 * BOND;
  }
  // Atoms of one ring sit on a regular polygon.
  for (const r of [...rings].sort((p, q) => q.length - p.length)) {
    const m = r.length;
    for (let p = 0; p < m; p++)
      for (let q = p + 1; q < m; q++) {
        const k = Math.min(q - p, m - (q - p));
        const t = Math.sin((Math.PI * k) / m) / Math.sin(Math.PI / m);
        target[r[p]][r[q]] = target[r[q]][r[p]] = t * BOND;
        weight[r[p]][r[q]] = weight[r[q]][r[p]] = 2 / (t * t);
      }
  }

  // Start from classical scaling (the two main directions of the distances), then majorize.
  const xy = mds(target);
  for (let it = 0; it < 300; it++) {
    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0, sw = 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const dx = xy[i][0] - xy[j][0];
        const dy = xy[i][1] - xy[j][1];
        const d = Math.hypot(dx, dy) || 1e-3;
        const w = weight[i][j];
        sx += w * (xy[j][0] + (target[i][j] * dx) / d);
        sy += w * (xy[j][1] + (target[i][j] * dy) / d);
        sw += w;
      }
      if (sw) xy[i] = [sx / sw, sy / sw];
    }
  }

  // The longer side across: rotate the main axis of the atoms to the horizontal.
  const mx = xy.reduce((s, p) => s + p[0], 0) / n;
  const my = xy.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of xy) (sxx += (x - mx) ** 2), (syy += (y - my) ** 2), (sxy += (x - mx) * (y - my));
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const c = Math.cos(-angle);
  const s = Math.sin(-angle);
  atoms.forEach((a, i) => {
    const x = xy[i][0] - mx;
    const y = xy[i][1] - my;
    a.x = x * c - y * s;
    a.y = x * s + y * c;
  });
}

/** Classical multidimensional scaling to two dimensions, by power iteration. */
function mds(d: number[][]): [number, number][] {
  const n = d.length;
  if (n === 1) return [[0, 0]];
  const sq = d.map((r) => r.map((v) => v * v));
  const rowMean = sq.map((r) => r.reduce((s, v) => s + v, 0) / n);
  const all = rowMean.reduce((s, v) => s + v, 0) / n;
  const B = sq.map((r, i) => r.map((v, j) => -0.5 * (v - rowMean[i] - rowMean[j] + all)));
  const vecs: number[][] = [];
  const vals: number[] = [];
  for (let k = 0; k < 2; k++) {
    // A fixed, uneven start, so the result is the same every time.
    let v = Array.from({ length: n }, (_, i) => Math.sin(i * 1.7 + k * 2.3 + 0.5));
    let lambda = 0;
    for (let it = 0; it < 200; it++) {
      const w = B.map((r) => r.reduce((s, x, j) => s + x * v[j], 0));
      for (let p = 0; p < vecs.length; p++) {
        const dot = vecs[p].reduce((s, x, j) => s + x * v[j], 0);
        for (let j = 0; j < n; j++) w[j] -= vals[p] * dot * vecs[p][j];
      }
      const norm = Math.hypot(...w) || 1;
      lambda = norm;
      v = w.map((x) => x / norm);
    }
    vecs.push(v);
    vals.push(lambda);
  }
  return Array.from({ length: n }, (_, i) => [vecs[0][i] * Math.sqrt(vals[0]) + i * 1e-3, vecs[1][i] * Math.sqrt(vals[1])]);
}

/** Lone pairs and the charge go where there is most room around the atom. */
function decorate(atoms: MAtom[], bonds: MBond[]) {
  atoms.forEach((a, i) => {
    const taken: number[] = [];
    for (const b of bonds) {
      const o = b.a === i ? atoms[b.b] : b.b === i ? atoms[b.a] : null;
      if (o) taken.push(Math.atan2(o.y - a.y, o.x - a.x));
    }
    const gap = (t: number) => (taken.length ? Math.min(...taken.map((u) => Math.abs(Math.atan2(Math.sin(t - u), Math.cos(t - u))))) : Math.PI);
    const best = (prefer: number) => {
      let pick = prefer;
      let room = -1;
      for (let s = 0; s < 72; s++) {
        const t = prefer + (s * Math.PI) / 36;
        const g = gap(t) - s * 1e-4;
        if (g > room) (room = g), (pick = t);
      }
      return pick;
    };
    for (let p = 0; p < a.lone; p++) {
      // A lone atom with none of its own bonds: pairs at top, bottom, left, right.
      const t = best(-Math.PI / 2);
      a.pairs.push(t);
      taken.push(t);
    }
    if (a.charge) a.chargeAt = best(-Math.PI / 4);
  });
}
