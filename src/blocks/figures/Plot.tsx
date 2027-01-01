// A kx-plot block drawn: the curves, points and arrows the tutor asked for, on axes with a
// grid, sliders that move a parameter, and a readout of the curves' values under the pointer.
import { For, Show, createMemo, createSignal, createUniqueId } from "solid-js";
import { autoY, fmt, tickStep, type PlotSpec } from "./parse";
import { Markdown } from "../../components/Message";
import { Frame } from "../Frame";
import { t } from "../../lib/i18n";

const W = 560;
const H = 340;
/** Samples across the width: enough for a smooth curve, few enough to redraw while sliding. */
const SAMPLES = 480;

/** Point labels go into the SVG as plain text, so the $…$ of math is dropped. */
const plain = (s: string) => s.replace(/\$/g, "").replace(/\\/g, "");

export function Plot(props: { spec: PlotSpec }) {
  const clip = `plot-${createUniqueId()}`;
  const arrow = `arrow-${createUniqueId()}`;
  const [vals, setVals] = createSignal<Record<string, number>>(Object.fromEntries(props.spec.sliders.map((s) => [s.name, s.value])));
  const [hover, setHover] = createSignal<number | null>(null);
  // The tutor's table is open from the start; without one, the button shows the values at the
  // grid's x marks.
  const [showTable, setShowTable] = createSignal(!!props.spec.table);

  // The view is set once, at the sliders' first values: a range that followed the slider
  // would hide the very change the learner is watching.
  const view = createMemo(() => {
    const s = props.spec;
    // A little room around the ranges the tutor gave, so a point on the edge shows whole.
    const pad = ([a, b]: [number, number]): [number, number] => [a - (b - a) * 0.03, b + (b - a) * 0.03];
    let [x0, x1] = pad(s.x);
    let [y0, y1] = s.y ? pad(s.y) : autoY(s, Object.fromEntries(s.sliders.map((o) => [o.name, o.value])));
    if (s.equal) {
      // The wider of the two spans sets the scale; the other grows around its centre.
      const per = Math.max((x1 - x0) / W, (y1 - y0) / H);
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      [x0, x1] = [cx - (per * W) / 2, cx + (per * W) / 2];
      [y0, y1] = [cy - (per * H) / 2, cy + (per * H) / 2];
    }
    return { x0, x1, y0, y1 };
  });
  const sx = (x: number) => ((x - view().x0) / (view().x1 - view().x0)) * W;
  const sy = (y: number) => H - ((y - view().y0) / (view().y1 - view().y0)) * H;

  const ticks = createMemo(() => {
    const { x0, x1, y0, y1 } = view();
    const list = (a: number, b: number, step: number) => {
      const out: number[] = [];
      for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
      return out;
    };
    return { x: list(x0, x1, tickStep(x1 - x0)), y: list(y0, y1, tickStep(y1 - y0, 6)) };
  });

  const tableXs = () => props.spec.table ?? ticks().x.slice(0, 13);

  /** The curve as an SVG path, broken where it leaves the reals or jumps (an asymptote). */
  function path(f: (x: number) => number) {
    const { x0, x1, y0, y1 } = view();
    const span = y1 - y0;
    let d = "";
    let prev: number | null = null;
    for (let i = 0; i <= SAMPLES; i++) {
      const x = x0 + ((x1 - x0) * i) / SAMPLES;
      const y = f(x);
      if (!Number.isFinite(y) || Math.abs(y - y0) > span * 50) {
        prev = null;
        continue;
      }
      const jump = prev !== null && Math.abs(y - prev) > span * 2;
      d += `${prev === null || jump ? "M" : "L"}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
      prev = y;
    }
    return d;
  }

  function area(f: (x: number) => number, a: number, b: number) {
    const lo = Math.max(Math.min(a, b), view().x0);
    const hi = Math.min(Math.max(a, b), view().x1);
    if (!(hi > lo)) return "";
    const n = 160;
    let d = `M${sx(lo).toFixed(1)},${sy(0).toFixed(1)}`;
    for (let i = 0; i <= n; i++) {
      const x = lo + ((hi - lo) * i) / n;
      const y = f(x);
      d += `L${sx(x).toFixed(1)},${sy(Number.isFinite(y) ? Math.max(view().y0, Math.min(view().y1, y)) : 0).toFixed(1)}`;
    }
    return `${d}L${sx(hi).toFixed(1)},${sy(0).toFixed(1)}Z`;
  }

  const at = (x: number) => ({ ...vals(), x });
  const inView = (v: number, a: number, b: number) => v >= a && v <= b;
  // The axes sit at zero when it is in view, at the edge otherwise.
  const axisY = () => Math.min(H, Math.max(0, sy(0)));
  const axisX = () => Math.min(W, Math.max(0, sx(0)));

  function onMove(e: PointerEvent) {
    const svg = e.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const x = view().x0 + ((e.clientX - r.left) / r.width) * (view().x1 - view().x0);
    setHover(x);
  }

  const readout = () => {
    const x = hover();
    if (x === null || !props.spec.functions.length) return null;
    const parts = props.spec.functions.map((fn, i) => {
      const y = fn.f(at(x));
      return `${plain(fn.label ?? (props.spec.functions.length > 1 ? `f${i + 1}` : "y"))} = ${Number.isFinite(y) ? fmt(y) : "—"}`;
    });
    return `x = ${fmt(x)} · ${parts.join(" · ")}`;
  };

  return (
    <Frame
      icon="curve"
      class="plot"
      title={props.spec.title}
      kind={t("Gráfico")}
      note={props.spec.note}
      actions={
        <Show when={props.spec.functions.length}>
          <button class="btn small ghost kx-toggle" classList={{ on: showTable() }} aria-pressed={showTable()} onClick={() => setShowTable(!showTable())}>
            {t("Tabela")}
          </button>
        </Show>
      }
    >
      <div class="plot-body">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={props.spec.title ? plain(props.spec.title) : t("Gráfico")}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={clip}>
            <rect width={W} height={H} />
          </clipPath>
          <marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" class="pl-head" />
          </marker>
        </defs>
        <rect width={W} height={H} class="pl-bg" />
        <For each={ticks().x}>{(v) => <line x1={sx(v)} x2={sx(v)} y1={0} y2={H} class="pl-grid" />}</For>
        <For each={ticks().y}>{(v) => <line y1={sy(v)} y2={sy(v)} x1={0} x2={W} class="pl-grid" />}</For>
        <line x1={0} x2={W} y1={axisY()} y2={axisY()} class="pl-axis" />
        <line y1={0} y2={H} x1={axisX()} x2={axisX()} class="pl-axis" />
        <For each={ticks().x}>
          {(v) => (
            <Show when={(v !== 0 || !inView(0, view().y0, view().y1)) && inView(sx(v), 12, W - 12)}>
              <text x={sx(v)} y={Math.min(H - 4, axisY() + 14)} class="pl-tick" text-anchor="middle">
                {fmt(v)}
              </text>
            </Show>
          )}
        </For>
        <For each={ticks().y}>
          {(v) => (
            <Show when={v !== 0 && inView(sy(v), 10, H - 18)}>
              <text x={axisX() > W - 40 ? axisX() - 5 : axisX() + 5} y={sy(v) + 4} class="pl-tick" text-anchor={axisX() > W - 40 ? "end" : "start"}>
                {fmt(v)}
              </text>
            </Show>
          )}
        </For>
        <g clip-path={`url(#${clip})`}>
          <For each={props.spec.functions}>
            {(fn, i) => (
              <>
                <Show when={fn.fill}>
                  {(fill) => <path d={area((x) => fn.f(at(x)), fill()[0](vals()), fill()[1](vals()))} class={`pl-fill pl-c${i() % 5}`} />}
                </Show>
                <path d={path((x) => fn.f(at(x)))} class={`pl-fn pl-c${i() % 5}`} classList={{ dashed: !!fn.dashed }} />
              </>
            )}
          </For>
          <For each={props.spec.segments}>
            {(s) => (
              <>
                <line
                  x1={sx(s.from[0](vals()))}
                  y1={sy(s.from[1](vals()))}
                  x2={sx(s.to[0](vals()))}
                  y2={sy(s.to[1](vals()))}
                  class="pl-seg"
                  classList={{ dashed: !!s.dashed }}
                  marker-end={s.arrow ? `url(#${arrow})` : undefined}
                />
                <Show when={s.label}>
                  <text
                    x={(sx(s.from[0](vals())) + sx(s.to[0](vals()))) / 2 + 6}
                    y={(sy(s.from[1](vals())) + sy(s.to[1](vals()))) / 2 - 6}
                    class="pl-label"
                  >
                    {plain(s.label!)}
                  </text>
                </Show>
              </>
            )}
          </For>
          <For each={props.spec.points}>
            {(p) => (
              <>
                <circle cx={sx(p.x(vals()))} cy={sy(p.y(vals()))} r="4.5" class="pl-pt" classList={{ open: !!p.open }} />
                <Show when={p.label}>
                  <text x={sx(p.x(vals())) + 8} y={sy(p.y(vals())) - 8} class="pl-label">
                    {plain(p.label!)}
                  </text>
                </Show>
              </>
            )}
          </For>
          <Show when={hover() !== null && props.spec.functions.length}>
            <line x1={sx(hover()!)} x2={sx(hover()!)} y1={0} y2={H} class="pl-cursor" />
            <For each={props.spec.functions}>
              {(fn, i) => {
                const y = () => fn.f(at(hover()!));
                return (
                  <Show when={Number.isFinite(y()) && inView(y(), view().y0, view().y1)}>
                    <circle cx={sx(hover()!)} cy={sy(y())} r="3.5" class={`pl-dot pl-c${i() % 5}`} />
                  </Show>
                );
              }}
            </For>
          </Show>
        </g>
      </svg>
      <div class="pl-under">
        <Show when={props.spec.functions.some((f) => f.label)}>
          <div class="pl-legend">
            <For each={props.spec.functions}>
              {(fn, i) => (
                <Show when={fn.label}>
                  <span class={`pl-key pl-c${i() % 5}`} classList={{ dashed: !!fn.dashed }}>
                    <i aria-hidden="true" />
                    <Markdown text={fn.label!} />
                  </span>
                </Show>
              )}
            </For>
          </div>
        </Show>
        <span class="pl-readout mono">{readout() ?? ""}</span>
      </div>
      <Show when={showTable() && tableXs().length ? tableXs() : null}>
        {(xs) => (
          <div class="pl-table-wrap">
            <table class="pl-table">
              <thead>
                <tr>
                  <th>x</th>
                  <For each={props.spec.functions}>
                    {(fn, i) => (
                      <th class={`pl-c${i() % 5}`}>
                        <Markdown text={fn.label ?? (props.spec.functions.length > 1 ? `f${i() + 1}` : "y")} />
                      </th>
                    )}
                  </For>
                </tr>
              </thead>
              <tbody>
                <For each={xs()}>
                  {(x) => (
                    <tr>
                      <td>{fmt(x)}</td>
                      <For each={props.spec.functions}>
                        {(fn) => {
                          const y = () => fn.f(at(x));
                          return <td>{Number.isFinite(y()) ? fmt(y()) : "—"}</td>;
                        }}
                      </For>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        )}
      </Show>
      <Show when={props.spec.sliders.length}>
        <div class="pl-sliders">
          <For each={props.spec.sliders}>
            {(s) => (
              <label>
                <span class="mono">
                  {/* A label that only repeats the name ("a") would read "a a = 3". */}
                  {s.label && plain(s.label).trim() !== s.name ? `${plain(s.label)} ` : ""}
                  {s.name} = {fmt(vals()[s.name])}
                </span>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={vals()[s.name]}
                  style={{ "--at": `${((vals()[s.name] - s.min) / (s.max - s.min || 1)) * 100}%` }}
                  onInput={(e) => setVals({ ...vals(), [s.name]: Number(e.currentTarget.value) })}
                />
              </label>
            )}
          </For>
        </div>
      </Show>
      </div>
    </Frame>
  );
}
