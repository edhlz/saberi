// Diagrams (kx-diagram) and structural formulas (kx-molecule) drawn as SVG in the palette, like
// the graphs. Their layout is worked out when the block is read (diagram.ts, molecule.ts); here
// they are only drawn.
import { For, Index, Show, createUniqueId } from "solid-js";
import type { DiagramSpec } from "./diagram";
import { BOND, type MoleculeSpec } from "./molecule";
import { flat, runs } from "./rich";
import { Frame } from "../Frame";
import { t } from "../../lib/i18n";

/** A label with its sub and superscripts, as tspans that rise and fall from the baseline. */
function Rich(props: { text: string }) {
  let shift = 0;
  return (
    <For each={runs(props.text)}>
      {(r) => {
        const to = r.k === "sub" ? 4 : r.k === "sup" ? -5 : 0;
        const dy = to - shift;
        shift = to;
        return (
          <tspan dy={dy || undefined} font-size={r.k === "n" ? undefined : "0.74em"}>
            {r.s}
          </tspan>
        );
      }}
    </For>
  );
}

// ---------- diagram ----------

export function Diagram(props: { spec: DiagramSpec }) {
  const id = `dg-${createUniqueId()}`;
  const s = () => props.spec;
  return (
    <Frame icon="flow" class="plot figure diagram" title={s().title} kind={t("Diagrama")} note={s().note}>
      <div class="plot-body">
      <svg viewBox={s().view.join(" ")} role="img" aria-label={s().title ? flat(s().title!) : t("Diagrama")}>
        <defs>
          <marker id={`${id}-h`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
            <path d="M0,1 L10,5 L0,9 z" class="dg-head" />
          </marker>
        </defs>
        <Show when={s().axis}>
          {(ax) => <line x1={ax().x1} x2={ax().x2} y1={ax().y} y2={ax().y} class="dg-axis" marker-end={`url(#${id}-h)`} />}
        </Show>
        <Show when={s().layout === "timeline"}>
          <For each={s().nodes}>
            {(u) => (
              <g>
                <line x1={u.x} x2={u.x} y1={0} y2={u.y < 0 ? u.y + u.h / 2 : u.y - u.h / 2} class="dg-stem" />
                <circle cx={u.x} cy={0} r="4.5" class="dg-tick" classList={{ [`pl-c${u.color}`]: u.color !== undefined }} />
              </g>
            )}
          </For>
        </Show>
        <For each={s().edges}>
          {(e) => (
            <path
              d={e.d}
              class="dg-edge"
              classList={{ dashed: e.dashed }}
              marker-end={e.head ? `url(#${id}-h)` : undefined}
              marker-start={e.tail ? `url(#${id}-h)` : undefined}
            />
          )}
        </For>
        <For each={s().nodes}>
          {(u) => {
            const top = u.y - u.h / 2 + 8;
            return (
              <g class="dg-node" classList={{ [`pl-c${u.color}`]: u.color !== undefined, tinted: u.color !== undefined }}>
                <rect x={u.x - u.w / 2} y={u.y - u.h / 2} width={u.w} height={u.h} rx={u.round ? u.h / 2 : 9} class="dg-box" />
                <Index each={u.lines}>
                  {(line, i) => (
                    <text x={u.x} y={top + 13 + i * 17} text-anchor="middle" class="dg-label">
                      <Rich text={line()} />
                    </text>
                  )}
                </Index>
                <Index each={u.sub}>
                  {(line, i) => (
                    <text x={u.x} y={top + u.lines.length * 17 + 12 + i * 15} text-anchor="middle" class="dg-sub">
                      <Rich text={line()} />
                    </text>
                  )}
                </Index>
              </g>
            );
          }}
        </For>
        <For each={s().edges.filter((e) => e.label)}>
          {(e) => (
            <text x={e.lx} y={e.ly + 4} text-anchor="middle" class="dg-elabel">
              <Rich text={e.label!} />
            </text>
          )}
        </For>
      </svg>
      </div>
    </Frame>
  );
}

// ---------- molecule ----------

const ELEMENT_COLOR: Record<string, number> = { N: 0, O: 4, S: 1, P: 1, F: 2, Cl: 2, Br: 2, I: 2, Na: 3, K: 3, Li: 3, Mg: 3, Ca: 3, Fe: 3, Cu: 3, Zn: 3, Al: 3 };

/** A label's digits as subscripts: "CH3" is CH₃, "NH2" is NH₂. */
const formula = (label: string) => label.replace(/(\d+)/g, "_{$1}");

export function Molecule(props: { spec: MoleculeSpec }) {
  const s = () => props.spec;
  /** Half the room a label takes, where bonds stop short of it. */
  const room = (i: number) => {
    const a = s().atoms[i];
    return a.hidden ? 0 : { hw: 5 + a.label.replace(/\d/g, "").length * 4.6, hh: 10 };
  };
  const trim = (i: number, dx: number, dy: number) => {
    const r = room(i);
    if (!r) return 0;
    const len = Math.hypot(dx, dy) || 1;
    return Math.min(r.hw / (Math.abs(dx) / len || 1e-9), r.hh / (Math.abs(dy) / len || 1e-9));
  };
  const bondLines = (k: number) => {
    const b = s().bonds[k];
    const A = s().atoms[b.a];
    const B = s().atoms[b.b];
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const ta = trim(b.a, dx, dy);
    const tb = trim(b.b, dx, dy);
    const [x1, y1, x2, y2] = [A.x + ux * ta, A.y + uy * ta, B.x - ux * tb, B.y - uy * tb];
    const offsets = b.order === 3 ? [0, -4.5, 4.5] : b.order === 2 ? [-2.6, 2.6] : b.order === 1.5 ? [0, 4] : [0];
    return offsets.map((o, i) => {
      // The inner lines of a double or triple bond are a little shorter, as in print.
      const cut = i > 0 && b.order !== 2 ? Math.min(6, len * 0.12) : 0;
      return {
        x1: x1 - uy * o + ux * cut,
        y1: y1 + ux * o + uy * cut,
        x2: x2 - uy * o - ux * cut,
        y2: y2 + ux * o - uy * cut,
        dashed: b.dashed || (b.order === 1.5 && i === 1),
      };
    });
  };
  return (
    <Frame icon="atom" class="plot figure molecule" title={s().title} kind={t("Molécula")} note={s().note}>
      <div class="plot-body">
      <svg viewBox={s().view.join(" ")} role="img" aria-label={s().title ? flat(s().title!) : t("Molécula")} style={{ "max-width": `${Math.min(640, s().view[2] * 1.15)}px` }}>
        <For each={s().atoms.filter((a) => a.highlight)}>{(a) => <circle cx={a.x} cy={a.y} r={BOND * 0.36} class="mol-glow" />}</For>
        <Index each={s().bonds}>
          {(_, k) => (
            <For each={bondLines(k)}>
              {(l) => <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} class="mol-bond" classList={{ dashed: l.dashed }} />}
            </For>
          )}
        </Index>
        <For each={s().atoms}>
          {(a) => {
            const c = ELEMENT_COLOR[a.el];
            return (
              <g class="mol-atom" classList={{ [`pl-c${c}`]: c !== undefined }}>
                <Show when={!a.hidden}>
                  <text x={a.x} y={a.y + 5} text-anchor="middle" class="mol-label">
                    <Rich text={formula(a.label)} />
                  </text>
                </Show>
                <For each={a.pairs}>
                  {(t) => {
                    const r = a.hidden ? 8 : 14;
                    const cx = a.x + Math.cos(t) * r;
                    const cy = a.y + Math.sin(t) * r;
                    const px = -Math.sin(t) * 3.2;
                    const py = Math.cos(t) * 3.2;
                    return (
                      <>
                        <circle cx={cx + px} cy={cy + py} r="1.7" class="mol-dot" />
                        <circle cx={cx - px} cy={cy - py} r="1.7" class="mol-dot" />
                      </>
                    );
                  }}
                </For>
                <Show when={a.charge}>
                  <text x={a.x + Math.cos(a.chargeAt) * 15} y={a.y + Math.sin(a.chargeAt) * 15 + 4} text-anchor="middle" class="mol-charge">
                    {a.charge}
                  </text>
                </Show>
              </g>
            );
          }}
        </For>
      </svg>
      </div>
    </Frame>
  );
}
