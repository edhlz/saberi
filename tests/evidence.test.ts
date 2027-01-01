import { describe, expect, test } from "bun:test";
import { attempts, closingContext, evidenceContext, gateLearned, marksOf, returnContext } from "../src/lib/tutor/evidence";
import { answers, asks, learner, tutor } from "./helpers";

const node = (grade = 3) => ({ id: "ohm", label: "Lei de Ohm", statement: "V = R·I", grade });

describe("gateLearned: the app holds the tutor's record to the answers", () => {
  test("not recorded when the last answer on it was wrong", () => {
    const { kept, dropped } = gateLearned([asks("ohm"), answers(true), asks("ohm"), answers(false)], [node()]);
    expect(kept).toEqual([]);
    expect(dropped.map((n) => n.id)).toEqual(["ohm"]);
  });

  test("grade 2 at most with no answer behind it, a miss on the way, or low confidence", () => {
    expect(gateLearned([tutor("Explicação.")], [node(4)]).kept[0].grade).toBe(2);
    expect(gateLearned([asks("ohm"), answers(false), asks("ohm"), answers(true)], [node(3)]).kept[0].grade).toBe(2);
    expect(gateLearned([asks("ohm"), answers(true, 20)], [node(3)]).kept[0].grade).toBe(2);
  });

  test("grade 4 takes an answer worked out, not only picked", () => {
    const picked = [asks("ohm"), answers(true), asks("ohm"), answers(true)];
    expect(gateLearned(picked, [node(4)]).kept[0].grade).toBe(3);
    const open = tutor('```kx-question\n{"kind":"open","prompt":"Explique","node":"ohm"}\n```');
    expect(gateLearned([...picked, open, learner({ text: "porque…" })], [node(4)]).kept[0].grade).toBe(4);
  });
});

test("the evidence the tutor is told counts the answers per idea", () => {
  const ctx = evidenceContext([asks("ohm"), answers(false), asks("ohm"), answers(true)]);
  expect(ctx).toContain("- ohm: 2 answers, 1 right, 1 wrong; last right");
});

describe("kx-grade: the tutor marks the answers the app can't", () => {
  const openQ = tutor('```kx-question\n{"kind":"ink","prompt":"Calcule I","node":"ohm"}\n```');
  const worked = learner({ text: "I = 2 A", confidence: 90 });
  const graded = (correct: boolean) => tutor('Vejamos.\n```kx-grade\n{"correct":' + correct + "}\n```");

  test("a grade in the reply after an answer marks that answer", () => {
    expect(attempts([openQ, worked, graded(false)])[0].correct).toBe(false);
    expect(attempts([openQ, worked, graded(true)])[0].correct).toBe(true);
    // Without one it stays unmarked.
    expect(attempts([openQ, worked, tutor("Ok.")])[0].correct).toBeNull();
  });

  test("the reply being applied counts too, and its wrong mark keeps the idea out", () => {
    const reply = '```kx-grade\n{"correct":false}\n```\n```kx-learned\n{"nodes":[{"id":"ohm","label":"Ohm","statement":"V = R·I"}]}\n```';
    expect(gateLearned([openQ, worked], [node()], reply).kept).toEqual([]);
    expect(gateLearned([openQ, worked], [node()]).kept[0].grade).toBe(3);
  });

  test("the app's own mark on multiple choice isn't overridden", () => {
    expect(attempts([asks("ohm"), answers(false), graded(true)])[0].correct).toBe(false);
  });

  test("a grade after a page read still reaches the answer; one after a request doesn't", () => {
    const read = tutor('```kx-read\n{"pages":[3]}\n```');
    const pages = learner({ text: "[source] …", hidden: true, source: { pages: [3] } });
    expect(attempts([openQ, worked, read, pages, graded(false)])[0].correct).toBe(false);
    const lost = learner({ ask: "lost" });
    expect(attempts([openQ, worked, tutor("Outra forma…"), lost, graded(false)])[0].correct).toBeNull();
  });

  test("the evidence counts the tutor's marks", () => {
    expect(evidenceContext([openQ, worked, graded(false)])).toContain("- ohm: 1 answer, 0 right, 1 wrong; last wrong");
  });
});

