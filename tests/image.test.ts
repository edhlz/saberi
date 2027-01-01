import { expect, test } from "bun:test";
import { parseImage, readChoice } from "../src/blocks/image/parse";

test("a picture's query is a few plain words", () => {
  expect(parseImage({ query: "  human   heart diagram ", title: "O coração" })).toEqual({ query: "human heart diagram", title: "O coração", note: undefined });
  // The site's search operators don't get through.
  expect(parseImage({ query: "insource:/x/ -cat dog" })?.query).toBe("insource x cat dog");
  expect(parseImage({ query: "Saint-Exupéry's plane" })?.query).toBe("Saint-Exupéry's plane");
  for (const bad of [null, {}, { query: "" }, { query: "?!" }, { query: 3 }, { query: "a ".repeat(60) }]) expect(parseImage(bad)).toBeNull();
});

test("the model's choice is one of the pictures, or other words to search for", () => {
  expect(readChoice("PICK: 3", 6)).toEqual({ pick: 2 });
  expect(readChoice("Let me see.\nPICK: **1**", 6)).toEqual({ pick: 0 });
  expect(readChoice("SEARCH: Doric column capital: diagram", 6)).toEqual({ search: "Doric column capital diagram" });
  for (const bad of ["PICK: 7", "PICK: 0", "SEARCH: ", "none", ""]) expect(readChoice(bad, 6)).toBeNull();
});
