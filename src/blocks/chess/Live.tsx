// The board with the rules behind it: chess.js plays the line here, in a chunk of its own that
// loads with the first board a session shows (index.tsx), not with every conversation.
import { Show, createMemo } from "solid-js";
import { parseChess } from "./parse";
import { ChessBoard } from "./Board";

export default function LiveBoard(props: { json: unknown }) {
  const spec = createMemo(() => parseChess(props.json));
  return <Show when={spec()}>{(s) => <ChessBoard spec={s()} />}</Show>;
}
