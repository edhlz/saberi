import { describe, expect, test } from "bun:test";
import { parseSorted, subjectName } from "../src/lib/study/subjectNames";

describe("subjectName", () => {
  test("keeps the spelling already in use, whatever the case or accents", () => {
    expect(subjectName("quimica", ["Química"])).toBe("Química");
    expect(subjectName(' "cálculo I." ', [])).toBe("Cálculo I");
  });

  test("refuses what isn't a name", () => {
    for (const raw of ["?", "", "  ", 3, null, "a".repeat(41)]) expect(subjectName(raw, [])).toBeNull();
  });
});

describe("parseSorted", () => {
  test("reads the lines, leaves out '?' and numbers it wasn't given", () => {
    expect([...parseSorted("Aqui:\n1: Química\n2: ?\n3) quimica\n4. Física\n9: História", 4, [])]).toEqual([
      [1, "Química"],
      [3, "Química"],
      [4, "Física"],
    ]);
  });
});
