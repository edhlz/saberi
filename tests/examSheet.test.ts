import { describe, expect, test } from "bun:test";
import { agreed, clock, parseCheck, parseExam, parseRun, scored } from "../src/lib/study/examSheet";
import type { ExamItem } from "../src/lib/ipc";
import { idea } from "./helpers";

const nodes = [idea("regra-da-cadeia", "Regra da cadeia", "(f∘g)' = f'(g)·g'"), idea("lei-de-ohm", "Lei de Ohm", "V = R·I")];

const reply = `ID: regra-da-cadeia
QUESTION: Qual a derivada de sin(2x)?
OPTION: 2cos(2x)
OPTION: cos(2x)
OPTION: -2cos(2x)
OPTION: 2sin(2x)
ANSWER: 1
WHY: A derivada de dentro, 2, multiplica.
---
ID: Lei de Ohm
QUESTION: Um resistor de 10 Ω com 2 A tem que tensão?
OPTION: 5 V
OPTION: 20 V
OPTION: 12 V
OPTION: 0,2 V
ANSWER: 2
WHY: V = R·I.
---
ID: lei-de-ohm
QUESTION: Sem gabarito
OPTION: a
OPTION: b
OPTION: c`;

describe("parseExam", () => {
  const items = parseExam(reply, nodes);

  test("reads every complete question and leaves out one without a key", () => {
    expect(items.length).toBe(2);
  });

  test("the key follows the right option wherever the shuffle put it", () => {
    expect(items[0].options[items[0].answer]).toBe("2cos(2x)");
    expect(items[1].options[items[1].answer]).toBe("20 V");
  });

  test("matches the idea by id, or by its name made an id", () => {
    expect(items[0].node).toBe("regra-da-cadeia");
    expect(items[1].node).toBe("lei-de-ohm");
    expect(items[1].label).toBe("Lei de Ohm");
  });

  test("the same reply always shows the options in the same order", () => {
    expect(parseExam(reply, nodes).map((q) => q.options)).toEqual(items.map((q) => q.options));
  });
});

const item = (answer: number, picked: number | null = null, flagged = false): ExamItem => ({
  node: "x",
  label: "x",
  prompt: `q${answer}`,
  options: ["a", "b", "c", "d"],
  answer,
  picked,
  why: "",
  ...(flagged ? { flagged } : {}),
});

describe("the blind check of the key", () => {
  test("reads the checker's lines, in the forms models write them", () => {
    const c = parseCheck("1: 2\n2. 3\n3) ?\n  4 - 1\nnoise 5: 9");
    expect([...c]).toEqual([
      [1, 1],
      [2, 2],
      [3, null],
      [4, 0],
    ]);
  });

  test("keeps a question the check agrees with, or didn't answer; drops one it disagrees with or finds no answer to", () => {
    const qs = [item(1), item(2), item(0), item(3)];
    const kept = agreed(qs, parseCheck("1: 2\n2: 1\n3: ?"));
    expect(kept).toEqual([qs[0], qs[3]]);
  });
});

describe("scored", () => {
  test("a question marked as wrongly written leaves the score", () => {
    const detail = [item(0, 0), item(1, 2), item(2, 2, true), item(3, null)];
    expect(scored(detail)).toEqual({ questions: 3, correct: 1 });
  });
});

test("clock", () => {
  expect(clock(0)).toBe("0:00");
  expect(clock(65)).toBe("1:05");
  expect(clock(3729)).toBe("1:02:09");
  expect(clock(-3)).toBe("0:00");
});

describe("the exam left half done", () => {
  const item: ExamItem = { node: "a", label: "A", prompt: "?", options: ["1", "2"], answer: 0, picked: 1, why: "" };
  const kept = { items: [item, { ...item, picked: null }], at: 1, used: 42.5, limit: 240, subject: "Física" };

  test("comes back as it was", () => {
    expect(parseRun(JSON.stringify(kept))).toEqual(kept);
    expect(parseRun(JSON.stringify({ ...kept, limit: null, subject: null }))).toEqual({ ...kept, limit: null, subject: null });
  });
  test("opens on a question it has", () => {
    expect(parseRun(JSON.stringify({ ...kept, at: 9 }))?.at).toBe(1);
  });
  test("is left out when it can't be read", () => {
    for (const raw of [null, "", "{", "null", "{}", '{"items":[]}', '{"items":[{"prompt":"?"}]}']) expect(parseRun(raw)).toBeNull();
  });
});
