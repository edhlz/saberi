// A part in 3D, in the tutor's message: the feature tree on the left, the part on the right,
// built up to the step picked (the newest feature lit), and what that step does under it. The
// part turns with the pointer and zooms with Ctrl + wheel (the wheel alone, in full screen); it
// can be saved as an STL. Full screen is the same view again, over the app.
import { For, Show, createEffect, createSignal, onCleanup, onMount, type Accessor } from "solid-js";
import { Portal } from "solid-js/web";
import type { ModelSpec, Op, Plane } from "./parse";
import type { Built } from "./build";
import type { Viewer } from "./viewer";
import { api } from "../../lib/ipc";
import { Icon } from "../../components/Icon";
import { Markdown } from "../../components/Message";
import { t } from "../../lib/i18n";

const KIND: Record<string, () => string> = {
  sketch: () => t("Esboço"),
  extrude: () => t("Extrusão"),
  cut: () => t("Corte"),
  revolve: () => t("Revolução"),
  hole: () => t("Furo"),
  fillet: () => t("Filete"),
  chamfer: () => t("Chanfro"),
};
const PLANE: Record<string, () => string> = { top: () => t("plano Topo"), front: () => t("plano Frente"), right: () => t("plano Direita") };
/** The cut planes, as the buttons name them. */
const CUTS: { id: Plane; label: () => string; axis: 0 | 1 | 2 }[] = [
  { id: "front", label: () => t("Frente"), axis: 1 },
  { id: "top", label: () => t("Topo"), axis: 2 },
  { id: "right", label: () => t("Lateral"), axis: 0 },
];

/** The feature's name: the tutor's, or its kind and number ("Esboço 2"). */
function opName(o: Op): string {
  const m = /^([a-z]+)#(\d+)$/.exec(o.name);
  return m ? `${KIND[m[1]]?.() ?? m[1]} ${m[2]}` : o.name;
}

const num = (n: number) => String(Math.round(n * 100) / 100);

/** The line under a feature's name: what it is set to. */
function opDetail(o: Op, units: string): string {
  switch (o.op) {
    case "sketch":
      return PLANE[o.plane]();
    case "extrude":
      return `${o.depth === null ? t("passante") : `${num(o.depth)} ${units}`}${o.both ? ` · ${t("simétrica")}` : ""}`;
    case "revolve":
      return `${num(Math.abs(o.angle))}°`;
    case "hole":
      return `Ø${num(o.d)} · ${o.depth === null ? t("passante") : `${num(o.depth)} ${units}`}${o.at.length > 1 ? ` · ${o.at.length}×` : ""}`;
    default:
      return o.op === "fillet" ? `R${num(o.size)}` : `${num(o.size)} ${units}`;
  }
}

/** What both views of a part share: the step picked, the dimensions on or off. */
interface State {
  spec: ModelSpec;
  built: Accessor<Built | null>;
  failed: Accessor<string | null>;
  at: Accessor<number>;
  go(i: number): void;
  dims: Accessor<boolean>;
  setDims(on: boolean): void;
  saved: Accessor<string | null>;
  saveStl(): void;
  big: Accessor<boolean>;
  setBig(on: boolean): void;
  /** The section view: on or off, its plane, and where along the plane's axis (null: the middle). */
  cutOn: Accessor<boolean>;
  setCutOn(on: boolean): void;
  cutPlane: Accessor<Plane>;
  setCutPlane(p: Plane): void;
  cutAt: Accessor<number | null>;
  setCutAt(v: number | null): void;
}

