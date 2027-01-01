// Retractable pen canvas.
//
// Rendering is split in two layers: committed strokes live on a base canvas that
// is only redrawn on pan/undo/resize (each stroke caches its Path2D), and the
// stroke being drawn is redrawn on a live canvas once per animation frame from
// coalesced pointer events, so a 240 Hz pen keeps every sample without
// redrawing the whole page.
import { getStroke } from "perfect-freehand";
import { For, Show, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { Presence } from "../lib/motion";
import { INK_SIZES as SIZES, inkGrid as grid, inkPenOnly as penOnly, inkPressure, inkSide, inkSize as size, setInkGrid as setGrid, setInkPenOnly as setPenOnly, setInkSize as setSize } from "../lib/prefs";
import { pref } from "../lib/store";
import { Icon, type IconName } from "./Icon";
import { createPopover } from "./Popover";
import { t } from "../lib/i18n";

type Tool = "pen" | "highlighter" | "eraser" | "hand";
type Point = [number, number, number];

interface Stroke {
  points: Point[];
  color: string;
  size: number;
  tool: "pen" | "highlighter";
  simulate: boolean;
  path?: Path2D;
  box?: [number, number, number, number];
}

/** A page of the board: its drawing, its undo and where it was scrolled to. */
export interface InkPage {
  strokes: Stroke[];
  undo: Stroke[][];
  redo: Stroke[][];
  x: number;
  y: number;
}

export interface InkApi {
  isEmpty(): boolean;
  exportPng(): string | null;
  clear(): void;
}

const COLORS = [
  { id: "ink", label: t("Tinta") },
  { id: "#3b82f6", label: t("Azul") },
  { id: "#ef4444", label: t("Vermelho") },
  { id: "#22c55e", label: t("Verde") },
];

/** Single keys, as in common drawing apps, so a tablet's pen buttons can be mapped to them. */
const SHORTCUTS: [string, string][] = [
  [t("P ou B"), t("Caneta")],
  ["M", t("Marca-texto")],
  ["E", t("Borracha (de novo volta à ferramenta anterior)")],
  ["H", t("Mover o quadro")],
  [t("Espaço"), t("Segure para mover o quadro")],
  [t("1 a 4"), t("Cores")],
  ["[  ]", t("Espessura menor / maior")],
  ["G", t("Grade")],
  [t("Ctrl Z"), t("Desfazer")],
  [t("Ctrl Shift Z, Ctrl Y"), t("Refazer")],
  [t("Shift Del"), t("Limpar quadro")],
];
const GRID = 28;
const EXPORT_INK = "#111418";

function outline(s: Stroke, complete: boolean) {
  const hl = s.tool === "highlighter";
  return getStroke(s.points, {
    size: hl ? s.size * 3.2 : s.size * 2,
    thinning: hl ? 0 : 0.55,
    smoothing: 0.5,
    streamline: hl ? 0.6 : 0.4,
    simulatePressure: s.simulate,
    last: complete,
  });
}

function toPath(pts: number[][]): Path2D {
  const p = new Path2D();
  const n = pts.length;
  if (n < 2) return p;
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    p.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
  }
  p.closePath();
  return p;
}

