// The tutor's other figures: a number line for intervals and inequalities (kx-numberline) and a
// probability tree (kx-tree). Drawn as SVG in the palette, like the graphs (Plot.tsx).
import { For, Show, createMemo, createUniqueId } from "solid-js";
import { fmt, tickStep, type NumberLineSpec, type TreeNode, type TreeSpec } from "./parse";
import { Frame } from "../Frame";
import { t } from "../../lib/i18n";

/** Labels go into the SVG as plain text, so the $…$ of math is dropped. */
const plain = (s: string) => s.replace(/\$/g, "").replace(/\\/g, "");

// ---------- number line ----------

const NW = 560;
const LANE = 24;

export function NumberLine(props: { spec: NumberLineSpec }) {
  const arrow = `nl-arrow-${createUniqueId()}`;
  const s = () => props.spec;
  const [lo, hi] = [props.spec.range[0], props.spec.range[1]];
  const pad = 18;
  const sx = (x: number) => pad + ((x - lo) / (hi - lo)) * (NW - 2 * pad);
  const top = 14;
  const axisY = () => top + s().intervals.length * LANE + (s().intervals.length ? 10 : 4);
  const height = () => axisY() + 32;
  const ticks = createMemo(() => {
    if (s().marks) return s().marks!.map((m) => ({ x: m.x, label: m.label ?? fmt(m.x) }));
    const step = tickStep(hi - lo, 10);
    const out: { x: number; label: string }[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push({ x: v, label: fmt(Math.abs(v) < step * 1e-9 ? 0 : v) });
    return out;
  });
  return (
    <Frame icon="numberline" class="plot figure" title={s().title} kind={t("Reta numérica")} note={s().note}>
      <div class="plot-body">
      <svg viewBox={`0 0 ${NW} ${height()}`} role="img" aria-label={s().title ? plain(s().title!) : t("Reta numérica")}>
        <defs>
          <marker id={arrow} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" class="nl-head" />
          </marker>
          {/* One per colour, sized in the drawing's units so the thick bars don't blow them up. */}
          <For each={[0, 1, 2, 3, 4]}>
            {(c) => (
              <marker id={`${arrow}-${c}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" class={`nl-tip pl-c${c}`} />
              </marker>
            )}
          </For>
        </defs>
        <line x1={4} x2={NW - 4} y1={axisY()} y2={axisY()} class="pl-axis" marker-start={`url(#${arrow})`} marker-end={`url(#${arrow})`} />
        <For each={ticks()}>
          {(tk) => (
            <Show when={tk.x >= lo && tk.x <= hi}>
              <line x1={sx(tk.x)} x2={sx(tk.x)} y1={axisY() - 5} y2={axisY() + 5} class="pl-axis" />
              <text x={sx(tk.x)} y={axisY() + 20} class="pl-tick" text-anchor="middle">
                {plain(tk.label)}
              </text>
            </Show>
          )}
        </For>
        <For each={s().intervals}>
          {(it, i) => {
            const y = () => top + i() * LANE + 8;
            const a = () => (it.from === null ? 2 : sx(Math.max(lo, it.from)));
            const b = () => (it.to === null ? NW - 2 : sx(Math.min(hi, it.to)));
            return (
              <g class={`nl-int pl-c${i() % 5}`}>
                {/* Where each finite end falls on the axis. */}
                <Show when={it.from !== null}>
                  <line x1={a()} x2={a()} y1={y()} y2={axisY()} class="nl-drop" />
                </Show>
                <Show when={it.to !== null}>
                  <line x1={b()} x2={b()} y1={y()} y2={axisY()} class="nl-drop" />
                </Show>
                <line
                  x1={a()}
                  x2={b()}
                  y1={y()}
                  y2={y()}
                  class="nl-bar"
                  marker-start={it.from === null ? `url(#${arrow}-${i() % 5})` : undefined}
                  marker-end={it.to === null ? `url(#${arrow}-${i() % 5})` : undefined}
                />
                <Show when={it.from !== null}>
                  <circle cx={a()} cy={y()} r="5" class="nl-end" classList={{ open: it.fromOpen }} />
                </Show>
                <Show when={it.to !== null}>
                  <circle cx={b()} cy={y()} r="5" class="nl-end" classList={{ open: it.toOpen }} />
                </Show>
                <Show when={it.label}>
                  <text x={(a() + b()) / 2} y={y() - 8} class="pl-label" text-anchor="middle">
                    {plain(it.label!)}
                  </text>
                </Show>
              </g>
            );
          }}
        </For>
        <For each={s().points}>
          {(p) => (
            <Show when={p.x >= lo && p.x <= hi}>
              <circle cx={sx(p.x)} cy={axisY()} r="5" class="pl-pt" classList={{ open: p.open }} />
              <Show when={p.label}>
                <text x={sx(p.x)} y={axisY() - 10} class="pl-label" text-anchor="middle">
                  {plain(p.label!)}
                </text>
              </Show>
            </Show>
          )}
        </For>
      </svg>
      </div>
    </Frame>
  );
}

// ---------- probability tree ----------

/** Rough width of a label in the SVG's 13px font: enough to place the next column. */
const textW = (s: string) => Math.max(10, plain(s).length * 7.4);
const ROW = 36;
/** Room between columns, for the branch and its probability. */
const GAP = 92;

interface Placed {
  n: TreeNode;
  x: number;
  y: number;
  w: number;
  parent?: Placed;
  lit: boolean;
}

export function ProbTree(props: { spec: TreeSpec }) {
  const layout = createMemo(() => {
    const spec = props.spec;
    // Each column as wide as its widest label.
    const widths: number[] = [];
    const measure = (n: TreeNode, d: number) => {
      widths[d] = Math.max(widths[d] ?? 0, n.label ? textW(n.label) + 16 : 8);
      n.children.forEach((c) => measure(c, d + 1));
    };
    measure(spec.root, 0);
    const xs: number[] = [12];
    for (let d = 1; d < widths.length; d++) xs[d] = xs[d - 1] + widths[d - 1] + GAP;
    let leaf = 0;
    const out: Placed[] = [];
    // Leaves take rows in order; a branch sits level with the middle of its children. A
    // highlighted node lights the branches on its way back to the root.
    const place = (n: TreeNode, d: number, parent?: Placed): Placed => {
      const me: Placed = { n, x: xs[d], y: 0, w: widths[d], parent, lit: n.highlight === true };
      out.push(me);
      if (!n.children.length) me.y = 20 + leaf++ * ROW;
      else {
        const kids = n.children.map((c) => place(c, d + 1, me));
        me.y = (kids[0].y + kids[kids.length - 1].y) / 2;
      }
      return me;
    };
    place(spec.root, 0);
    for (const p of out) if (p.lit) for (let q = p.parent; q; q = q.parent) q.lit = true;
    const resultX = xs[xs.length - 1] + widths[widths.length - 1] + 18;
    const hasResult = out.some((p) => p.n.result);
    const width = Math.max(420, resultX + (hasResult ? 90 : 0));
    return { nodes: out, height: leaf * ROW + 8, width, resultX };
  });

  return (
    <Frame icon="branches" class="plot figure" title={props.spec.title} kind={t("Árvore de probabilidade")} note={props.spec.note}>
      <div class="plot-body">
      <svg viewBox={`0 0 ${layout().width} ${layout().height}`} role="img" aria-label={props.spec.title ? plain(props.spec.title) : t("Árvore de probabilidade")}>
        <For each={layout().nodes.filter((p) => p.parent)}>
          {(p) => {
            const x1 = () => p.parent!.x + (p.parent!.n.label ? textW(p.parent!.n.label) + 10 : 4);
            const x2 = () => p.x - 4;
            const lit = () => p.lit;
            return (
              <g>
                <line x1={x1()} y1={p.parent!.y} x2={x2()} y2={p.y} class="tr-edge" classList={{ lit: lit() }} />
                <Show when={p.n.p}>
                  <text
                    x={(x1() + x2()) / 2}
                    y={(p.parent!.y + p.y) / 2 + (p.y < p.parent!.y ? -6 : p.y > p.parent!.y ? 14 : -6)}
                    class="tr-p"
                    classList={{ lit: lit() }}
                    text-anchor="middle"
                  >
                    {plain(p.n.p!)}
                  </text>
                </Show>
              </g>
            );
          }}
        </For>
        <For each={layout().nodes}>
          {(p) => (
            <Show when={p.n.label} fallback={<circle cx={p.x + 2} cy={p.y} r="4" class="tr-root" />}>
              <text x={p.x} y={p.y + 4.5} class="tr-label" classList={{ lit: p.lit }}>
                {plain(p.n.label)}
              </text>
            </Show>
          )}
        </For>
        <For each={layout().nodes.filter((p) => p.n.result)}>
          {(p) => (
            <text x={layout().resultX} y={p.y + 4.5} class="tr-result" classList={{ lit: p.lit }}>
              {plain(p.n.result!)}
            </text>
          )}
        </For>
      </svg>
      </div>
    </Frame>
  );
}