export function ModelView(props: { spec: ModelSpec }) {
  const [at, setAt] = createSignal(props.spec.ops.length - 1);
  const [dims, setDims] = createSignal(true);
  const [big, setBig] = createSignal(false);
  const [built, setBuilt] = createSignal<Built | null>(null);
  const [failed, setFailed] = createSignal<string | null>(null);
  const [saved, setSaved] = createSignal<string | null>(null);
  // The tutor may open it cut, to ask about the inside.
  const [cutOn, setCutOn] = createSignal(!!props.spec.section);
  const [cutPlane, setCutPlane] = createSignal<Plane>(props.spec.section?.plane ?? "front");
  const [cutAt, setCutAt] = createSignal<number | null>(props.spec.section?.offset ?? null);

  onMount(async () => {
    try {
      const v = await import("./viewer");
      setBuilt(await v.build(props.spec));
    } catch (e) {
      console.warn("kx-model", e);
      setFailed(e instanceof Error ? e.message : String(e));
    }
  });

  async function saveStl() {
    const b = built();
    const mesh = b?.steps[b.steps.length - 1]?.mesh;
    if (!mesh) return;
    const { toStl } = await import("./build");
    const name = props.spec.title ?? t("Peça");
    try {
      await api.exportSave(`${name}.stl`, toStl(mesh, name));
      setSaved(t("Salvo em Downloads"));
    } catch (e) {
      setSaved(e instanceof Error ? e.message : String(e));
    }
    setTimeout(() => setSaved(null), 4000);
  }

  // Esc leaves full screen.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && big()) {
      e.stopPropagation();
      setBig(false);
    }
  };
  onMount(() => window.addEventListener("keydown", onKey, true));
  onCleanup(() => window.removeEventListener("keydown", onKey, true));

  const state: State = {
    spec: props.spec,
    built,
    failed,
    at,
    go: (i) => setAt(Math.max(0, Math.min(props.spec.ops.length - 1, i))),
    dims,
    setDims,
    saved,
    saveStl,
    big,
    setBig,
    cutOn,
    setCutOn,
    cutPlane,
    setCutPlane: (p) => (setCutPlane(p), setCutAt(null)),
    cutAt,
    setCutAt,
  };
  return (
    <>
      <Frame state={state} />
      <Show when={big()}>
        <Portal>
          <div class="model-backdrop" onClick={(e) => e.target === e.currentTarget && setBig(false)}>
            <Frame state={state} big />
          </div>
        </Portal>
      </Show>
    </>
  );
}

