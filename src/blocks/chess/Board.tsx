// The chess board of a kx-chess: the position at the step picked, the move that led there lit,
// the tutor's arrows and marked squares, the line as a scoresheet to click through, and the note
// on the move. The arrow keys step through it once it has focus.
import { For, Index, Show, createMemo, createSignal, createUniqueId } from "solid-js";
import type { Square } from "chess.js";
import { pieces, scoresheet, track, type ChessSpec } from "./parse";
import { Icon } from "../../components/Icon";
import { Markdown } from "../../components/Message";
import { t } from "../../lib/i18n";

const S = 100;
const FILES = "abcdefgh";
/** The filled glyphs for both sides, coloured by fill; U+FE0E keeps them text, not emoji. */
const GLYPH: Record<string, string> = { K: "♚︎", Q: "♛︎", R: "♜︎", B: "♝︎", N: "♞︎", P: "♟︎" };
const NAME: Record<string, () => string> = {
  K: () => t("rei"),
  Q: () => t("dama"),
  R: () => t("torre"),
  B: () => t("bispo"),
  N: () => t("cavalo"),
  P: () => t("peão"),
};

export function ChessBoard(props: { spec: ChessSpec }) {
  const arrowHead = `chess-arrow-${createUniqueId()}`;
  const head = (kind?: string) => `${arrowHead}-${kind ?? "idea"}`;
  const steps = () => props.spec.steps;
  const [at, setAt] = createSignal(props.spec.start);
  const [black, setBlack] = createSignal(props.spec.orientation === "black");
  const step = () => steps()[at()];
  const board = createMemo(() => pieces(step().fen));
  const moves = createMemo(() => scoresheet(props.spec));
  // Every piece that is ever on the board, followed through the line: drawn once each and moved,
  // so going to the next move slides the piece from its square to the next (and a capture fades).
  const placed = createMemo(() => track(props.spec));
  const ids = createMemo(() => [...new Set(placed().flat().map((p) => p.id))]);
  /** Where a piece is at this step, or, gone, where it was last (or will first be): it fades there. */
  const where = (id: number) => {
    const now = placed()[at()].find((p) => p.id === id);
    if (now) return { ...now, on: true };
    for (let d = 1; d < placed().length; d++)
      for (const i of [at() - d, at() + d]) {
        const p = placed()[i]?.find((q) => q.id === id);
        if (p) return { ...p, on: false };
      }
    return null;
  };
  const go = (i: number) => setAt(Math.max(0, Math.min(steps().length - 1, i)));

  /** A square's top-left corner, with the board turned for the side at the bottom. */
  const xy = (sq: Square): [number, number] => {
    const f = FILES.indexOf(sq[0]);
    const r = Number(sq[1]) - 1;
    return black() ? [(7 - f) * S, r * S] : [f * S, (7 - r) * S];
  };
  const center = (sq: Square): [number, number] => {
    const [x, y] = xy(sq);
    return [x + S / 2, y + S / 2];
  };
  const all = createMemo(() => {
    const out: Square[] = [];
    for (let r = 8; r >= 1; r--) for (const f of FILES) out.push(`${f}${r}` as Square);
    return out;
  });
  /** The king of the side to move, when it's in check. */
  const checked = createMemo(() => {
    if (!step().check) return null;
    const side = step().fen.split(" ")[1];
    for (const [sq, p] of board()) if (p === `${side}K`) return sq;
    return null;
  });
  const describe = () => {
    const s = step();
    const said = s.san ? t("Depois de {move}", { move: s.san }) : t("Posição inicial");
    const list = [...board()].map(([sq, p]) => `${p[0] === "w" ? t("brancas") : t("pretas")} ${NAME[p[1]]()} ${sq}`).join(", ");
    return `${said}. ${list}`;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") go(at() + 1);
    else if (e.key === "ArrowLeft") go(at() - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(steps().length - 1);
    else return;
    e.preventDefault();
  };

  return (
    <figure class="chess kx-frame" tabIndex={0} onKeyDown={onKey} aria-label={props.spec.title ?? t("Tabuleiro de xadrez")}>
      <figcaption class="model-head">
        <Icon name="grid" size={15} />
        <b>{props.spec.title ?? t("Xadrez")}</b>
        <span class="grow" />
        <button class="btn small ghost" onClick={() => setBlack(!black())} title={t("Virar o tabuleiro")}>
          <Icon name="refresh" size={14} />
          {t("Virar")}
        </button>
      </figcaption>
      <div class="chess-body">
        <div class="chess-board">
          <svg viewBox={`0 0 ${8 * S} ${8 * S}`} role="img" aria-label={describe()}>
            <defs>
              <For each={["idea", "threat", "plan", "defense"]}>
                {(kind) => (
                  <marker id={head(kind)} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3" markerHeight="3" orient="auto">
                    <path d="M0,0 L10,5 L0,10 z" class={`chess-arrow-head ${kind}`} />
                  </marker>
                )}
              </For>
            </defs>
            <For each={all()}>
              {(sq) => {
                // a1 is dark, h1 light.
                const light = () => (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 0;
                const lit = () => sq === step().from || sq === step().to;
                return (
                  <g>
                    <rect x={xy(sq)[0]} y={xy(sq)[1]} width={S} height={S} class={light() ? "sq-light" : "sq-dark"} />
                    <Show when={lit()}>
                      <rect x={xy(sq)[0]} y={xy(sq)[1]} width={S} height={S} class="sq-last" />
                    </Show>
                    <Show when={step().squares.includes(sq)}>
                      <rect x={xy(sq)[0] + 4} y={xy(sq)[1] + 4} width={S - 8} height={S - 8} rx="6" class="sq-mark" />
                    </Show>
                    <Show when={checked() === sq}>
                      <circle cx={center(sq)[0]} cy={center(sq)[1]} r={S * 0.46} class="sq-check" />
                    </Show>
                  </g>
                );
              }}
            </For>
            {/* Coordinates on the edge squares, as on a printed board. */}
            <Index each={[0, 1, 2, 3, 4, 5, 6, 7]}>
              {(i) => (
                <>
                  <text x={i() * S + S - 6} y={8 * S - 8} text-anchor="end" class={`chess-coord ${i() % 2 ? "on-light" : "on-dark"}`}>
                    {black() ? FILES[7 - i()] : FILES[i()]}
                  </text>
                  <text x={6} y={i() * S + 22} class={`chess-coord ${i() % 2 ? "on-dark" : "on-light"}`}>
                    {black() ? i() + 1 : 8 - i()}
                  </text>
                </>
              )}
            </Index>
            <For each={ids()}>
              {(id) => {
                const p = () => where(id);
                return (
                  <Show when={p()}>
                    {(q) => (
                      <g class="chess-piece-at" classList={{ gone: !q().on }} style={{ transform: `translate(${xy(q().sq)[0]}px, ${xy(q().sq)[1]}px)` }}>
                        <text x={S / 2} y={S / 2 + S * 0.04} class={`chess-piece ${q().piece[0] === "w" ? "white" : "black"}`} text-anchor="middle" dominant-baseline="central">
                          {GLYPH[q().piece[1]]}
                        </text>
                      </g>
                    )}
                  </Show>
                );
              }}
            </For>
            <For each={step().arrows}>
              {([a, b, kind]) => {
                const [x1, y1] = center(a);
                const [x2, y2] = center(b);
                const len = Math.hypot(x2 - x1, y2 - y1);
                // Stops short of the square's middle, so the head points at the piece.
                const k = (len - S * 0.32) / len;
                return <line x1={x1} y1={y1} x2={x1 + (x2 - x1) * k} y2={y1 + (y2 - y1) * k} class={`chess-arrow ${kind ?? "idea"}`} marker-end={`url(#${head(kind)})`} />;
              }}
            </For>
          </svg>
        </div>
        <div class="chess-side">
          <Show when={moves().length}>
            <ol class="chess-moves" aria-label={t("Lances")}>
              <li>
                <button classList={{ on: at() === 0 }} onClick={() => go(0)}>
                  {t("Começo")}
                </button>
              </li>
              <For each={moves()}>
                {(m) => (
                  <li>
                    <Show when={m.label}>
                      <span class="chess-num mono">{m.label}</span>
                    </Show>
                    <button class="mono" classList={{ on: at() === m.step }} onClick={() => go(m.step)}>
                      {m.san}
                    </button>
                  </li>
                )}
              </For>
            </ol>
          </Show>
          <Show when={step().note}>
            <Markdown class="chess-note" text={step().note!} />
          </Show>
          <Show when={step().mate}>
            <p class="chess-state">{t("Xeque-mate.")}</p>
          </Show>
          <Show when={props.spec.illegal}>
            <p class="chess-illegal">{t("O lance {move} não é possível nessa posição; a linha para antes dele.", { move: props.spec.illegal! })}</p>
          </Show>
        </div>
      </div>
      <Show when={steps().length > 1}>
        <div class="model-foot">
          <p>
            <span class="mono faint">
              {at()}/{steps().length - 1}
            </span>
            <span>{step().san ?? t("Posição inicial")}</span>
          </p>
          <div class="model-nav">
            <button class="btn small ghost" disabled={at() === 0} onClick={() => go(at() - 1)}>
              <Icon name="chevronLeft" size={14} />
              {t("Anterior")}
            </button>
            <button class="btn small ghost" disabled={at() === steps().length - 1} onClick={() => go(at() + 1)}>
              {t("Próximo")}
              <Icon name="chevronRight" size={14} />
            </button>
          </div>
        </div>
      </Show>
    </figure>
  );
}
