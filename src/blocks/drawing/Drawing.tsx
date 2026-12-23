// A drawing the tutor made (kx-drawing), shown step by step. The SVG comes from the model, so it
// is cleaned before it's drawn: shapes, text, groups, gradients and markers stay; scripts, links,
// pictures from addresses, CSS and animation go.
import DOMPurify from "dompurify";
import { Show, createEffect, createMemo, createSignal } from "solid-js";
import { layers, type DrawingSpec } from "./parse";
import { Icon } from "../../components/Icon";
import { Markdown } from "../../components/Message";
import { t } from "../../lib/i18n";

function cleanSvg(inner: string, w: number, h: number): string {
  return DOMPurify.sanitize(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${inner}</svg>`, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["foreignObject", "image", "style", "script", "a", "use", "animate", "animateMotion", "animateTransform", "set", "iframe"],
    FORBID_ATTR: ["href", "xlink:href", "style", "onload", "onclick"],
  });
}

/** The newest step drawn the way a hand would: its lines traced from end to end, one after
 * another, its filled shapes coming in under them and its words once the lines are there. */
function trace(layer: Element | null) {
  if (!layer) return;
  layer.classList.add("traced");
  let n = 0;
  for (const el of layer.querySelectorAll<SVGGeometryElement>("line, polyline, path, polygon, rect, circle, ellipse")) {
    const stroked = (el.getAttribute("stroke") ?? "none") !== "none";
    const filled = el.tagName === "line" || el.tagName === "polyline" || el.getAttribute("fill") === "none";
    // A dashed line keeps its dashes: it comes in like a filled shape.
    if (stroked && filled && !el.hasAttribute("stroke-dasharray") && !el.closest("marker, defs")) {
      el.setAttribute("pathLength", "1");
      el.classList.add("trace-line");
      el.style.animationDelay = `${n++ * 140}ms`;
    } else if (!el.closest("marker, defs")) el.classList.add("trace-fill");
  }
  for (const el of layer.querySelectorAll<SVGElement>("text")) {
    el.classList.add("trace-text");
    el.style.animationDelay = `${Math.min(n, 4) * 140 + 450}ms`;
  }
}

export function Drawing(props: { spec: DrawingSpec }) {
  const steps = () => props.spec.steps;
  // Before the first step when there is a base to look at first; else on the first step.
  const first = props.spec.svg ? -1 : 0;
  const [at, setAt] = createSignal(first);
  const html = createMemo(() => cleanSvg(layers(props.spec, at()), props.spec.w, props.spec.h));
  const note = () => (at() < 0 ? props.spec.note : steps()[at()]?.note);
  const count = () => steps().length - first;
  // Only a step the learner moves to is traced; the drawing as it loads is just there.
  let moved = false;
  const go = (i: number) => {
    moved = true;
    setAt(Math.max(first, Math.min(steps().length - 1, i)));
  };
  let canvas!: HTMLDivElement;
  createEffect(() => {
    html();
    if (moved) trace(canvas.querySelector(".fresh"));
  });

  return (
    <figure class="drawing kx-frame" aria-label={props.spec.title ?? t("Desenho")}>
      <figcaption class="model-head">
        <Icon name="pen" size={15} />
        <b>{props.spec.title ?? t("Desenho")}</b>
      </figcaption>
      <div class="drawing-canvas" ref={canvas} style={{ "aspect-ratio": `${props.spec.w} / ${props.spec.h}`, "max-width": `${props.spec.w * 1.5}px` }} innerHTML={html()} />
      <Show when={count() > 1 || note()}>
        <div class="model-foot">
          <p>
            <Show when={count() > 1}>
              <span class="mono faint">
                {at() - first + 1}/{count()}
              </span>
            </Show>
            <Show when={note()}>
              <Markdown text={note()!} />
            </Show>
          </p>
          <Show when={count() > 1}>
            <div class="model-nav">
              <button class="btn small ghost" disabled={at() === first} onClick={() => go(at() - 1)}>
                <Icon name="chevronLeft" size={14} />
                {t("Anterior")}
              </button>
              <button class="btn small ghost" disabled={at() === steps().length - 1} onClick={() => go(at() + 1)}>
                {t("Próximo")}
                <Icon name="chevronRight" size={14} />
              </button>
            </div>
          </Show>
        </div>
      </Show>
    </figure>
  );
}
