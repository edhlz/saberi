import { describe, expect, test } from "bun:test";
import { modelName, newestFirst, picks } from "../src/lib/tutor/models";

const PLAN = ["claude-opus-4-8", "claude-opus-5-6", "claude-sonnet-5", "claude-sonnet-5-6", "claude-haiku-4-5-20251001", "claude-haiku-5-5", "claude-fable-5-2", "claude-opus-5"];

describe("picks", () => {
  test("the newest of each family, from the lightest to the most careful", () => {
    expect(picks(PLAN)).toEqual([
      { id: "claude-haiku-5-5", role: "fast" },
      { id: "claude-sonnet-5-6", role: "balanced" },
      { id: "claude-opus-5-6", role: "careful" },
    ]);
  });
  test("a family the plan doesn't have is left out; names it doesn't know give none", () => {
    expect(picks(["claude-opus-5", "gpt-x"]).map((p) => p.id)).toEqual(["claude-opus-5"]);
    expect(picks(["llama3", "outro"])).toEqual([]);
  });
});

test("newestFirst reads versions as numbers: a date isn't one, and 5 comes before 5.10", () => {
  expect(newestFirst(["claude-haiku-4-5-20251001", "claude-opus-5", "claude-opus-5-10", "claude-opus-5-6"])).toEqual([
    "claude-opus-5-10",
    "claude-opus-5-6",
    "claude-opus-5",
    "claude-haiku-4-5-20251001",
  ]);
  expect(modelName("claude-haiku-4-5-20251001")).toBe("Haiku 4.5");
});
