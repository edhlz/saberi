import { describe, expect, test } from "bun:test";
import katex from "katex";
import { mathTail, withTail } from "../src/lib/mathTail";

const draw = (s: string) => katex.renderToString(s, { throwOnError: false, output: "html" });
const text = (html: string) => html.replace(/<[^>]+>/g, "");
const opens = (html: string) => (html.match(/<span/g) ?? []).length;
const closes = (html: string) => (html.match(/<\/span>/g) ?? []).length;

describe("mathTail", () => {
  test("takes the closing punctuation and nothing of the next words", () => {
    expect(mathTail(". Já a derivada")).toBe(".");
    expect(mathTail('"), dá')).toBe('"),');
    expect(mathTail(" e mais")).toBe("");
    expect(mathTail("?")).toBe("?");
  });
  test("a word that goes on after the formula stays with it", () => {
    expect(mathTail("-ésimo termo")).toBe("-ésimo");
    expect(mathTail("-5")).toBe("");
  });
  test("leaves Markdown that follows alone", () => {
    expect(mathTail("**, e")).toBe("");
    expect(mathTail("![figura](x)")).toBe("");
  });
});

describe("withTail", () => {
  test("keeps the tail with the last box only, so a long formula still wraps", () => {
    const html = withTail(draw("y = 25x^2"), ",");
    const [before, end] = html.split('<span class="math-end">');
    expect(before).toContain('class="katex-base"');
    expect(end.match(/class="katex-base"/g)).toHaveLength(1);
    expect(end.endsWith("</span></span>,</span>")).toBe(true);
    expect(text(html)).toBe(`${text(draw("y = 25x^2"))},`);
  });
  test("the HTML stays balanced, fractions and matrices too", () => {
    for (const f of ["50x", "\\frac{du}{dx}", "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}", "\\color{red}{x}", "\\sqrt{x}"]) {
      const html = withTail(draw(f), ".");
      expect(opens(html)).toBe(closes(html));
      expect(html).toContain('class="math-end"');
    }
  });
  test("no tail, or no formula drawn: as it was", () => {
    expect(withTail(draw("x"), "")).toBe(draw("x"));
    expect(withTail('<span class="math-pending">x</span>', ".")).toBe('<span class="math-pending">x</span>.');
  });
});
