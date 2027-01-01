// The teacher's pen: the marks a corrected notebook carries. A long "C" beside what's right, an X
// beside what isn't, the "C" struck across for half right, a visto on a step that's finished, and a brace by a note in the margin. Drawn
// with the board's own stroke (perfect-freehand), so they have a pen's weight, not an icon's.
import { getStroke } from "perfect-freehand";
import { For, createUniqueId } from "solid-js";

type Pt = [number, number];
type Kind = "right" | "half" | "wrong" | "done" | "brace";

const C: Pt[] = [[31, 8], [24, 4], [14, 7], [6, 17], [8, 28], [20, 33], [38, 29], [56, 19], [70, 7]];

/** Each mark as its strokes, in the order a hand makes them, in a box of w by h. */
const MARKS: Record<Kind, { w: number; h: number; size: number; strokes: Pt[][] }> = {
  right: { w: 74, h: 38, size: 4.6, strokes: [C] },
  half: { w: 74, h: 38, size: 4.6, strokes: [C, [[34, 17], [41, 25], [49, 35]]] },
  wrong: { w: 34, h: 34, size: 4.6, strokes: [[[5, 6], [13, 13], [21, 22], [29, 29]], [[28, 4], [20, 12], [12, 22], [4, 30]]] },
  done: { w: 34, h: 28, size: 4.4, strokes: [[[3, 14], [7, 18], [11, 24], [16, 15], [23, 8], [31, 3]]] },
  brace: { w: 12, h: 60, size: 3, strokes: [[[10, 3], [5, 7], [5, 18], [6, 26], [2, 30], [6, 34], [5, 43], [5, 53], [10, 57]]] },
};

/** A smooth line through the points (Catmull-Rom), close enough together for the stroke. */
function through(p: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
    for (let s = 0; s < 8; s++) {
      const u = s / 8;
      const at = (k: 0 | 1) =>
        0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3);
      out.push([at(0), at(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
const line = (p: number[][]) => `M${p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}`;

const SHAPES = Object.fromEntries(
  Object.entries(MARKS).map(([kind, m]) => [
    kind,
    m.strokes.map((s) => {
      const mid = through(s);
      return { mid: line(mid), ink: `${line(getStroke(mid, { size: m.size, thinning: 0.6, smoothing: 0.6, streamline: 0.2, simulatePressure: true, last: true }))}Z` };
    }),
  ]),
) as Record<Kind, { mid: string; ink: string }[]>;

/** A few degrees either way, the same every time for the same mark: no two sit alike. */
const tilt = (seed: string) => ([...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) % 7);

export function PenMark(props: {
  kind: Kind;
  /** What it says, read aloud; without it the mark is decoration beside text that says it. */
  label?: string;
  /** Anything that tells this mark from the next, for its tilt. */
  seed?: string;
  /** Made while the learner watches: the pen draws it. */
  draw?: boolean;
  class?: string;
}) {
  const id = createUniqueId();
  const m = () => MARKS[props.kind];
  return (
    <svg
      class={`pen ${props.kind} ${props.class ?? ""}`}
      classList={{ draw: !!props.draw }}
      viewBox={`0 0 ${m().w} ${m().h}`}
      preserveAspectRatio={props.kind === "brace" ? "none" : undefined}
      style={props.seed ? { rotate: `${tilt(props.seed)}deg` } : undefined}
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
    >
      <For each={SHAPES[props.kind]}>
        {(s, i) => (
          <>
            <mask id={`${id}-${i()}`} maskUnits="userSpaceOnUse" x="-6" y="-6" width={m().w + 12} height={m().h + 12}>
              <path class="pen-way" d={s.mid} pathLength="1" style={{ "--i": i() }} />
            </mask>
            <path class="pen-ink" d={s.ink} mask={`url(#${id}-${i()})`} />
          </>
        )}
      </For>
    </svg>
  );
}
