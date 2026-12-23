// Labels on the diagrams and molecules: plain text in the SVG with a little markup the tutor
// can write for chemistry and the sciences, "H_2O", "SO_4^{2-}", "Na^+", "x^2". The $…$ of math
// is dropped and a few LaTeX commands become their symbols; everything else is text.

export type Run = { s: string; k: "n" | "sub" | "sup" };

const SYMBOLS: Record<string, string> = {
  to: "→",
  rightarrow: "→",
  leftarrow: "←",
  leftrightarrow: "↔",
  rightleftharpoons: "⇌",
  Delta: "Δ",
  delta: "δ",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  lambda: "λ",
  mu: "μ",
  pi: "π",
  theta: "θ",
  omega: "ω",
  Omega: "Ω",
  cdot: "·",
  times: "×",
  pm: "±",
  degree: "°",
  circ: "°",
  ce: "",
  text: "",
  mathrm: "",
};

/** The text with the $ and LaTeX commands resolved, before sub/superscripts are read. */
function clean(src: string): string {
  return src
    .replace(/\$/g, "")
    .replace(/\\([a-zA-Z]+)/g, (_, name: string) => (Object.hasOwn(SYMBOLS, name) ? SYMBOLS[name] : name))
    .replace(/\\/g, "");
}

/** The label as runs of normal, subscript and superscript text. */
export function runs(src: string): Run[] {
  const s = clean(src);
  const out: Run[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ s: buf, k: "n" });
    buf = "";
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if ((c === "_" || c === "^") && i + 1 < s.length) {
      let body: string;
      if (s[i + 1] === "{") {
        const end = s.indexOf("}", i + 2);
        if (end < 0) {
          buf += c;
          continue;
        }
        body = s.slice(i + 2, end);
        i = end;
      } else {
        // One character, or a run of digits, or a charge like "2+" or "-".
        const m = /^(\d+[+-]?|[+-]|.)/.exec(s.slice(i + 1))!;
        body = m[0];
        i += body.length;
      }
      flush();
      out.push({ s: body, k: c === "_" ? "sub" : "sup" });
    } else if (c !== "{" && c !== "}") buf += c;
  }
  flush();
  return out;
}

/** The label's width in characters of the normal font: sub and superscripts are smaller. */
export const visible = (src: string) => runs(src).reduce((n, r) => n + r.s.length * (r.k === "n" ? 1 : 0.72), 0);

/** The label as plain text, for an aria-label. */
export const flat = (src: string) => runs(src).map((r) => r.s).join("");

/** Splits a label into lines of about `max` visible characters, at spaces. */
export function wrap(src: string, max: number): string[] {
  const lines: string[] = [];
  for (const para of src.split(/\n|\\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && visible(next) > max) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [""];
}
