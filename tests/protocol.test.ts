import { describe, expect, test } from "bun:test";
import { buildHistory, graphContext, outlineContext, keepSegments, openingText, parseSegments, shuffled, slug, sourceContext, turnContext } from "../src/lib/tutor/protocol";
import type { Doc, Session } from "../src/lib/ipc";
import { idea, learner, tutor } from "./helpers";

describe("parseSegments", () => {
  test("splits Markdown from the protocol blocks, the question last", () => {
    const text = 'Veja.\n```kx-question\n{"kind":"open","prompt":"Por quê?"}\n```\n```kx-phase\n{"phase":"teach"}\n```';
    expect(parseSegments(text).map((s) => s.type)).toEqual(["md", "phase", "question"]);
  });

  test("hides a block still streaming in", () => {
    expect(parseSegments('Texto\n```kx-plan\n{"go', true)).toEqual([{ type: "md", text: "Texto\n" }]);
  });

  test("a read whose fence a model mangled is still a read", () => {
    expect(parseSegments('<invoke:kx-read>{"pages":[3,1,3]}</invoke>')).toEqual([{ type: "read", pages: [1, 3], doc: 1 }]);
  });

  test("records ideas with ids made safe and only grades 2 to 4", () => {
    const text = '```kx-learned\n{"nodes":[{"id":"Lei de Ohm","statement":"V = RI","premises":["Corrente"],"grade":9}]}\n```';
    expect(parseSegments(text)).toEqual([{ type: "learned", nodes: [{ id: "lei-de-ohm", label: "Lei de Ohm", statement: "V = RI", premises: ["corrente"] }] }]);
  });

  test("a question about the learner has no wrong option", () => {
    const text = '```kx-question\n{"kind":"choice","prompt":"Você já estudou derivadas?","options":["Sim","Não","Um pouco"],"answer":0}\n```';
    const q = parseSegments(text)[0];
    expect(q.type === "question" && q.question.survey && q.question.answer === undefined).toBe(true);
  });
});

describe("shuffled", () => {
  const q = { kind: "choice" as const, prompt: "Qual?", options: ["certa", "b", "c", "d"], answer: 0 };
  test("moves the options but keeps the key on the right one, the same way every time", () => {
    const s = shuffled(q);
    expect(s.options![s.answer!]).toBe("certa");
    expect(shuffled(q)).toEqual(s);
    expect(s.order!.map((i) => q.options[i])).toEqual(s.options!);
  });
  test("leaves numbers and options that point at others in order", () => {
    expect(shuffled({ ...q, options: ["1", "2", "3"] }).options).toEqual(["1", "2", "3"]);
    expect(shuffled({ ...q, options: ["a", "b", "Todas as anteriores"] }).options).toEqual(["a", "b", "Todas as anteriores"]);
  });
});

test("slug", () => {
  expect(slug("  Regra da Cadeia (cálculo) ")).toBe("regra-da-cadeia-calculo");
});

describe("buildHistory", () => {
  const msgs = [learner({ text: "Quero aprender derivadas" }), tutor("Vamos lá."), learner({ text: "ok" })];

  test("the app context goes after the latest turn, and the cache mark just before it", () => {
    const h = buildHistory(msgs, "[app context] x");
    const last = h[h.length - 1].content;
    expect(last.map((p) => (p.type === "text" ? p.text : p.type))).toEqual(["ok", "[app context] x"]);
    expect(last[0]).toMatchObject({ cache: true });
    expect(h.flatMap((m) => m.content).filter((p) => p.type === "text" && p.cache).length).toBe(1);
  });

  test("the turns before the newest are sent the same as they were last turn", () => {
    const now = buildHistory(msgs, "[app context] 1");
    const next = buildHistory([...msgs, tutor("Certo."), learner({ text: "e agora?" })], "[app context] 2");
    const strip = (m: (typeof now)[number]) => ({ ...m, content: m.content.map(({ ...p }) => (delete (p as { cache?: boolean }).cache, p)) });
    const before = now.map(strip);
    before[before.length - 1].content.pop();
    expect(next.slice(0, now.length).map(strip)).toEqual(before);
  });

  test("only the two latest page reads go in full", () => {
    const read = (p: number) => learner({ text: `[source] page ${p} text`, hidden: true, source: { pages: [p] } });
    const h = buildHistory([learner({ text: "oi" }), tutor("lendo"), read(1), tutor("."), read(2), tutor("."), read(3)]);
    const texts = h.flatMap((m) => m.content).map((p) => (p.type === "text" ? p.text : ""));
    expect(texts.some((t) => t.includes("page 1 text"))).toBe(false);
    expect(texts.some((t) => t.includes("pages 1 were read earlier"))).toBe(true);
    expect(texts.filter((t) => /page [23] text/.test(t)).length).toBe(2);
  });

  test("consecutive learner turns merge: providers want the roles to alternate", () => {
    const h = buildHistory([learner({ text: "a" }), learner({ text: "b" })]);
    expect(h.length).toBe(1);
  });
});

