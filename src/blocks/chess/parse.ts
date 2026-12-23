// A chess position and a line of moves (kx-chess), read and played out by chess.js: every move is
// checked against the rules, so a model's slip (a piece that can't go there) never reaches the
// board. The line stops at the first move that isn't legal, and says which.
import { Chess, type Square } from "chess.js";

/** What an arrow means, which sets its colour: an attack or threat, a plan, a defence; none for
 * an arrow that just points. */
export type ArrowKind = "threat" | "plan" | "defense";
export type Arrow = [Square, Square, ArrowKind?];

const KINDS: Record<string, ArrowKind> = {
  threat: "threat", attack: "threat", "ameaça": "threat", ameaca: "threat", ataque: "threat", amenaza: "threat",
  plan: "plan", idea: "plan", plano: "plan", ideia: "plan",
  defense: "defense", defence: "defense", defend: "defense", defesa: "defense", defensa: "defense",
};

export interface ChessStep {
  /** The position after this step (step 0: the start). */
  fen: string;
  /** The move that led here, in standard notation ("Nf3"); none at the start. */
  san?: string;
  from?: Square;
  to?: Square;
  /** The side to move is in check, or mated. */
  check: boolean;
  mate: boolean;
  note?: string;
  arrows: Arrow[];
  squares: Square[];
}

export interface ChessSpec {
  title?: string;
  orientation: "white" | "black";
  steps: ChessStep[];
  /** The full-move number and side of the first move, for numbering ("12... Nf6"). */
  firstMove: number;
  blackFirst: boolean;
  /** A move the tutor wrote that the rules don't allow here; the line stops before it. */
  illegal?: string;
  /** The step the board opens on. */
  start: number;
}

const MAX_MOVES = 80;
const SQUARE = /^[a-h][1-8]$/;

const squares = (v: unknown): Square[] =>
  (Array.isArray(v) ? v : []).map((s) => String(s).toLowerCase().trim()).filter((s): s is Square => SQUARE.test(s)).slice(0, 16);
/** ["f7","d8"], ["f7","d8","threat"], {"from","to","kind"} or "f7-d8". */
const arrows = (v: unknown): Arrow[] =>
  (Array.isArray(v) ? v : [])
    .map((a) => {
      const o = a as Record<string, unknown>;
      const parts = Array.isArray(a) ? a : typeof a === "string" ? a.split(/[-\s>]+/) : o && typeof o === "object" ? [o.from, o.to, o.kind ?? o.type] : [];
      return parts.map((s) => String(s ?? "").toLowerCase().trim());
    })
    .filter((a) => a.length >= 2 && SQUARE.test(a[0]) && SQUARE.test(a[1]) && a[0] !== a[1])
    .map(([from, to, kind]): Arrow => (kind && KINDS[kind] ? [from as Square, to as Square, KINDS[kind]] : [from as Square, to as Square]))
    .slice(0, 12);
const text = (v: unknown, max = 400) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** "e2e4", "e7e8q" (long algebraic), or standard notation. */
function play(game: Chess, move: string) {
  const m = /^([a-h][1-8])-?([a-h][1-8])([qrbn])?$/i.exec(move);
  try {
    return m ? game.move({ from: m[1].toLowerCase(), to: m[2].toLowerCase(), promotion: m[3]?.toLowerCase() }) : game.move(move);
  } catch {
    return null;
  }
}

