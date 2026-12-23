import { beforeAll, describe, expect, test } from "bun:test";
import Module, { type ManifoldToplevel } from "manifold-3d";
import { parseModel, type ModelSpec } from "../src/blocks/model/parse";
import { buildModel, cornerPiece, toStl, type StepMesh } from "../src/blocks/model/build";

let M: ManifoldToplevel;
beforeAll(async () => {
  M = await Module();
  M.setup();
});

const bracket = {
  title: "Suporte em L",
  ops: [
    { op: "sketch", id: "perfil", plane: "right", profile: [[0, 0], [50, 0], [50, 10], [10, 10], [10, 60], [0, 60]] },
    { op: "extrude", sketch: "perfil", depth: 80 },
    { op: "hole", plane: "top", offset: 10, at: [[20, 30], [60, 30]], d: 10 },
    { op: "fillet", sketch: "perfil", corner: 3, r: 5 },
  ],
};

function volume(m: StepMesh): number {
  let v = 0;
  const p = (i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
  for (let t = 0; t < m.triangles.length; t += 3) {
    const [a, b, c] = [p(m.triangles[t]), p(m.triangles[t + 1]), p(m.triangles[t + 2])];
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}
const finished = (json: unknown) => {
  const spec = parseModel(json);
  expect(spec).not.toBeNull();
  return buildModel(M, spec as ModelSpec);
};
const polygonCircle = (d: number) => 48 * 0.5 * (d / 2) ** 2 * Math.sin((2 * Math.PI) / 48);

describe("parseModel", () => {
  test("reads the tree, the planes in the learner's words, and leaves names for the viewer", () => {
    const spec = parseModel({ ops: [{ op: "sketch", id: "a", plane: "Direita", profile: [[0, 0], [1, 0], [1, 1], [0, 0]] }, { op: "extrude", sketch: "a", depth: "2,5" }] })!;
    expect(spec.ops.map((o) => o.op)).toEqual(["sketch", "extrude"]);
    expect(spec.ops[0]).toMatchObject({ plane: "right", profile: [[0, 0], [1, 0], [1, 1]], name: "sketch#1" });
    expect(spec.ops[1]).toMatchObject({ depth: 2.5, name: "extrude#1" });
  });

  test("a tree that can't be built is not shown", () => {
    const sketch = { op: "sketch", id: "a", plane: "top", profile: [[0, 0], [1, 0], [1, 1]] };
    expect(parseModel({ ops: [sketch] })).toBeNull(); // no solid
    expect(parseModel({ ops: [sketch, { op: "extrude", sketch: "b", depth: 1 }] })).toBeNull(); // unknown sketch
    expect(parseModel({ ops: [sketch, { op: "extrude", sketch: "a", depth: "through" }] })).toBeNull(); // through all only cuts
    expect(parseModel({ ops: [{ ...sketch, profile: [[0, 0], [1, 0], [2, 0]] }, { op: "extrude", sketch: "a", depth: 1 }] })).toBeNull(); // no area
    expect(parseModel({ ops: [sketch, { op: "fillet", sketch: "a", corner: 0, r: 1 }, { op: "extrude", sketch: "a", depth: 1 }] })).toBeNull(); // fillet before its feature
    expect(parseModel({ ops: [sketch, { op: "loft", sketch: "a" }] })).toBeNull();
  });
});

describe("section", () => {
  test("a cut at the top level, in the learner's words for the plane", () => {
    const spec = parseModel({ ...bracket, section: { plane: "Topo", offset: 5 } })!;
    expect(spec.section).toEqual({ plane: "top", offset: 5 });
    expect(spec.ops).toHaveLength(4);
  });

  test("a cut written as a step of the tree is read as the cut, not refused, and isn't a step", () => {
    const spec = parseModel({ ...bracket, ops: [...bracket.ops, { op: "section", plane: "right" }] })!;
    expect(spec).not.toBeNull();
    expect(spec.section).toEqual({ plane: "right", offset: null });
    expect(spec.ops.map((o) => o.op)).toEqual(["sketch", "extrude", "hole", "fillet"]);
  });

  test("no plane named: through the front; no cut: none", () => {
    expect(parseModel({ ...bracket, section: {} })!.section).toEqual({ plane: "front", offset: null });
    expect(parseModel(bracket)!.section).toBeUndefined();
  });
});

describe("buildModel", () => {
  test("each step is the solid so far, its new faces marked with the feature that made them", () => {
    const b = finished(bracket);
    expect(b.steps[0].mesh).toBeNull();
    expect(b.steps[0].sketch?.outline.length).toBe(6);
    expect(volume(b.steps[1].mesh!)).toBeCloseTo(80000, 0);
    expect(volume(b.steps[2].mesh!)).toBeCloseTo(80000 - 2 * 10 * polygonCircle(10), 0);
    // The inner corner gains its fillet: (r² - πr²/4) along 80, as a polygon.
    expect(volume(b.steps[3].mesh!) - volume(b.steps[2].mesh!)).toBeGreaterThan(400);
    expect(volume(b.steps[3].mesh!) - volume(b.steps[2].mesh!)).toBeLessThan(25 * 80 * (1 - Math.PI / 4) + 10);
    expect(new Set(b.steps[3].mesh!.made)).toEqual(new Set([1, 2, 3]));
    expect(b.extent).toEqual([80, 50, 60]);
    expect(b.steps[2].labels.map((l) => l.text)).toEqual(["Ø10 · 2×"]);
  });

  test("planes as in Onshape: an extrusion from Front goes toward -y, unless flipped", () => {
    const plate = (extra: object) => finished({ ops: [{ op: "sketch", id: "a", plane: "front", profile: [[0, 0], [100, 0], [100, 60], [0, 60]] }, { op: "extrude", sketch: "a", depth: 10, ...extra }] });
    const ys = (b: ReturnType<typeof finished>) => {
      const p = b.steps[1].mesh!.positions;
      const y = Array.from({ length: p.length / 3 }, (_, i) => p[i * 3 + 1]);
      return [Math.min(...y), Math.max(...y)];
    };
    expect(ys(plate({}))).toEqual([-10, 0]);
    expect(ys(plate({ flip: true }))).toEqual([0, 10]);
    expect(ys(plate({ both: true }))).toEqual([-5, 5]);
    expect(volume(plate({ flip: true }).steps[1].mesh!)).toBeCloseTo(60000, 0);
  });

  test("revolves about either axis of the sketch, cuts through all, blind holes", () => {
    const cyl = (plane: string, profile: number[][], axis?: string) => volume(finished({ ops: [{ op: "sketch", id: "a", plane, profile }, { op: "revolve", sketch: "a", axis }] }).steps[1].mesh!);
    expect(cyl("front", [[0, 0], [10, 0], [10, 40], [0, 40]])).toBeCloseTo(12557, -1);
    expect(cyl("top", [[0, 0], [40, 0], [40, 10], [0, 10]], "u")).toBeCloseTo(12557, -1);
    const cut = finished({ ops: [
      { op: "sketch", id: "a", plane: "top", profile: [[0, 0], [100, 0], [100, 60], [0, 60]] },
      { op: "extrude", sketch: "a", depth: 10 },
      { op: "sketch", id: "b", plane: "top", offset: 10, circles: [{ c: [50, 30], d: 20 }] },
      { op: "extrude", sketch: "b", depth: "through", cut: true },
      { op: "hole", plane: "top", offset: 10, at: [15, 15], d: 6, depth: 4 },
    ] });
    expect(volume(cut.steps[3].mesh!)).toBeCloseTo(60000 - 10 * polygonCircle(20), 0);
    expect(volume(cut.steps[4].mesh!)).toBeCloseTo(60000 - 10 * polygonCircle(20) - 4 * polygonCircle(6), 0);
  });
});

test("cornerPiece: a fillet takes off convex corners and fills concave ones", () => {
  const L = [[0, 0], [50, 0], [50, 10], [10, 10], [10, 60], [0, 60]] as [number, number][];
  expect(cornerPiece(L, 1, 5, "fillet")?.convex).toBe(true);
  expect(cornerPiece(L, 3, 5, "fillet")?.convex).toBe(false);
  // The same whichever way round the outline runs.
  expect(cornerPiece([...L].reverse(), 2, 5, "fillet")?.convex).toBe(false);
  // Too big for the edges beside it: left alone.
  expect(cornerPiece(L, 2, 20, "fillet")).toBeNull();
  expect(cornerPiece(L, 1, 3, "chamfer")?.piece.length).toBe(3);
});

test("toStl writes one facet per triangle", () => {
  const b = finished(bracket);
  const stl = toStl(b.steps[1].mesh!, "Suporte em L");
  expect(stl.startsWith("solid Suporte_em_L")).toBe(true);
  expect(stl.match(/facet normal/g)?.length).toBe(b.steps[1].mesh!.triangles.length / 3);
});
