// A chess board (kx-chess): a position and a line of moves, checked by the rules, shown move by
// move with the tutor's arrows and marked squares. For openings, tactics, endgames, the rules.
import { Suspense, lazy } from "solid-js";
import { defineBlock } from "../types";
import "./chess.css";
import { t } from "../../lib/i18n";

// chess.js is most of the block: it comes with the first board (Live.tsx). Here only what the
// export and the check need, without playing the moves.
const LiveBoard = lazy(() => import("./Live"));

interface ChessBlock {
  title?: string;
  json: Record<string, unknown>;
}

function readChess(json: unknown): ChessBlock | null {
  const v = json as Record<string, unknown> | null;
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  return { title: typeof v.title === "string" && v.title.trim() ? v.title.trim().slice(0, 80) : undefined, json: v };
}

export const chess = defineBlock({
  tag: "kx-chess",
  parse: readChess,
  render: (b) => (
    <Suspense fallback={<div class="chess kx-frame chess-loading" aria-busy="true" />}>
      <LiveBoard json={b.json} />
    </Suspense>
  ),
  exportMd: (spec) => `_(${t("tabuleiro de xadrez")}${spec.title ? `: ${spec.title}` : ""})_`,
  prompt: `\`\`\`kx-chess
{"title":"The fork in the Fried Liver","moves":["e4","e5","Nf3","Nc6","Bc4","Nf6","Ng5","d5","exd5","Nxd5",{"san":"Nxf7","note":"The knight takes on f7 and attacks the queen and the rook at once: a fork.","arrows":[["f7","d8","threat"],["f7","h8","threat"]],"squares":["d8","h8"]}]}
\`\`\`
A chess board the app draws and the learner steps through, move by move. For anything about chess: how a piece moves, an opening, a tactic (fork, pin, skewer, discovered attack), a mate pattern, an endgame, a famous game. The app plays every move by the rules: a move that isn't legal stops the line there, so get the moves right.
- "fen": the starting position in FEN; leave it out for the usual start. Set up only the pieces that matter for a pattern or an endgame (and both kings).
- "moves": in standard notation ("e4", "Nxf7+", "O-O", "e8=Q"), from the side to move in the FEN. A move may be an object {"san","note","arrows","squares"} to explain it: "note" is shown when the learner reaches that move.
- "arrows": [["from","to","kind"], ...] for ideas, coloured by "kind": "threat" (an attack, a threat, a capture coming), "plan" (where a piece is headed, an idea to carry out) or "defense" (a piece guarding, a block); leave "kind" out for an arrow that just points. "squares": squares to mark (the target, the weak square). At the top level they show on the starting position, with a top-level "note".
- "start": where the board opens, "start" or "end" (or a move's number of steps in). Left out, a line with notes, arrows or marked squares on its moves opens at the start, to be stepped through; a bare line opens on its last position.
- "orientation": "black" to show the board from Black's side.
- To ask about a position (the best move, a threat, why it's mate), the board must open on that very position: a bare line of the moves that lead there, or "start":"end", or the position in "fen". Never ask "in this position" while the board shows the start. Send a kx-question (choice of moves, or open) instead of playing the answer.`,
});