export function parseChess(json: unknown): ChessSpec | null {
  const v = json as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  let game: Chess;
  try {
    game = typeof v.fen === "string" && v.fen.trim() && v.fen !== "start" ? new Chess(v.fen.trim()) : new Chess();
  } catch {
    return null;
  }
  const at = () => ({ fen: game.fen(), check: game.inCheck(), mate: game.isCheckmate() });
  const firstMove = game.moveNumber();
  const blackFirst = game.turn() === "b";
  const steps: ChessStep[] = [{ ...at(), note: text(v.note), arrows: arrows(v.arrows), squares: squares(v.squares) }];
  let illegal: string | undefined;
  for (const raw of (Array.isArray(v.moves) ? v.moves : []).slice(0, MAX_MOVES)) {
    const o = (typeof raw === "string" ? { san: raw } : raw) as Record<string, unknown>;
    // Models write "1. e4", "e4!", "Nxf7+?": the number and the marks aren't part of the move.
    const written = String(o?.san ?? o?.move ?? "").replace(/^\d+\.+\s*/, "").replace(/[!?]+$/, "").trim();
    if (!written) continue;
    const m = play(game, written);
    if (!m) {
      illegal = written;
      break;
    }
    steps.push({ ...at(), san: m.san, from: m.from, to: m.to, note: text(o.note), arrows: arrows(o.arrows), squares: squares(o.squares) });
  }
  return {
    start: startStep(v.start ?? v.at, steps),
    title: text(v.title, 80),
    orientation: v.orientation === "black" || v.flip === true ? "black" : "white",
    steps,
    firstMove,
    blackFirst,
    illegal,
  };
}

/** Where the board opens: "start", "end" or a move's step, as the tutor said. Otherwise a line
 * explained move by move opens at the start, to be stepped through; a bare line is how a position
 * came about ("after 1.e4 e5 2.Bc4"), so it opens on that position, the last. */
function startStep(v: unknown, steps: ChessStep[]): number {
  const last = steps.length - 1;
  if (v === "start" || v === "begin" || v === "inicio" || v === "início") return 0;
  if (v === "end" || v === "last" || v === "fim") return last;
  const n = Number(v);
  if (typeof v !== "boolean" && v !== null && v !== "" && Number.isInteger(n)) return Math.max(0, Math.min(last, n));
  return steps.slice(1).some((s) => s.note || s.arrows.length || s.squares.length) ? 0 : last;
}

export interface Placed {
  /** The same piece keeps its id from move to move, so it can be seen going from square to square. */
  id: number;
  sq: Square;
  /** Colour and kind: "wN". */
  piece: string;
}

/** Each step's pieces, followed through the line: a piece that stays keeps its id, the piece that
 * moved carries its id to the square it went to (the rook too, in castling; a pawn that promotes
 * becomes the new piece), and a piece taken is left out. */
export function track(spec: ChessSpec): Placed[][] {
  let next = 0;
  const out: Placed[][] = [[...pieces(spec.steps[0].fen)].map(([sq, piece]) => ({ id: next++, sq, piece }))];
  const dist = (a: Square, b: Square) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(+a[1] - +b[1]);
  for (const step of spec.steps.slice(1)) {
    const left = new Map(out[out.length - 1].map((p) => [p.sq, p]));
    const placed: Placed[] = [];
    const moved: [Square, string][] = [];
    for (const [sq, piece] of pieces(step.fen)) {
      const was = left.get(sq);
      if (was && was.piece === piece) {
        placed.push(was);
        left.delete(sq);
      } else moved.push([sq, piece]);
    }
    for (const [sq, piece] of moved) {
      const mover = sq === step.to && step.from ? left.get(step.from) : undefined;
      const same = [...left.values()].filter((p) => p.piece === piece).sort((a, b) => dist(a.sq, sq) - dist(b.sq, sq))[0];
      const from = mover ?? same;
      if (from) left.delete(from.sq);
      placed.push({ id: from ? from.id : next++, sq, piece });
    }
    out.push(placed);
  }
  return out;
}

/** The pieces of a position, by square: "e4" → "wP". */
export function pieces(fen: string): Map<Square, string> {
  const out = new Map<Square, string>();
  const rows = fen.split(" ")[0].split("/");
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        out.set(`${"abcdefgh"[f]}${8 - r}` as Square, `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toUpperCase()}`);
        f++;
      }
    }
  });
  return out;
}

/** The moves as a scoresheet: "1. e4 e5 2. Nf3", each with the step it leads to. */
export function scoresheet(spec: ChessSpec): { label?: string; san: string; step: number }[] {
  const out: { label?: string; san: string; step: number }[] = [];
  let n = spec.firstMove;
  let black = spec.blackFirst;
  spec.steps.slice(1).forEach((s, i) => {
    out.push({ label: !black ? `${n}.` : i === 0 ? `${n}...` : undefined, san: s.san!, step: i + 1 });
    if (black) n++;
    black = !black;
  });
  return out;
}