describe("the pace: their latest marked answers", () => {
  const run = (...rights: boolean[]) => rights.flatMap((r) => [asks("ohm"), answers(r, 80)]);

  test("nothing said before three marked answers", () => {
    expect(evidenceContext(run(true, true))).not.toContain("RECENT ANSWERS");
  });
  test("a steady sure run asks for bigger steps", () => {
    const ctx = evidenceContext(run(false, true, true, true, true));
    expect(ctx).toContain("their last 5 marked, oldest first: wrong, right, right, right, right; 4 of 5 right");
    expect(ctx).toContain("bigger steps");
  });
  test("a run of right answers given unsure isn't steady", () => {
    const unsure = [asks("ohm"), answers(true, 80), asks("ohm"), answers(true, 80), asks("ohm"), answers(true, 80), asks("ohm"), answers(true, 20)];
    expect(evidenceContext(unsure)).toContain("The pace fits");
  });
  test("misses close together ask to step back", () => {
    expect(evidenceContext(run(true, true, false, true, false))).toContain("struggling");
  });
});

describe("returning to a session after time away", () => {
  const at = (m: ReturnType<typeof tutor>, t: number) => ({ ...m, created_at: t });
  const H = 3600_000;
  test("after a long gap the tutor is told how long", () => {
    const ctx = returnContext([at(tutor("Pergunta"), 0), at(learner({ text: "voltei" }), 3 * 24 * H)]);
    expect(ctx).toContain("back after 3 days");
  });
  test("nothing within the same sitting, nor on a session's first turn", () => {
    expect(returnContext([at(tutor("Pergunta"), 0), at(learner({ text: "ok" }), 2 * H)])).toBe("");
    expect(returnContext([at(learner({ text: "meta" }), 0), at(learner({ text: "oi" }), 48 * H)])).toBe("");
  });
});

describe("closing: the app says when the goal's step is confirmed", () => {
  const plan = (status: "current" | "done") =>
    ({ goal: "Ohm", nodes: [{ id: "corrente", label: "Corrente", deps: [], status: "done" }, { id: "ohm", label: "Ohm", deps: ["corrente"], status }] }) as any;

  test("two right answers in a row on the goal, the last of all: closing is due", () => {
    expect(closingContext(plan("current"), [asks("ohm"), answers(true), asks("ohm"), answers(true)])).toContain("CLOSING");
  });
  test("not after a miss, nor on one answer, nor once the plan has it done", () => {
    expect(closingContext(plan("current"), [asks("ohm"), answers(false), asks("ohm"), answers(true)])).toBe("");
    expect(closingContext(plan("current"), [asks("ohm"), answers(true)])).toBe("");
    expect(closingContext(plan("done"), [asks("ohm"), answers(true), asks("ohm"), answers(true)])).toBe("");
  });
  test("an open answer the tutor is about to mark: closing if it marks it right", () => {
    const open = tutor('```kx-question\n{"kind":"open","prompt":"Por quê?","node":"ohm"}\n```');
    const ctx = closingContext(plan("current"), [asks("ohm"), answers(true), open, learner({ text: "porque…" })]);
    expect(ctx).toContain("if you mark it right");
  });
  test("not when the latest answer was on another idea", () => {
    expect(closingContext(plan("current"), [asks("ohm"), answers(true), asks("ohm"), answers(true), asks("corrente"), answers(true)])).toBe("");
  });
});

test("marksOf: one mark per answer, picked or worked out, and none while it waits", () => {
  const open = tutor('```kx-question\n{"kind":"open","prompt":"Explique","node":"ohm"}\n```');
  const wrote = learner({ text: "porque…" });
  const picked = answers(false);
  const lesson = [asks("ohm"), picked, open, wrote].map((m, i) => ({ ...m, id: `m${i}` }));
  expect([...marksOf(lesson)]).toEqual([["m1", false]]);
  const marked = { ...tutor('```kx-grade\n{"correct":true}\n```\nIsso.'), id: "m4" };
  expect([...marksOf([...lesson, marked])]).toEqual([["m1", false], ["m3", true]]);
});
