// Knowledge graph: propositions and the premises they follow from.
// A small force simulation on a single canvas; it stops once it settles, so an
// idle graph costs nothing.
import { For, Match, Show, Switch, createEffect, createMemo, createResource, createSignal, on, onCleanup, onMount } from "solid-js";
import { api, type GraphNode } from "../../lib/ipc";
import { dateLong, navigate, newGoal, pref, refreshLibrary, route } from "../../lib/store";
import { ALIKE, findIdeas, likeIdea, pairKey, twins } from "../../lib/study/ideas";
import { Icon } from "../../components/Icon";
import { Markdown } from "../../components/Message";
import { createPopover } from "../../components/Popover";
import { TopBar, homeCrumb } from "../../components/TopBar";
import { locale, t } from "../../lib/i18n";
import { Mascot } from "../../components/Mascot";
import { Presence } from "../../lib/motion";

/** How well an idea is held, from the chance of recalling it now. */
type Strength = "firm" | "fading" | "weak";
const strengthOf = (recall: number): Strength => (recall >= 0.9 ? "firm" : recall >= 0.75 ? "fading" : "weak");
/** `tone` is the colour's name in base.css: the canvas reads its value, the page uses it as it is. */
const STRENGTH: Record<Strength, { label: string; tone: string }> = {
  firm: { label: t("Firme"), tone: "--good" },
  fading: { label: t("Enfraquecendo"), tone: "--now" },
  weak: { label: t("Precisa revisar"), tone: "--bad" },
};

interface Sim {
  n: GraphNode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  deg: number;
}