const doc = (title: string, outline: { title: string; page: number; depth: number }[] = []) =>
  ({ id: title, title, pages: 100, outline }) as unknown as Doc;

describe("documents in the prompt", () => {
  test("the outline goes once, in the system prompt; each turn brings only its excerpts", () => {
    const d = doc("Cálculo Volume 1 - James Stewart", [{ title: "Derivadas", page: 120, depth: 0 }]);
    const outline = outlineContext([d]);
    expect(outline).toContain("- Derivadas (p. 120)");
    const turn = sourceContext([{ doc: d, passages: [{ page_start: 121, page_end: 122, text: "A derivada é…" } as never] }]);
    expect(turn).toContain("[pp. 121-122]\nA derivada é…");
    expect(turn).not.toContain("Derivadas (p. 120)");
  });

  test("with several, each gets its number and short name to cite", () => {
    const out = outlineContext([doc("Cálculo Volume 1 - James Stewart"), doc("Física Básica: Mecânica")]);
    expect(out).toContain('DOCUMENT 2: Física Básica: Mecânica (100 pages). Read it with "doc": 2; cite it as (Física Básica, p. N).');
    expect(outlineContext([])).toBe("");
  });
});

describe("the knowledge graph in the context", () => {
  const graph = { nodes: [idea("a", "Energia", "A energia se conserva."), idea("b", "Lei de Ohm", "V = R·I")], edges: [] };
  test("the ideas nearest the goal come first", () => {
    expect(graphContext(graph, "lei de ohm").split("\n")[0]).toBe("- b: V = R·I");
  });
  test("the plan's steps count as much as the goal", () => {
    const session = { goal: "circuitos", phase: "teach", plan: { goal: "circuitos", nodes: [{ id: "x", label: "Lei de Ohm", status: "current" }] } } as unknown as Session;
    const ctx = turnContext(session, graph);
    expect(ctx.indexOf("- b: V = R·I")).toBeLessThan(ctx.indexOf("- a: A energia"));
  });
});

describe("keepSegments", () => {
  test("while streaming, the parts already in keep their objects; only the growing one is new", () => {
    const board = '```kx-chess\n{"moves":["e4","e5"]}\n```';
    const a = keepSegments(undefined, parseSegments(`Veja:\n\n${board}\n\nAgora o`, true));
    const b = keepSegments(a, parseSegments(`Veja:\n\n${board}\n\nAgora o cavalo`, true));
    expect(b).toHaveLength(3);
    expect(b[0]).toBe(a[0]);
    expect(b[1]).toBe(a[1]);
    expect(b[2]).not.toBe(a[2]);
    expect(b[2]).toEqual({ type: "md", text: "\n\nAgora o cavalo" });
  });

  test("a part that changes type or content is replaced", () => {
    const a = keepSegments(undefined, parseSegments("Texto", true));
    const b = keepSegments(a, parseSegments('Outro\n```kx-chess\n{"moves":["d4"]}\n```', true));
    expect(b[0]).not.toBe(a[0]);
    expect(b[1].type).toBe("block");
  });
});

describe("openingText", () => {
  test("drops the opening older versions wrote around the goal, in any language", () => {
    expect(openingText('Quero praticar: integrais\n(material: "Lista 1")', "integrais")).toBe("integrais");
    expect(openingText("I want to understand: limits: an intro", "limits: an intro")).toBe("limits: an intro");
  });

  test("leaves what the learner wrote as it is", () => {
    expect(openingText("integrais", "integrais")).toBe("integrais");
    expect(openingText("Outra coisa: nada a ver", "integrais")).toBe("Outra coisa: nada a ver");
    expect(openingText("oi", "")).toBe("oi");
  });
});
