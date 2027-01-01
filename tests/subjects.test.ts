import { describe, expect, test } from "bun:test";
import { parseSorted, subjectName } from "../src/lib/study/subjectNames";

describe("subjectName", () => {
  test("keeps the spelling already in use, whatever the case or accents", () => {
    expect(subjectName("quimica", ["Química"], "pt")).toBe("Química");
    expect(subjectName(' "cálculo I." ', [], "pt")).toBe("Cálculo I");
  });

  test("refuses what isn't a name", () => {
    for (const raw of ["?", "", "  ", 3, null, "a".repeat(41)]) expect(subjectName(raw, [], "pt")).toBeNull();
  });
});

describe("parseSorted", () => {
  test("reads the lines, leaves out '?' and numbers it wasn't given", () => {
    expect([...parseSorted("Aqui:\n1: Química\n2: ?\n3) quimica\n4. Física\n9: História", 4, [], "pt")]).toEqual([
      [1, "Química"],
      [3, "Química"],
      [4, "Física"],
    ]);
  });
});

test("the same subject in another language is the one in use", () => {
  expect(subjectName("Physics", ["Biologia", "Física"], "pt")).toBe("Física");
  // Both already there: the one in the app's language.
  expect(subjectName("Physics", ["Physics", "Física"], "pt")).toBe("Física");
  // Only the other language's in use: that one stays.
  expect(subjectName("Física", ["Physics"], "pt")).toBe("Physics");
  expect(subjectName("Calculus II", ["Cálculo I"], "pt")).toBe("Cálculo II");
  expect(subjectName("math", [], "es")).toBe("Matemáticas");
  expect(subjectName("Organic Chemistry", ["Química"], "pt")).toBe("Organic Chemistry");
});