export function GraphView() {
  const [graph, { refetch: refetchGraph }] = createResource(api.graphGet);
  const [sessions] = createResource(api.sessionsList);
  const [recall, { refetch: refetchRecall }] = createResource(async () => new Map(await api.graphRecall()));
  const [selected, setSelected] = createSignal<GraphNode | null>(null);
  const [query, setQuery] = createSignal("");
  const [subject, setSubject] = createSignal("");
  const [detail, { refetch: refetchDetail }] = createResource(() => selected()?.id, api.nodeDetail);
  /** What the idea's card shows: the idea, a form to correct it, or the merge with its twin. */
  const [mode, setMode] = createSignal<"view" | "edit" | "merge">("view");
  /** The other idea of a merge, once chosen; `swap` keeps that one instead of the open one. */
  const [mergeWith, setMergeWith] = createSignal<GraphNode | null>(null);
  const [swap, setSwap] = createSignal(false);
  const [twinsOpen, setTwinsOpen] = createSignal(false);
  /** Pairs the learner said are two ideas, not one: not offered again. */
  const [notTwins, setNotTwins] = pref<string[]>("graph.notTwins", []);
  const [searching, setSearching] = createSignal(false);
  const [hit, setHit] = createSignal(0);

  const allNodes = () => graph()?.nodes ?? [];
  const ideaCount = () => allNodes().length;
  /** The links drawn: those with both ideas still there. */
  const linkCount = createMemo(() => {
    const ids = new Set(allNodes().map((n) => n.id));
    return (graph()?.edges ?? []).filter((e) => ids.has(e.src) && ids.has(e.dst)).length;
  });
  const found = createMemo(() => findIdeas(allNodes(), query()));
  const twinPairs = createMemo(() => twins(allNodes(), new Set(notTwins())));
  /** Ideas that look like the open one recorded again. */
  const twinsOf = createMemo(() => {
    const n = selected();
    if (!n) return [];
    const skip = new Set(notTwins());
    return likeIdea(n, allNodes(), ALIKE, 3)
      .filter((x) => !skip.has(pairKey(n.id, x.node.id)))
      .map((x) => x.node);
  });

  /** Opens an idea's card, as it is. */
  function select(n: GraphNode | null) {
    setSelected(n);
    setMode("view");
    setMergeWith(null);
    setSwap(false);
    if (n) setTwinsOpen(false);
  }

  /** After an idea changed: the graph, its colours and the card read again; `id` is opened. */
  async function reload(id: string) {
    await Promise.all([refetchGraph(), refetchRecall()]);
    select(graph()?.nodes.find((n) => n.id === id) ?? null);
    refetchDetail();
    refreshLibrary();
  }

  /** The subject of the session each idea was first learned in. */
  const subjectOf = createMemo(() => new Map(sessions()?.map((s) => [s.id, s.subject ?? ""]) ?? []));
  const subjects = createMemo(() => [...new Set(sessions()?.map((s) => s.subject).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b, locale)));
  /** Premises an idea follows from, and the ideas that build on it. */
  const neighbors = createMemo(() => {
    const g = graph();
    const id = selected()?.id;
    if (!g || !id) return { from: [], to: [] };
    const node = (x: string) => g.nodes.find((n) => n.id === x);
    return {
      from: g.edges.filter((e) => e.dst === id).map((e) => node(e.src)).filter((n): n is GraphNode => !!n),
      to: g.edges.filter((e) => e.src === id).map((e) => node(e.dst)).filter((n): n is GraphNode => !!n),
    };
  });

  let wrap!: HTMLDivElement;
  let canvas!: HTMLCanvasElement;
  let ctx!: CanvasRenderingContext2D;
  let nodes: Sim[] = [];
  let links: [Sim, Sim][] = [];
  let byId = new Map<string, Sim>();
  let alpha = 1;
  let raf = 0;
  let w = 0;
  let h = 0;
  let dpr = 1;
  const cam = { x: 0, y: 0, k: 1 };
  let hover: Sim | null = null;
  let drag: { id: number; s: Sim | null; x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;

  function build() {
    const g = graph();
    if (!g) return;
    // Read again after an edit: the ideas stay where they were, and the layout only settles.
    const before = byId;
    byId = new Map();
    nodes = g.nodes.map((n, i) => {
      const a = i * 2.39996; // golden-angle spiral for a stable start
      const r = 12 * Math.sqrt(i + 1);
      const was = before.get(n.id);
      const s: Sim = was ? { ...was, n, vx: 0, vy: 0, deg: 0 } : { n, x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0, deg: 0 };
      byId.set(n.id, s);
      return s;
    });
    links = [];
    for (const e of g.edges) {
      const a = byId.get(e.src);
      const b = byId.get(e.dst);
      if (a && b) {
        links.push([a, b]);
        a.deg++;
        b.deg++;
      }
    }
    alpha = before.size ? 0.3 : 1;
    kick();
  }

  function step() {
    const n = nodes.length;
    // Repulsion, O(n²): fine for a personal graph of a few thousand nodes.
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < n; j++) {
        const b = nodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) (dx = Math.random() - 0.5), (dy = Math.random() - 0.5), (d2 = 1);
        if (d2 > 250000) continue;
        const f = (900 * alpha) / d2;
        a.vx += dx * f;
        a.vy += dy * f;
        b.vx -= dx * f;
        b.vy -= dy * f;
      }
    }
    for (const [a, b] of links) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d - 70) / d) * 0.08 * alpha;
      a.vx += dx * f;
      a.vy += dy * f;
      b.vx -= dx * f;
      b.vy -= dy * f;
    }
    for (const s of nodes) {
      if (drag?.s === s) continue;
      s.vx -= s.x * 0.016 * alpha;
      s.vy -= s.y * 0.024 * alpha;
      s.x += s.vx *= 0.6;
      s.y += s.vy *= 0.6;
    }
    alpha *= 0.985;
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + cam.x, h / 2 + cam.y);
    ctx.scale(cam.k, cam.k);
    const css = getComputedStyle(wrap);
    const line = css.getPropertyValue("--line-2").trim();
    const fg = css.getPropertyValue("--fg").trim();
    const muted = css.getPropertyValue("--muted").trim();
    const bg = css.getPropertyValue("--bg").trim();
    const tones = Object.fromEntries(Object.entries(STRENGTH).map(([st, x]) => [st, css.getPropertyValue(x.tone).trim()])) as Record<Strength, string>;
    const q = query().toLowerCase();
    const sub = subject();
    const sel = selected();
    const held = recall();
    // Searching or filtering by subject dims what doesn't match.
    const lit = (s: Sim) =>
      (!sub || subjectOf().get(s.n.session_id ?? "") === sub) && (!q || s.n.label.toLowerCase().includes(q) || s.n.statement.toLowerCase().includes(q));

    ctx.lineWidth = 1 / cam.k;
    for (const [a, b] of links) {
      const touches = sel && (a.n.id === sel.id || b.n.id === sel.id);
      ctx.strokeStyle = touches ? fg : line;
      ctx.globalAlpha = touches ? 0.8 : lit(a) && lit(b) ? 1 : 0.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    for (const s of nodes) {
      // Zoomed out, the dots keep their size on screen, as the names do.
      const r = (4 + Math.min(6, s.deg)) / Math.min(1, cam.k);
      const p = held?.get(s.n.id);
      ctx.globalAlpha = lit(s) ? 1 : 0.18;
      // How firm it is shows in the shape as well as the colour: full, half full, or a ring.
      const st = p === undefined ? null : strengthOf(p);
      const tone = st ? tones[st] : muted;
      ctx.fillStyle = st && st !== "firm" ? bg : tone;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
      if (st && st !== "firm") {
        const w = r * 0.36;
        ctx.strokeStyle = tone;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r - w / 2, 0, Math.PI * 2);
        ctx.stroke();
        if (st === "fading") {
          ctx.fillStyle = tone;
          ctx.beginPath();
          ctx.arc(s.x, s.y, r - w / 2, 0, Math.PI);
          ctx.fill();
        }
      }
      if (s === hover || s.n.id === sel?.id) {
        ctx.strokeStyle = fg;
        ctx.lineWidth = 2 / cam.k;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 3.5 / cam.k, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1 / cam.k;
      }
    }
    if (cam.k > 0.34) {
      ctx.fillStyle = fg;
      ctx.font = `500 ${12 / cam.k}px ${css.getPropertyValue("--font")}`;
      ctx.textAlign = "center";
      for (const s of nodes) {
        ctx.globalAlpha = lit(s) ? 0.9 : 0.12;
        ctx.fillText(s.n.label, s.x, s.y - (4 + Math.min(6, s.deg)) / Math.min(1, cam.k) - 6 / cam.k);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Selects an idea and brings it to the middle. */
  function show(n: GraphNode) {
    moved = true;
    select(n);
    const s = byId.get(n.id);
    if (s) {
      cam.x = -s.x * cam.k;
      cam.y = -s.y * cam.k;
    }
    redraw();
  }

  /** Until the learner moves it, the whole graph stays in view while it settles. */
  let moved = false;
  function fit() {
    if (moved || !nodes.length || !w) return;
    const xs = nodes.map((s) => s.x);
    const ys = nodes.map((s) => s.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Room at the edges for the names, wider than their ideas.
    cam.k = Math.max(0.35, Math.min(1, (w - Math.min(180, w * 0.4)) / Math.max(1, x1 - x0), (h - 110) / Math.max(1, y1 - y0)));
    cam.x = (-(x0 + x1) / 2) * cam.k;
    cam.y = (-(y0 + y1) / 2) * cam.k;
  }

  function tick() {
    raf = 0;
    step();
    fit();
    draw();
    if (alpha > 0.02 || drag) raf = requestAnimationFrame(tick);
  }

  function kick(a = alpha) {
    alpha = Math.max(alpha, a);
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function redraw() {
    if (!raf) requestAnimationFrame(draw);
  }

  function resize() {
    const r = wrap.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2);
    w = r.width;
    h = r.height;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    fit();
    redraw();
  }

  function toWorld(e: { clientX: number; clientY: number }) {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left - w / 2 - cam.x) / cam.k, (e.clientY - r.top - h / 2 - cam.y) / cam.k];
  }

  function pick(e: PointerEvent): Sim | null {
    const [x, y] = toWorld(e);
    let best: Sim | null = null;
    let bd = (14 / cam.k) ** 2;
    for (const s of nodes) {
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bd) (bd = d), (best = s);
    }
    return best;
  }

  /** The gesture is over, or was taken away (the system's own gesture, another window): let go. */
  function drop(e?: PointerEvent) {
    if (e) fingers.delete(e.pointerId);
    else fingers.clear();
    if (fingers.size < 2) pinch = null;
    if (!drag || (e && e.pointerId !== drag.id)) return;
    drag = null;
    redraw();
  }

  // Two fingers zoom and move the graph, about the point between them.
  const fingers = new Map<number, [number, number]>();
  let pinch: { d: number; x: number; y: number } | null = null;
  function spread() {
    const [a, b] = [...fingers.values()];
    return { d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
  }
  function squeeze() {
    const now = spread();
    const was = pinch!;
    const r = canvas.getBoundingClientRect();
    const k = Math.min(4, Math.max(0.15, (cam.k * now.d) / was.d));
    const [wx, wy] = [was.x - r.left - w / 2, was.y - r.top - h / 2];
    cam.x = now.x - r.left - w / 2 - ((wx - cam.x) * k) / cam.k;
    cam.y = now.y - r.top - h / 2 - ((wy - cam.y) * k) / cam.k;
    cam.k = k;
    pinch = now;
    moved = true;
    redraw();
  }

  // The graph by keyboard: the arrows go to the nearest idea that way, Enter opens it.
  const [at, setAt] = createSignal<GraphNode | null>(null);
  /** An idea in words: its name, how firm it is, and what it's linked to. */
  const spoken = (n: GraphNode) => {
    const p = recall()?.get(n.id);
    const near = links.flatMap(([a, b]) => (a.n.id === n.id ? [b.n.label] : b.n.id === n.id ? [a.n.label] : []));
    return [n.label, p === undefined ? "" : STRENGTH[strengthOf(p)].label, near.length ? t("ligada a {list}", { list: near.join(", ") }) : t("sem ligações")].filter(Boolean).join(". ");
  };
  function stand(s: Sim) {
    hover = s;
    moved = true;
    setAt(s.n);
    // Only as far as it takes to have it in view.
    const [x, y] = [s.x * cam.k + cam.x, s.y * cam.k + cam.y];
    const [mx, my] = [Math.max(0, w / 2 - 90), Math.max(0, h / 2 - 50)];
    cam.x += Math.max(-mx, Math.min(mx, x)) - x;
    cam.y += Math.max(-my, Math.min(my, y)) - y;
    redraw();
  }
  function zoom(f: number) {
    const k = Math.min(4, Math.max(0.15, cam.k * f));
    cam.x *= k / cam.k;
    cam.y *= k / cam.k;
    cam.k = k;
    moved = true;
    redraw();
  }
  const WAYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function onKey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const way = WAYS[e.key];
    const from = byId.get(at()?.id ?? selected()?.id ?? "");
    if (way && nodes.length) {
      e.preventDefault();
      // The first one: the most linked.
      if (!from) return stand(nodes.reduce((a, b) => (b.deg > a.deg ? b : a)));
      let best: Sim | null = null;
      let bd = Infinity;
      for (const s of nodes) {
        const along = (s.x - from.x) * way[0] + (s.y - from.y) * way[1];
        const aside = Math.abs((s.x - from.x) * way[1]) + Math.abs((s.y - from.y) * way[0]);
        // That way, and more that way than to the side.
        if (s === from || along <= 0 || aside > along * 2) continue;
        if (along + aside * 2 < bd) (bd = along + aside * 2), (best = s);
      }
      if (best) stand(best);
    } else if ((e.key === "Enter" || e.key === " ") && from) {
      e.preventDefault();
      select(from.n);
      requestAnimationFrame(() => card?.focus());
    } else if (e.key === "+" || e.key === "=") zoom(1.25);
    else if (e.key === "-") zoom(0.8);
    else if (e.key === "Escape") select(null);
  }
  let card: HTMLDivElement | undefined;
  /** Closes the idea's card; from the keyboard, back on the graph where it was. */
  function closeCard() {
    const inside = card?.contains(document.activeElement);
    select(null);
    if (inside) canvas.focus({ preventScroll: true });
  }

  onMount(() => {
    ctx = canvas.getContext("2d")!;
    const blur = () => drop();
    window.addEventListener("blur", blur);
    onCleanup(() => window.removeEventListener("blur", blur));
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        moved = true;
        const k = Math.min(4, Math.max(0.15, cam.k * Math.exp(-e.deltaY * 0.0015)));
        const r = canvas.getBoundingClientRect();
        const mx = e.clientX - r.left - w / 2;
        const my = e.clientY - r.top - h / 2;
        cam.x = mx - ((mx - cam.x) * k) / cam.k;
        cam.y = my - ((my - cam.y) * k) / cam.k;
        cam.k = k;
        redraw();
      },
      { passive: false },
    );
    onCleanup(() => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    });
  });

  // Runs after onMount, so the canvas context exists.
  createEffect(() => {
    if (graph()) build();
  });

  // Opened on one idea (from search, or back from reviewing it): show it once the layout settles a little.
  createEffect(() => {
    const r = route();
    const focus = r.name === "graph" ? r.focus : undefined;
    const n = focus && graph()?.nodes.find((n) => n.id === focus);
    if (n) setTimeout(() => show(n), 400);
  });
  createEffect(on([recall, subject, selected], () => redraw(), { defer: true }));

  /** Opens an idea picked in the search, and stops dimming the rest. */
  function openFound(n: GraphNode | undefined) {
    if (!n) return;
    setQuery("");
    setSearching(false);
    show(n);
  }

  const memory = () => {
    const c = detail()?.card;
    if (!c) return null;
    const st = strengthOf(c.recall);
    const due = c.due <= Date.now() ? t("revisão pendente") : t("próxima revisão em {dateLong}", { dateLong: dateLong(c.due) });
    return { st, text: t("{label} · {round}% de chance de lembrar · {due}", { label: STRENGTH[st].label, round: Math.round(c.recall * 100), due }) };
  };

  return (
    <div class="screen graph-page">
      <TopBar crumbs={[homeCrumb, { label: t("Grafo de conhecimento") }]} />
      <h1 class="sr-only">{t("Grafo de conhecimento")}</h1>
      <div class="subbar">
        <div class="graph-search">
          <label class="field-pill">
            <Icon name="search" size={14} />
            <input
              placeholder={t("Buscar uma ideia")}
              aria-label={t("Buscar uma ideia")}
              value={query()}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={searching() && !!query().trim()}
              aria-controls="graph-found"
              aria-activedescendant={searching() && found().length ? `found-${hit()}` : undefined}
              onInput={(e) => (setQuery(e.currentTarget.value), setHit(0), setSearching(true), redraw())}
              onFocus={() => setSearching(true)}
              onBlur={() => setSearching(false)}
              onKeyDown={(e) => {
                const n = found().length;
                if (e.key === "ArrowDown" && n) (e.preventDefault(), setHit((hit() + 1) % n));
                else if (e.key === "ArrowUp" && n) (e.preventDefault(), setHit((hit() - 1 + n) % n));
                else if (e.key === "Enter" && n) openFound(found()[hit()]);
                else if (e.key === "Escape") (setQuery(""), redraw());
              }}
            />
          </label>
          <Show when={searching() && query().trim()}>
            <div class="graph-results" id="graph-found" role="listbox" aria-label={t("Buscar uma ideia")}>
              <For each={found()} fallback={<p class="graph-results-none">{t("Nenhuma ideia com isso")}</p>}>
                {(n, i) => (
                  <button
                    role="option"
                    id={`found-${i()}`}
                    tabindex="-1"
                    aria-selected={i() === hit()}
                    classList={{ on: i() === hit() }}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setHit(i())}
                    onClick={() => openFound(n)}
                  >
                    <b>{n.label}</b>
                    <small>{n.statement}</small>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </div>
        <Show when={subjects().length}>
          <SubjectFilter value={subject()} subjects={subjects()} onChange={setSubject} />
        </Show>
        <span class="grow" />
        <Show when={twinPairs().length}>
          <button class="status-pill twins-pill" classList={{ on: twinsOpen() }} onClick={() => (select(null), setTwinsOpen(!twinsOpen()))}>
            {twinPairs().length === 1 ? t("1 par parecido") : t("{n} pares parecidos", { n: twinPairs().length })}
          </button>
        </Show>
        <span class="status-pill">
          {ideaCount() === 1 ? t("1 ideia") : t("{n} ideias", { n: ideaCount() })} ·{" "}
          {linkCount() === 1 ? t("1 ligação") : t("{n} ligações", { n: linkCount() })}
        </span>
      </div>
      <div class="graph-wrap" ref={wrap}>
        <canvas
          ref={canvas}
          classList={{ ready: !!graph() }}
          tabindex={ideaCount() ? 0 : -1}
          role="application"
          aria-label={t("Grafo de conhecimento: {ideas} e {links}. As setas vão de uma ideia a outra, Enter abre.", {
            ideas: ideaCount() === 1 ? t("1 ideia") : t("{n} ideias", { n: ideaCount() }),
            links: linkCount() === 1 ? t("1 ligação") : t("{n} ligações", { n: linkCount() }),
          })}
          onKeyDown={onKey}
          onBlur={() => {
            hover = null;
            redraw();
          }}
          onPointerDown={(e) => {
            fingers.set(e.pointerId, [e.clientX, e.clientY]);
            // A second finger turns the drag into a pinch; a third changes nothing.
            if (fingers.size > 1) {
              drag = null;
              if (fingers.size === 2) pinch = spread();
              return;
            }
            canvas.setPointerCapture(e.pointerId);
            moved = true;
            drag = { id: e.pointerId, s: pick(e), x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
          }}
          onPointerMove={(e) => {
            if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
            if (pinch) return squeeze();
            if (drag) {
              if (e.pointerId !== drag.id) return;
              if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) drag.moved = true;
              if (drag.s) {
                const [x, y] = toWorld(e);
                drag.s.x = x;
                drag.s.y = y;
                kick(0.3);
              } else {
                cam.x = drag.cx + e.clientX - drag.x;
                cam.y = drag.cy + e.clientY - drag.y;
                redraw();
              }
              return;
            }
            // The finger left from a pinch does nothing until it's lifted.
            if (fingers.size) return;
            const s = pick(e);
            if (s !== hover) {
              hover = s;
              canvas.style.cursor = s ? "pointer" : "grab";
              redraw();
            }
          }}
          onPointerUp={(e) => {
            if (drag && e.pointerId === drag.id && !drag.moved) {
              select(drag.s?.n ?? null);
              setAt(drag.s?.n ?? null);
            }
            drop(e);
          }}
          onPointerCancel={drop}
          onLostPointerCapture={drop}
        />
        <p class="sr-only" role="status">
          {at() ? spoken(at()!) : ""}
        </p>
        <Show when={graph()?.nodes.length === 0}>
          <div class="empty-state">
            <Mascot size={72} mood="idle" class="empty-mascot" />
            <h2>{t("Ainda vazio")}</h2>
            <p class="muted">{t("Cada coisa que você aprende numa sessão vira uma proposição aqui, ligada às suas premissas.")}</p>
            <button class="btn" onClick={newGoal}>
              {t("Aprender algo novo")}
              <Icon name="arrowRight" size={14} />
            </button>
          </div>
        </Show>
        <Show when={graph()?.nodes.length}>
          <div class="graph-legend" role="group" aria-label={t("Legenda")}>
            <For each={Object.entries(STRENGTH)}>
              {([st, x]) => (
                <span>
                  <i class={`held ${st}`} style={{ color: `var(${x.tone})` }} />
                  {x.label}
                </span>
              )}
            </For>
          </div>
        </Show>
        <Presence when={selected()}>
          {(n) => (
            <div
              class="graph-card"
              ref={card}
              role="region"
              aria-label={n().label}
              tabindex="-1"
              onKeyDown={(e) => e.key === "Escape" && mode() === "view" && closeCard()}
            >
              <Show when={mode() === "view"}>
                <button class="icon-btn edit-idea" onClick={() => setMode("edit")} aria-label={t("Corrigir a ideia")} title={t("Corrigir a ideia")}>
                  <Icon name="pen" size={14} />
                </button>
              </Show>
              <button class="icon-btn close" onClick={closeCard} aria-label={t("Fechar")}>
                <Icon name="x" size={15} />
              </button>
              <Switch>
                <Match when={mode() === "edit"}>
                  <EditIdea node={n()} onCancel={() => setMode("view")} onSaved={() => reload(n().id)} />
                </Match>
                <Match when={mode() === "merge"}>
                  <MergeIdea
                    node={n()}
                    nodes={allNodes()}
                    other={mergeWith()}
                    swap={swap()}
                    onPick={setMergeWith}
                    onSwap={() => setSwap(!swap())}
                    onBack={() => (mergeWith() ? (setMergeWith(null), setSwap(false)) : setMode("view"))}
                    onApart={(other) => {
                      setNotTwins([...notTwins(), pairKey(n().id, other.id)]);
                      select(n());
                    }}
                    onMerged={(keep) => reload(keep)}
                  />
                </Match>
                <Match when={mode() === "view"}>
              <h2>{n().label}</h2>
              <Markdown class="graph-statement" text={n().statement} />
              <Show when={memory()}>
                {(m) => (
                  <p class="graph-memory">
                    <i class={`held ${m().st}`} style={{ color: `var(${STRENGTH[m().st].tone})` }} />
                    {m().text}
                  </p>
                )}
              </Show>
              <Show when={neighbors().from.length}>
                <div class="graph-links">
                  <span>{t("Vem de")}</span>
                  <For each={neighbors().from}>{(x) => <button onClick={() => show(x)}>{x.label}</button>}</For>
                </div>
              </Show>
              <Show when={neighbors().to.length}>
                <div class="graph-links">
                  <span>{t("Leva a")}</span>
                  <For each={neighbors().to}>{(x) => <button onClick={() => show(x)}>{x.label}</button>}</For>
                </div>
              </Show>
              <div class="graph-actions">
                <Show when={detail()?.card}>
                  <button class="btn primary small" onClick={() => navigate({ name: "review", node: n().id })}>
                    <Icon name="repeat" size={13} />
                    {t("Revisar agora")}
                  </button>
                </Show>
                <Show when={detail()?.origin}>
                  {(o) => (
                    <button class="btn small" onClick={() => navigate({ name: "session", id: o()[0], focus: o()[1] })}>
                      {t("Ver a explicação")}
                      <Icon name="arrowRight" size={13} />
                    </button>
                  )}
                </Show>
              </div>
              <Show when={detail()?.sessions.length}>
                <p class="graph-from">
                  {t("Aprendida em")}{" "}
                  <For each={detail()!.sessions}>
                    {(x, i) => (
                      <>
                        {i() > 0 ? ", " : ""}
                        <button class="link" onClick={() => navigate({ name: "session", id: x.id })}>
                          {x.title}
                        </button>
                      </>
                    )}
                  </For>
                </p>
              </Show>
              <Show when={twinsOf().length}>
                <div class="graph-links graph-twins">
                  <span>{t("Parece a mesma ideia que")}</span>
                  <For each={twinsOf()}>
                    {(x) => (
                      <button onClick={() => (setMergeWith(x), setMode("merge"))} title={t("Juntar as duas")}>
                        {x.label}
                      </button>
                    )}
                  </For>
                </div>
              </Show>
              <button class="link graph-merge-link" onClick={() => (setMergeWith(null), setMode("merge"))}>
                {t("Juntar com outra ideia…")}
              </button>
                </Match>
              </Switch>
            </div>
          )}
        </Presence>
        <Presence when={twinsOpen() && !selected() && twinPairs().length > 0}>
          <div class="graph-card twins-card">
            <button class="icon-btn close" onClick={() => setTwinsOpen(false)} aria-label={t("Fechar")}>
              <Icon name="x" size={15} />
            </button>
            <h2>{t("Ideias parecidas")}</h2>
            <p>{t("Podem ser a mesma ideia anotada duas vezes, em sessões diferentes. Junte as que forem.")}</p>
            <For each={twinPairs()}>
              {(pair) => (
                <div class="twin-row">
                  <button class="twin-name" onClick={() => show(pair.a)}>
                    {pair.a.label}
                  </button>
                  <button class="twin-name" onClick={() => show(pair.b)}>
                    {pair.b.label}
                  </button>
                  <div class="twin-actions">
                    <button class="btn small" onClick={() => (show(pair.a), setMergeWith(pair.b), setMode("merge"))}>
                      {t("Comparar e juntar")}
                    </button>
                    <button class="link" onClick={() => setNotTwins([...notTwins(), pairKey(pair.a.id, pair.b.id)])}>
                      {t("São diferentes")}
                    </button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Presence>
      </div>
    </div>
  );
}

/** Focus for a field that appears in place: `autofocus` only works on page load in WebKitGTK. */
const focusSoon = (el: HTMLElement) => requestAnimationFrame(() => el.focus());

/** The idea's name and statement, to correct what the tutor recorded. */
function EditIdea(props: { node: GraphNode; onCancel: () => void; onSaved: () => void }) {
  const [label, setLabel] = createSignal(props.node.label);
  const [statement, setStatement] = createSignal(props.node.statement);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  async function save(e: Event) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.nodeUpdate(props.node.id, label(), statement());
      props.onSaved();
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  }
  return (
    <form class="idea-form" onSubmit={save}>
      <h2>{t("Corrigir a ideia")}</h2>
      <label>
        <span>{t("Nome")}</span>
        <input value={label()} onInput={(e) => setLabel(e.currentTarget.value)} ref={focusSoon} />
      </label>
      <label>
        <span>{t("Enunciado")}</span>
        <textarea rows={6} value={statement()} onInput={(e) => setStatement(e.currentTarget.value)} />
      </label>
      <p class="idea-hint">{t("Matemática entre $...$. As revisões passam a perguntar sobre este enunciado.")}</p>
      <Show when={error()}>
        <p class="idea-error">{error()}</p>
      </Show>
      <div class="graph-actions">
        <button type="submit" class="btn primary small" disabled={busy() || !label().trim() || !statement().trim()}>
          {t("Salvar")}
        </button>
        <button type="button" class="btn small" onClick={props.onCancel}>
          {t("Cancelar")}
        </button>
      </div>
    </form>
  );
}

/** Merging an idea recorded twice: choose the other one, compare the two, keep one. */
function MergeIdea(props: {
  node: GraphNode;
  nodes: GraphNode[];
  other: GraphNode | null;
  swap: boolean;
  onPick: (n: GraphNode) => void;
  onSwap: () => void;
  onBack: () => void;
  onApart: (other: GraphNode) => void;
  onMerged: (keep: string) => void;
}) {
  const [query, setQuery] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const others = () => props.nodes.filter((n) => n.id !== props.node.id);
  /** Searched for, or else the likeliest twins. */
  const choices = () => (query().trim() ? findIdeas(others(), query(), 6) : likeIdea(props.node, props.nodes, 0, 6).map((x) => x.node));
  const keep = () => (props.swap ? props.other! : props.node);
  const gone = () => (props.swap ? props.node : props.other!);
  async function merge() {
    setBusy(true);
    setError("");
    try {
      await api.nodeMerge(keep().id, gone().id);
      props.onMerged(keep().id);
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  }
  return (
    <div class="idea-merge">
      <h2>{t("Juntar ideias repetidas")}</h2>
      <Show
        when={props.other}
        fallback={
          <>
            <p>{t("Qual ideia é a mesma que «{label}»?", { label: props.node.label })}</p>
            <input
              class="idea-merge-search"
              placeholder={t("Buscar a outra ideia")}
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
              ref={focusSoon}
            />
            <div class="idea-choices">
              <For each={choices()} fallback={<p class="graph-results-none">{t("Nenhuma ideia com isso")}</p>}>
                {(n) => (
                  <button onClick={() => props.onPick(n)}>
                    <b>{n.label}</b>
                    <small>{n.statement}</small>
                  </button>
                )}
              </For>
            </div>
            <div class="graph-actions">
              <button class="btn small" onClick={props.onBack}>
                {t("Voltar")}
              </button>
            </div>
          </>
        }
      >
        <div class="idea-pair">
          <div class="idea-side">
            <span>{t("Fica")}</span>
            <b>{keep().label}</b>
            <Markdown text={keep().statement} />
          </div>
          <div class="idea-side gone">
            <span>{t("Sai")}</span>
            <b>{gone().label}</b>
            <Markdown text={gone().statement} />
          </div>
        </div>
        <button class="link" onClick={props.onSwap}>
          {t("Manter a outra")}
        </button>
        <p class="idea-hint">
          {t("As ligações, as sessões e as revisões de «{gone}» passam para «{keep}». Das duas memórias, fica a que volta para revisão primeiro.", {
            gone: gone().label,
            keep: keep().label,
          })}
        </p>
        <Show when={error()}>
          <p class="idea-error">{error()}</p>
        </Show>
        <div class="graph-actions">
          <button class="btn primary small" disabled={busy()} onClick={merge}>
            {t("Juntar")}
          </button>
          <button class="btn small" onClick={props.onBack}>
            {t("Voltar")}
          </button>
          <button class="link idea-apart" onClick={() => props.onApart(props.other!)}>
            {t("São diferentes")}
          </button>
        </div>
      </Show>
    </div>
  );
}

/** Which subject stays lit in the graph; "" is all of them. Arrows walk the list, as in a native one. */
function SubjectFilter(props: { value: string; subjects: string[]; onChange(v: string): void }) {
  const pop = createPopover();
  let trigger!: HTMLButtonElement;
  let list: HTMLDivElement | undefined;

  function open() {
    pop.setOpen(true);
    queueMicrotask(() => list?.querySelector<HTMLElement>("[aria-selected=true]")?.focus());
  }
  function close() {
    pop.setOpen(false);
    trigger.focus();
  }
  function onKey(e: KeyboardEvent) {
    if (!pop.open()) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") (e.preventDefault(), open());
      return;
    }
    const items = [...(list?.querySelectorAll<HTMLElement>("button") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") close();
    else if (e.key === "Tab") pop.setOpen(false);
    else if (e.key === "ArrowDown") (e.preventDefault(), items[(at + 1) % items.length]?.focus());
    else if (e.key === "ArrowUp") (e.preventDefault(), items[at <= 0 ? items.length - 1 : at - 1]?.focus());
    else if (e.key === "Home") (e.preventDefault(), items[0]?.focus());
    else if (e.key === "End") (e.preventDefault(), items[items.length - 1]?.focus());
  }

  return (
    <div class="graph-filter" ref={pop.ref} onKeyDown={onKey}>
      <button
        ref={trigger}
        class="graph-subject"
        classList={{ open: pop.open() }}
        onClick={() => (pop.open() ? close() : open())}
        aria-haspopup="listbox"
        aria-expanded={pop.open()}
        aria-label={`${t("Matéria")}: ${props.value || t("Todas as matérias")}`}
      >
        <span>{props.value || t("Todas as matérias")}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      <Presence when={pop.open()}>
        <div class="menu subject-menu" role="listbox" aria-label={t("Matéria")} ref={list}>
          <For each={["", ...props.subjects]}>
            {(s) => (
              <button
                role="option"
                aria-selected={s === props.value}
                classList={{ on: s === props.value }}
                onClick={() => {
                  props.onChange(s);
                  close();
                }}
              >
                <span class="menu-title">{s || t("Todas as matérias")}</span>
                <Show when={s === props.value}>
                  <Icon name="check" size={14} />
                </Show>
              </button>
            )}
          </For>
        </div>
      </Presence>
    </div>
  );
}