function finalize(s: Stroke) {
  s.path = toPath(outline(s, true));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of s.points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  const pad = s.size * 3.5;
  s.box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

export function InkPad(props: {
  open: boolean;
  onToggle(): void;
  attention?: boolean;
  onChange?: (strokeCount: number) => void;
  /** Which page is on the board, each with its own drawing and undo, and where they are kept. */
  page?: number;
  pages?: Map<number, InkPage>;
  ref?: (api: InkApi) => void;
}) {
  const [tool, setToolRaw] = createSignal<Tool>("pen");
  const [spaceHeld, setSpaceHeld] = createSignal(false);
  let prevTool: Tool = "pen";
  const setTool = (t: Tool) => {
    if (t !== tool()) prevTool = tool();
    setToolRaw(t);
  };
  const help = createPopover();
  const [color, setColor] = createSignal("ink");
  const [width, setWidth] = pref("ink.width", 460);
  const [count, setCount] = createSignal(0);
  const [canUndo, setCanUndo] = createSignal(false);
  const [canRedo, setCanRedo] = createSignal(false);

  let wrap!: HTMLDivElement;
  let baseEl!: HTMLCanvasElement;
  let liveEl!: HTMLCanvasElement;
  let base!: CanvasRenderingContext2D;
  let live!: CanvasRenderingContext2D;
  let dpr = 1;
  let w = 0;
  let h = 0;

  let strokes: Stroke[] = [];
  const undoStack: Stroke[][] = [];
  let redoStack: Stroke[][] = [];
  const view = { x: 0, y: 0 };

  let current: Stroke | null = null;
  let erasing = false;
  let erasedThisGesture = false;
  let panning: { x: number; y: number; vx: number; vy: number } | null = null;
  let rect: DOMRect | null = null;
  let raf = 0;
  let penSeen = false;

  const inkColor = () => getComputedStyle(wrap).getPropertyValue("--ink-stroke").trim() || "#e8e6e1";
  const resolve = (c: string, ink: string) => (c === "ink" ? ink : c);

  function sync() {
    setCount(strokes.length);
    props.onChange?.(strokes.length);
    setCanUndo(undoStack.length > 0);
    setCanRedo(redoStack.length > 0);
  }

  function snapshot() {
    undoStack.push(strokes.slice());
    if (undoStack.length > 200) undoStack.shift();
    redoStack = [];
  }

  function paint(ctx: CanvasRenderingContext2D, s: Stroke, ink: string) {
    ctx.globalAlpha = s.tool === "highlighter" ? 0.35 : 1;
    ctx.fillStyle = resolve(s.color, ink);
    ctx.fill(s.path!);
    ctx.globalAlpha = 1;
  }

  function redrawBase() {
    if (!w || !h) return;
    base.setTransform(dpr, 0, 0, dpr, 0, 0);
    base.clearRect(0, 0, w, h);
    if (grid()) {
      base.strokeStyle = getComputedStyle(wrap).getPropertyValue("--ink-grid").trim() || "rgba(128,128,128,.15)";
      base.lineWidth = 1;
      base.beginPath();
      for (let x = -((view.x % GRID) + GRID) % GRID; x < w; x += GRID) {
        base.moveTo(Math.round(x) + 0.5, 0);
        base.lineTo(Math.round(x) + 0.5, h);
      }
      for (let y = -((view.y % GRID) + GRID) % GRID; y < h; y += GRID) {
        base.moveTo(0, Math.round(y) + 0.5);
        base.lineTo(w, Math.round(y) + 0.5);
      }
      base.stroke();
    }
    base.translate(-view.x, -view.y);
    const ink = inkColor();
    const vx1 = view.x + w;
    const vy1 = view.y + h;
    for (const s of strokes) {
      const b = s.box!;
      if (b[2] < view.x || b[0] > vx1 || b[3] < view.y || b[1] > vy1) continue;
      paint(base, s, ink);
    }
  }

  function drawLive() {
    raf = 0;
    live.setTransform(dpr, 0, 0, dpr, 0, 0);
    live.clearRect(0, 0, w, h);
    if (!current) return;
    live.translate(-view.x, -view.y);
    live.globalAlpha = current.tool === "highlighter" ? 0.35 : 1;
    live.fillStyle = resolve(current.color, inkColor());
    live.fill(toPath(outline(current, false)));
    live.globalAlpha = 1;
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(drawLive);
  }

  function resize() {
    const r = wrap.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    w = Math.floor(r.width);
    h = Math.floor(r.height);
    for (const c of [baseEl, liveEl]) {
      c.width = Math.max(1, Math.floor(w * dpr));
      c.height = Math.max(1, Math.floor(h * dpr));
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }
    redrawBase();
  }

  function eraseAt(x: number, y: number) {
    const r = 10;
    const keep: Stroke[] = [];
    let hit = false;
    for (const s of strokes) {
      const b = s.box!;
      let touched = false;
      if (x >= b[0] - r && x <= b[2] + r && y >= b[1] - r && y <= b[3] + r) {
        const lim = (r + s.size) ** 2;
        for (const p of s.points) {
          if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < lim) {
            touched = true;
            break;
          }
        }
      }
      if (touched) hit = true;
      else keep.push(s);
    }
    if (!hit) return;
    if (!erasedThisGesture) {
      snapshot();
      erasedThisGesture = true;
    }
    strokes = keep;
    redrawBase();
    sync();
  }

  const pressureOf = (e: PointerEvent) => (e.pointerType === "pen" && inkPressure() ? Math.max(e.pressure, 0.05) : 0.5);
  const pos = (e: PointerEvent): [number, number] => [e.clientX - rect!.left + view.x, e.clientY - rect!.top + view.y];

  function onDown(e: PointerEvent) {
    if (e.pointerType === "pen") penSeen = true;
    // Drawing takes the keyboard back from the answer box, so tool keys work at once.
    if (document.activeElement instanceof HTMLElement && document.activeElement.closest("input, textarea")) document.activeElement.blur();
    const touchPan = e.pointerType === "touch" && (penOnly() || penSeen);
    const handPan = (tool() === "hand" || spaceHeld()) && e.button === 0;
    if (e.button === 1 || touchPan || handPan || (e.button === 0 && e.shiftKey && e.pointerType === "mouse")) {
      panning = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      liveEl.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0 && e.button !== 5) return;
    e.preventDefault();
    rect = wrap.getBoundingClientRect();
    liveEl.setPointerCapture(e.pointerId);
    // Button 5 / buttons&32 is the pen's eraser end.
    erasing = tool() === "eraser" || e.button === 5 || (e.buttons & 32) !== 0;
    erasedThisGesture = false;
    const [x, y] = pos(e);
    if (erasing) return eraseAt(x, y);
    const t = tool() === "highlighter" ? "highlighter" : "pen";
    current = {
      points: [[x, y, pressureOf(e)]],
      color: color(),
      size: size(),
      tool: t,
      // Without real pressure, perfect-freehand fakes it from speed; with pressure off, width stays even.
      simulate: e.pointerType !== "pen" && inkPressure(),
    };
    schedule();
  }

  function onMove(e: PointerEvent) {
    if (panning) {
      view.x = panning.vx - (e.clientX - panning.x);
      view.y = panning.vy - (e.clientY - panning.y);
      redrawBase();
      return;
    }
    if (!current && !erasing) return;
    const events = e.getCoalescedEvents?.() ?? [e];
    for (const ev of events.length ? events : [e]) {
      const [x, y] = pos(ev);
      if (erasing) eraseAt(x, y);
      else current!.points.push([x, y, pressureOf(ev)]);
    }
    if (current) schedule();
  }

  function onUp() {
    if (panning) {
      panning = null;
      return;
    }
    erasing = false;
    if (!current) return;
    const s = current;
    current = null;
    finalize(s);
    snapshot();
    strokes.push(s);
    // Incremental: paint just the new stroke instead of redrawing the page.
    base.setTransform(dpr, 0, 0, dpr, -view.x * dpr, -view.y * dpr);
    paint(base, s, inkColor());
    schedule();
    sync();
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    view.x += e.shiftKey ? e.deltaY : e.deltaX;
    view.y += e.shiftKey ? 0 : e.deltaY;
    redrawBase();
  }

  function undo() {
    const prev = undoStack.pop();
    if (!prev) return;
    redoStack.push(strokes);
    strokes = prev;
    redrawBase();
    sync();
  }

  function redo() {
    const next = redoStack.pop();
    if (!next) return;
    undoStack.push(strokes);
    strokes = next;
    redrawBase();
    sync();
  }

  function clear() {
    if (!strokes.length) return;
    snapshot();
    strokes = [];
    view.x = view.y = 0;
    redrawBase();
    sync();
  }

  let onPage = props.page;
  function putAway() {
    if (onPage !== undefined) props.pages?.set(onPage, { strokes, undo: undoStack.splice(0), redo: redoStack, ...view });
  }
  function takeOut() {
    const p = onPage !== undefined ? props.pages?.get(onPage) : undefined;
    current = null;
    strokes = p?.strokes ?? [];
    undoStack.push(...(p?.undo ?? []));
    redoStack = p?.redo ?? [];
    view.x = p?.x ?? 0;
    view.y = p?.y ?? 0;
    redrawBase();
    schedule();
    sync();
  }
  createEffect(
    on(
      () => props.page,
      (page) => {
        putAway();
        onPage = page;
        takeOut();
      },
      { defer: true },
    ),
  );
  onCleanup(putAway);

  function exportPng(): string | null {
    if (!strokes.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of strokes) {
      const b = s.box!;
      x0 = Math.min(x0, b[0]);
      y0 = Math.min(y0, b[1]);
      x1 = Math.max(x1, b[2]);
      y1 = Math.max(y1, b[3]);
    }
    const pad = 24;
    const bw = x1 - x0 + pad * 2;
    const bh = y1 - y0 + pad * 2;
    // Vision models gain nothing past ~1600px; keep payloads small.
    const scale = Math.min(2, 1600 / Math.max(bw, bh));
    const c = document.createElement("canvas");
    c.width = Math.ceil(bw * scale);
    c.height = Math.ceil(bh * scale);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(scale, 0, 0, scale, (pad - x0) * scale, (pad - y0) * scale);
    for (const s of strokes) paint(ctx, s, EXPORT_INK);
    return c.toDataURL("image/png");
  }

  function onKey(e: KeyboardEvent) {
    if (!props.open) return;
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, select, [contenteditable]")) return;
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    let hit = true;
    if (mod && !e.altKey) {
      if (k === "z") e.shiftKey ? redo() : undo();
      else if (k === "y") redo();
      else hit = false;
    } else if (e.altKey) hit = false;
    else if (e.code === "Space") setSpaceHeld(true);
    else if (e.repeat && k !== "[" && k !== "]") hit = false;
    else if (k === "p" || k === "b") setTool("pen");
    else if (k === "m") setTool("highlighter");
    else if (k === "e") setTool(tool() === "eraser" ? (prevTool === "eraser" ? "pen" : prevTool) : "eraser");
    else if (k === "h") setTool("hand");
    else if (/^[1-9]$/.test(k) && +k <= COLORS.length) {
      setColor(COLORS[+k - 1].id);
      if (tool() === "eraser" || tool() === "hand") setTool("pen");
    } else if (k === "[" || k === "]") stepSize(k === "]" ? 1 : -1);
    else if (k === "g") toggleGrid();
    else if (e.key === "Delete" && e.shiftKey) clear();
    else hit = false;
    if (hit) e.preventDefault();
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.code === "Space") setSpaceHeld(false);
  }

  function stepSize(d: number) {
    const i = SIZES.indexOf(size());
    setSize(SIZES[Math.max(0, Math.min(SIZES.length - 1, (i < 0 ? 1 : i) + d))]);
  }

  function toggleGrid() {
    setGrid(!grid());
    redrawBase();
  }

  // Panel resize from the edge that faces the conversation.
  function startResize(e: PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width();
    const move = (ev: PointerEvent) => {
      const max = Math.floor(window.innerWidth * 0.75);
      const dx = inkSide() === "left" ? ev.clientX - startX : startX - ev.clientX;
      setWidth(Math.max(320, Math.min(max, startW + dx)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  onMount(() => {
    base = baseEl.getContext("2d")!;
    live = liveEl.getContext("2d", { desynchronized: true }) as CanvasRenderingContext2D;
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    if (onPage !== undefined) takeOut();
    liveEl.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    const blur = () => setSpaceHeld(false);
    window.addEventListener("blur", blur);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const recolor = () => redrawBase();
    mq.addEventListener("change", recolor);
    onCleanup(() => {
      ro.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", blur);
      mq.removeEventListener("change", recolor);
      if (raf) cancelAnimationFrame(raf);
    });
    props.ref?.({ isEmpty: () => strokes.length === 0, exportPng, clear });
  });

  const ToolBtn = (p: { t: Tool; icon: IconName; label: string }) => (
    <button class="tb" classList={{ on: tool() === p.t }} title={p.label} aria-label={p.label} onClick={() => setTool(p.t)}>
      <Icon name={p.icon} />
    </button>
  );

  return (
    <aside class="inkpad" aria-label={t("Quadro")} classList={{ open: props.open, left: inkSide() === "left" }} style={{ "--ink-w": `${width()}px` }}>
      <button
        class="inkpad-handle"
        classList={{ attention: props.attention && !props.open }}
        onClick={props.onToggle}
        title={props.open ? t("Recolher quadro") : t("Abrir quadro (caneta)")}
      >
        <Icon name={props.open ? (inkSide() === "left" ? "chevronLeft" : "chevronRight") : "pen"} size={16} />
        <span>{t("Quadro")}</span>
        {/* On a phone the open board fills the screen: this is how out. */}
        <b class="ih-close">
          <Icon name="x" size={16} />
          {t("Fechar")}
        </b>
        <Show when={count() > 0 && !props.open}>
          <i class="dot" />
        </Show>
      </button>
      <div class="inkpad-resize" onPointerDown={startResize} />
      <div class="inkpad-body">
        <div class="inkpad-toolbar">
          <ToolBtn t="pen" icon="pen" label={t("Caneta (P ou B)")} />
          <ToolBtn t="highlighter" icon="highlighter" label={t("Marca-texto (M)")} />
          <ToolBtn t="eraser" icon="eraser" label={t("Borracha (E)")} />
          <ToolBtn t="hand" icon="move" label={t("Mover o quadro (H, ou segure Espaço)")} />
          <span class="sep" />
          <For each={COLORS}>
            {(c, i) => (
              <button
                class="swatch"
                classList={{ on: color() === c.id }}
                style={{ "--c": c.id === "ink" ? "var(--ink-stroke)" : c.id }}
                title={`${c.label} (${i() + 1})`}
                aria-label={c.label}
                onClick={() => {
                  setColor(c.id);
                  if (tool() === "eraser" || tool() === "hand") setTool("pen");
                }}
              />
            )}
          </For>
          <span class="sep" />
          <For each={SIZES}>
            {(s) => (
              <button class="tb size" classList={{ on: size() === s }} title={t("Espessura {s} ([ e ])", { s })} onClick={() => setSize(s)}>
                <i style={{ width: `${s * 2}px`, height: `${s * 2}px` }} />
              </button>
            )}
          </For>
          <span class="grow" />
          <button class="tb" title={t("Desfazer (Ctrl+Z)")} disabled={!canUndo()} onClick={undo}>
            <Icon name="undo" />
          </button>
          <button class="tb" title={t("Refazer (Ctrl+Shift+Z)")} disabled={!canRedo()} onClick={redo}>
            <Icon name="redo" />
          </button>
          <button class="tb" classList={{ on: grid() }} title={t("Grade (G)")} onClick={toggleGrid}>
            <Icon name="grid" />
          </button>
          <button
            class="tb"
            classList={{ on: penOnly() }}
            title={t("Só caneta: o toque move o quadro (rejeição de palma)")}
            onClick={() => setPenOnly(!penOnly())}
          >
            <Icon name="hand" />
          </button>
          <button class="tb danger" title={t("Limpar quadro (Shift+Del)")} disabled={count() === 0} onClick={clear}>
            <Icon name="trash" />
          </button>
        </div>
        <div class="inkpad-canvas" ref={wrap}>
          <canvas ref={baseEl} />
          <canvas
            ref={liveEl}
            class="live"
            classList={{ erasing: tool() === "eraser", panning: tool() === "hand" || spaceHeld() }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onContextMenu={(e) => e.preventDefault()}
          />
          <Show when={count() === 0}>
            <div class="inkpad-empty">
              {/* Touch screens have no Space bar or middle button: the hand tool moves the board. */}
              {matchMedia("(pointer: coarse)").matches
                ? t("Resolva aqui com o dedo ou a caneta. Para mover o quadro, use a mão na barra de cima.")
                : t("Resolva aqui com a caneta. Para mover o quadro, role, segure Espaço ou use o botão do meio.")}
            </div>
          </Show>
            <div class="ink-help" ref={help.ref}>
              <button class="ink-help-btn" classList={{ on: help.open() }} title={t("Atalhos de teclado")} aria-expanded={help.open()} onClick={help.toggle}>
                <Icon name="keyboard" size={15} />
              </button>
              <Presence when={help.open()}>
                <div class="ink-help-pop" role="dialog" aria-label={t("Atalhos do quadro")}>
                  <h6>{t("Atalhos do quadro")}</h6>
                  <For each={SHORTCUTS}>
                    {([keys, what]) => (
                      <div class="ink-help-row">
                        <span>{what}</span>
                        <span class="keys">
                          <For each={keys.split(/, | ou /)}>{(combo) => <kbd>{combo}</kbd>}</For>
                        </span>
                      </div>
                    )}
                  </For>
                  <p>{t("Mapeie os botões da sua caneta para essas teclas no driver da mesa digitalizadora. A ponta de borracha da caneta já apaga sozinha.")}</p>
                </div>
              </Presence>
            </div>
        </div>
      </div>
    </aside>
  );
}