function Frame(props: { state: State; big?: boolean }) {
  const s = props.state;
  const ops = () => s.spec.ops;
  let host!: HTMLDivElement;
  let viewer: Viewer | undefined;

  // Mounted once the part is built; each frame has its own view of it.
  createEffect(() => {
    const b = s.built();
    if (!b || viewer) return;
    import("./viewer").then((v) => {
      if (!host.isConnected) return;
      viewer = v.mount(host, b, (w) => (w === "@through" ? t("passante") : w));
      viewer.big(!!props.big);
      viewer.dims(s.dims());
      viewer.step(s.at());
      viewer.section(s.cutOn() ? { plane: s.cutPlane(), at: at() } : null);
    });
  });
  // Read before the view exists too, or the effect would never track them.
  createEffect(() => {
    const i = s.at();
    viewer?.step(i);
  });
  createEffect(() => {
    const on = s.dims();
    viewer?.dims(on);
  });
  /** The cut plane's range along its axis: the part's bounds, a hair inside them. */
  const range = () => {
    const b = s.built();
    const axis = CUTS.find((c) => c.id === s.cutPlane())!.axis;
    if (!b) return { lo: 0, hi: 1, mid: 0.5 };
    const half = b.extent[axis] / 2;
    const pad = Math.max(half * 0.01, 1e-3);
    return { lo: b.center[axis] - half + pad, hi: b.center[axis] + half - pad, mid: b.center[axis] };
  };
  const at = () => {
    const r = range();
    return Math.min(r.hi, Math.max(r.lo, s.cutAt() ?? r.mid));
  };
  createEffect(() => {
    const cut = s.cutOn() && s.built() ? { plane: s.cutPlane(), at: at() } : null;
    viewer?.section(cut);
  });
  onCleanup(() => viewer?.dispose());

  const size = () => {
    const e = s.built()?.extent;
    return e ? `${e.map(num).join(" × ")} ${s.spec.units}` : "";
  };

  return (
    <figure class="model" classList={{ big: !!props.big }} aria-label={s.spec.title ?? t("Peça 3D")}>
      <figcaption class="model-head">
        <Icon name="layers" size={15} />
        <b>{s.spec.title ?? t("Peça 3D")}</b>
        <span class="mono faint">{size()}</span>
        <span class="grow" />
        <Show when={s.saved()}>
          <span class="model-saved">{s.saved()}</span>
        </Show>
        <button class="btn small ghost model-toggle" classList={{ on: s.dims() }} aria-pressed={s.dims()} onClick={() => s.setDims(!s.dims())}>
          {t("Cotas")}
        </button>
        <button
          class="btn small ghost model-toggle"
          classList={{ on: s.cutOn() }}
          aria-pressed={s.cutOn()}
          disabled={!s.built()}
          title={t("Cortar a peça para ver o interior")}
          onClick={() => s.setCutOn(!s.cutOn())}
        >
          {t("Corte")}
        </button>
        <button class="btn small ghost" onClick={s.saveStl} disabled={!s.built()} title={t("Baixar a peça como STL")}>
          <Icon name="download" size={14} />
          STL
        </button>
        <button
          class="icon-btn"
          onClick={() => s.setBig(!props.big)}
          aria-label={props.big ? t("Sair da tela cheia") : t("Tela cheia")}
          title={props.big ? t("Sair da tela cheia") : t("Tela cheia")}
        >
          <Icon name={props.big ? "x" : "expand"} size={15} />
        </button>
      </figcaption>
      <div class="model-body">
        <ol class="model-tree" classList={{ waiting: !s.built() && !s.failed() }} aria-label={t("Operações")}>
          <For each={ops()}>
            {(o, i) => (
              <li>
                <button classList={{ on: i() === s.at(), done: i() < s.at() }} aria-current={i() === s.at() ? "step" : undefined} onClick={() => s.go(i())}>
                  <span class="model-n mono">{i() + 1}</span>
                  <span class="model-op">
                    <b>{opName(o)}</b>
                    <small class="mono">{opDetail(o, s.spec.units)}</small>
                  </span>
                </button>
              </li>
            )}
          </For>
        </ol>
        <div class="model-view" ref={host}>
          {/* While the geometry engine loads: where the part will be, outlined and breathing. The
              feature list beside it is already there, from what the tutor wrote. */}
          <Show when={!s.built() && !s.failed()}>
            <div class="model-wait" role="status">
              <svg class="model-ghost" viewBox="0 0 120 120" aria-hidden="true">
                <path d="M60 14 102 38v44L60 106 18 82V38Z M18 38l42 24 42-24 M60 62v44" />
              </svg>
              <span>{t("Montando a peça…")}</span>
            </div>
          </Show>
          <Show when={s.failed()}>
            <span class="model-wait">{t("Não consegui montar a peça.")}</span>
          </Show>
          <Show when={s.built()}>
            <button class="model-reset mono" onClick={() => viewer?.reset()} title={t("Voltar à vista isométrica")}>
              {t("Isométrica")}
            </button>
            <Show
              when={s.cutOn()}
              fallback={<span class="model-hint">{props.big ? t("Arraste para girar · role para aproximar") : t("Arraste para girar · Ctrl + roda para aproximar")}</span>}
            >
              <div class="model-cut" role="group" aria-label={t("Corte")}>
                <div class="seg">
                  <For each={CUTS}>
                    {(c) => (
                      <button classList={{ on: s.cutPlane() === c.id }} aria-pressed={s.cutPlane() === c.id} onClick={() => s.setCutPlane(c.id)}>
                        {c.label()}
                      </button>
                    )}
                  </For>
                </div>
                <input
                  type="range"
                  aria-label={t("Posição do corte")}
                  min={range().lo}
                  max={range().hi}
                  step={(range().hi - range().lo) / 200 || 0.01}
                  value={at()}
                  style={{ "--at": `${((at() - range().lo) / (range().hi - range().lo || 1)) * 100}%` }}
                  onInput={(e) => s.setCutAt(Number(e.currentTarget.value))}
                />
                <output class="mono">
                  {num(at())} {s.spec.units}
                </output>
              </div>
            </Show>
          </Show>
        </div>
      </div>
      <div class="model-foot">
        <p>
          <span class="mono faint">
            {s.at() + 1}/{ops().length}
          </span>
          <Show when={ops()[s.at()]?.note} fallback={<span>{opName(ops()[s.at()])}</span>}>
            <Markdown text={ops()[s.at()].note!} />
          </Show>
        </p>
        <div class="model-nav">
          <button class="btn small ghost" disabled={s.at() === 0} onClick={() => s.go(s.at() - 1)}>
            <Icon name="chevronLeft" size={14} />
            {t("Anterior")}
          </button>
          <button class="btn small ghost" disabled={s.at() === ops().length - 1} onClick={() => s.go(s.at() + 1)}>
            {t("Próximo")}
            <Icon name="chevronRight" size={14} />
          </button>
        </div>
      </div>
    </figure>
  );
}
