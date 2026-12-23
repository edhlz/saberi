import { describe, expect, test } from "bun:test";
import { parseChess, pieces, scoresheet, track } from "../src/blocks/chess/parse";
import { layers, parseDrawing } from "../src/blocks/drawing/parse";

describe("parseChess", () => {
  test("plays the line by the rules, each step its position and the move that led there", () => {
    const s = parseChess({ moves: ["1. e4", "e5", "Nf3!", { san: "Nc6", note: "Defends e5.", arrows: [["c6", "e5"]], squares: ["E5"] }] })!;
    expect(s.steps.map((x) => x.san ?? "start")).toEqual(["start", "e4", "e5", "Nf3", "Nc6"]);
    expect(s.steps[1]).toMatchObject({ from: "e2", to: "e4" });
    expect(s.steps[4]).toMatchObject({ note: "Defends e5.", arrows: [["c6", "e5"]], squares: ["e5"] });
    expect(pieces(s.steps[4].fen).get("c6")).toBe("bN");
    expect(s.illegal).toBeUndefined();
  });

  test("a move the rules don't allow stops the line before it, and says which", () => {
    const s = parseChess({ moves: ["e4", "e5", "Ke3"] })!;
    expect(s.steps.length).toBe(3);
    expect(s.illegal).toBe("Ke3");
  });

  test("takes long notation and a FEN, and sees check and mate", () => {
    const mate = parseChess({ fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", moves: ["a1a8"] })!;
    expect(mate.steps[1]).toMatchObject({ san: "Ra8#", check: true, mate: true });
    expect(parseChess({ fen: "not a position" })).toBeNull();
  });

  test("the scoresheet numbers the moves, Black's first with dots", () => {
    const s = parseChess({ fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", moves: ["e5", "Nf3"] })!;
    expect(scoresheet(s).map((m) => `${m.label ?? ""}${m.san}`)).toEqual(["1...e5", "2.Nf3"]);
  });
});

describe("parseDrawing", () => {
  test("unwraps a whole <svg>, bounds the size, and needs something to draw", () => {
    const d = parseDrawing({ w: 20000, svg: "<svg viewBox='0 0 1 1'><circle r='3'/></svg>" })!;
    expect(d.svg).toBe("<circle r='3'/>");
    expect(d.w).toBe(480);
    expect(parseDrawing({ title: "nada" })).toBeNull();
  });

  test("steps build on each other; one that replaces starts over", () => {
    const d = parseDrawing({ svg: "<b0/>", steps: ["<s0/>", { svg: "<s1/>", replace: true }, "<s2/>"] })!;
    expect(layers(d, -1)).toBe("<g><b0/></g>");
    expect(layers(d, 0)).toBe('<g><b0/></g><g class="fresh"><s0/></g>');
    expect(layers(d, 2)).toBe('<g class=""><s1/></g><g class="fresh"><s2/></g>');
  });
});

describe("where the board opens", () => {
  test("a bare line opens on its last position", () => {
    expect(parseChess({ moves: ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6"] })!.start).toBe(6);
  });
  test("a line explained move by move opens at the start", () => {
    expect(parseChess({ moves: ["e4", { san: "e5", note: "Symmetry." }] })!.start).toBe(0);
  });
  test("the tutor's choice wins, kept inside the line", () => {
    expect(parseChess({ moves: ["e4", { san: "e5", note: "x" }], start: "end" })!.start).toBe(2);
    expect(parseChess({ moves: ["e4", "e5"], start: "start" })!.start).toBe(0);
    expect(parseChess({ moves: ["e4", "e5"], start: 1 })!.start).toBe(1);
    expect(parseChess({ moves: ["e4", "e5"], start: 9 })!.start).toBe(2);
  });
  test("a position with no moves opens on it", () => {
    expect(parseChess({ fen: "8/8/8/8/8/8/8/K6k w - - 0 1" })!.start).toBe(0);
  });
});

describe("arrows", () => {
  test("a kind colours the arrow; an unknown one is left out", () => {
    const s = parseChess({ arrows: [["f7", "d8", "threat"], ["g5", "f7", "plano"], { from: "d5", to: "c4", kind: "defesa" }, ["a1", "a2", "nonsense"], "e2-e4"] })!;
    expect(s.steps[0].arrows).toEqual([["f7", "d8", "threat"], ["g5", "f7", "plan"], ["d5", "c4", "defense"], ["a1", "a2"], ["e2", "e4"]]);
  });
});

describe("track", () => {
  const at = (spec: ReturnType<typeof parseChess>, step: number, sq: string) => track(spec!)[step].find((p) => p.sq === sq);

  test("the piece that moved keeps its id; one taken is gone", () => {
    const s = parseChess({ moves: ["e4", "d5", "exd5"] });
    const pawn = at(s, 0, "e2")!.id;
    expect(at(s, 1, "e4")!.id).toBe(pawn);
    expect(at(s, 3, "d5")!.id).toBe(pawn);
    const black = at(s, 2, "d5")!.id;
    expect(track(s!)[3].some((p) => p.id === black)).toBe(false);
    expect(track(s!)[3]).toHaveLength(31);
  });

  test("in castling the rook from the near corner moves", () => {
    const s = parseChess({ fen: "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", moves: ["O-O"] });
    expect(at(s, 1, "f1")!.id).toBe(at(s, 0, "h1")!.id);
    expect(at(s, 1, "g1")!.id).toBe(at(s, 0, "e1")!.id);
    expect(at(s, 1, "a1")!.id).toBe(at(s, 0, "a1")!.id);
  });

  test("a pawn that promotes carries on as the new piece", () => {
    const s = parseChess({ fen: "7k/P7/8/8/8/8/8/K7 w - - 0 1", moves: ["a8=Q"] });
    expect(at(s, 1, "a8")).toEqual({ id: at(s, 0, "a7")!.id, sq: "a8", piece: "wQ" });
  });
});
