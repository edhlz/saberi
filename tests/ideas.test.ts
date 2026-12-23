import { describe, expect, test } from "bun:test";
import { ALIKE, alike, findIdeas, pairKey, settleLearned, twins } from "../src/lib/study/ideas";
import { idea } from "./helpers";

const ohm = idea("lei-de-ohm", "Lei de Ohm", "A tensão num resistor é o produto da resistência pela corrente: V = R·I.");
const ohm2 = idea("primeira-lei-ohm", "Primeira lei de Ohm", "Num resistor ôhmico, V = R·I: a tensão é proporcional à corrente.");
const cinetica = idea("energia-cinetica", "Energia cinética", "A energia cinética de um corpo é mv²/2.");
const potencial = idea("energia-potencial", "Energia potencial gravitacional", "A energia potencial gravitacional perto da Terra é mgh.");
const seno = idea("derivada-seno", "Derivada do seno", "A derivada de sin(x) é cos(x).");
const cosseno = idea("derivada-cosseno", "Derivada do cosseno", "A derivada de cos(x) é -sin(x).");

describe("alike", () => {
  test("one idea named twice scores high, two ideas low", () => {
    expect(alike(ohm, ohm2)).toBeGreaterThanOrEqual(ALIKE);
    expect(alike(cinetica, potencial)).toBeLessThan(ALIKE);
  });

  test("is the same both ways round", () => {
    expect(alike(ohm, ohm2)).toBe(alike(ohm2, ohm));
  });
});

describe("twins", () => {
  test("offers the pair recorded twice, and not once it was said to be different", () => {
    const nodes = [ohm, cinetica, ohm2, potencial];
    expect(twins(nodes).map((p) => pairKey(p.a.id, p.b.id))).toEqual([pairKey(ohm.id, ohm2.id)]);
    expect(twins(nodes, new Set([pairKey(ohm2.id, ohm.id)]))).toEqual([]);
  });
});

describe("findIdeas", () => {
  const nodes = [potencial, cinetica, ohm, seno];
  test("ignores accents and case, names that start with the query first", () => {
    expect(findIdeas(nodes, "ENERGIA").map((n) => n.id)).toEqual(["energia-cinetica", "energia-potencial"]);
    expect(findIdeas(nodes, "cinetica").map((n) => n.id)).toEqual(["energia-cinetica"]);
  });
  test("every word must be somewhere in the name or the statement", () => {
    expect(findIdeas(nodes, "terra energia").map((n) => n.id)).toEqual(["energia-potencial"]);
    expect(findIdeas(nodes, "   ")).toEqual([]);
  });
});

describe("settleLearned", () => {
  const graph = [ohm, cinetica, seno];

  test("an idea the graph holds under the same name goes in as that one, the learner's wording kept", () => {
    const again = { id: "lei-ohm", label: "lei de ohm", statement: "Num resistor, a tensão é a resistência vezes a corrente: V = R·I.", premises: [] };
    expect(settleLearned([again], graph)).toEqual([{ ...again, id: ohm.id, label: ohm.label, statement: ohm.statement }]);
  });

  test("plurals and small words don't make another name", () => {
    const again = { id: "energias-cineticas", label: "Energias cinéticas", statement: "A energia cinética de um corpo de massa m é mv²/2." };
    expect(settleLearned([again], graph)[0].id).toBe(cinetica.id);
  });

  test("one symbol apart is another idea, however alike the words", () => {
    expect(alike(seno, cosseno)).toBeGreaterThanOrEqual(ALIKE);
    expect(settleLearned([cosseno], graph)).toEqual([cosseno]);
  });

  test("an idea only alike stays new: the pairs to merge offer it to the learner", () => {
    expect(settleLearned([ohm2], graph)).toEqual([ohm2]);
  });

  test("premises follow the idea they turned out to be, without pointing at themselves", () => {
    const again = { id: "lei-ohm", label: "Lei de Ohm", statement: ohm.statement, premises: ["energia-cinetica"] };
    const next = { id: "potencia", label: "Potência elétrica", statement: "P = V·I.", premises: ["lei-ohm"] };
    const out = settleLearned([again, next], graph);
    expect(out.map((n) => [n.id, n.premises])).toEqual([
      [ohm.id, ["energia-cinetica"]],
      ["potencia", [ohm.id]],
    ]);
  });

  test("an id the graph already has is left alone", () => {
    const same = { ...ohm, statement: "V = R·I, reescrito." };
    expect(settleLearned([same], graph)).toEqual([same]);
  });
});
