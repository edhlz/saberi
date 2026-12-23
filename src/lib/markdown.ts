// Markdown + KaTeX. Model output is untrusted, so everything is sanitised before
// it reaches the DOM (the webview can call the backend).
import DOMPurify from "dompurify";
import { Marked, type TokenizerAndRendererExtension } from "marked";
import { createSignal } from "solid-js";
import { mathTail, withTail } from "./mathTail";

// KaTeX is most of the app's script: it loads after start-up, or at the first
// formula, and whatever was rendered meanwhile renders again with it.
let katex: typeof import("katex").default | null = null;
let loading: Promise<void> | null = null;
const [mathReady, setMathReady] = createSignal(false);

export function loadMath() {
  return (loading ??= Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([k]) => {
    katex = k.default;
    setMathReady(true);
  }));
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function tex(src: string, displayMode: boolean) {
  if (!katex) {
    loadMath();
    return `<span class="math-pending">${escape(src)}</span>`;
  }
  return katex.renderToString(src, { displayMode, throwOnError: false, output: "html" });
}

function earliest(src: string, needles: string[]) {
  let best = -1;
  for (const n of needles) {
    const i = src.indexOf(n);
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  return best < 0 ? undefined : best;
}

const blockMath: TokenizerAndRendererExtension = {
  name: "blockMath",
  level: "block",
  start: (src) => earliest(src, ["$$", "\\["]),
  tokenizer(src) {
    const m = /^\$\$([\s\S]+?)\$\$/.exec(src) ?? /^\\\[([\s\S]+?)\\\]/.exec(src);
    if (m) return { type: "blockMath", raw: m[0], text: m[1].trim() };
  },
  renderer: (t) => `<div class="math-block">${tex(t.text, true)}</div>`,
};

const inlineMath: TokenizerAndRendererExtension = {
  name: "inlineMath",
  level: "inline",
  start: (src) => earliest(src, ["$", "\\("]),
  tokenizer(src) {
    const m =
      /^\$\$([^$]+?)\$\$/.exec(src) ??
      /^\$(?!\s)((?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d)/.exec(src) ??
      /^\\\(([\s\S]+?)\\\)/.exec(src);
    if (!m) return;
    const tail = mathTail(src.slice(m[0].length));
    return { type: "inlineMath", raw: m[0] + tail, text: m[1], tail };
  },
  renderer: (t) => withTail(tex(t.text, false), escape(t.tail)),
};

const md = new Marked({ gfm: true, breaks: true, extensions: [blockMath, inlineMath] } as any);

// Code the tutor shows, in the palette's colours: strings mint, numbers sky, keywords lilac,
// true/false/None peach, comments faint. Words only, no parser: enough to read a snippet by.
const KEYWORDS = new Set(
  "if else elif for while do return def function fn class import from export as in is not and or let const var new try except catch finally raise throw with yield await async lambda match case break continue pass switch default struct enum impl pub use mod type interface extends public private static void".split(" "),
);
const LITERALS = new Set("True False None null true false undefined nil".split(" "));
const PLAIN = /^(text|txt|plain|output|console)$/i;

function paint(code: string, lang: string) {
  if (PLAIN.test(lang)) return escape(code);
  // A comment is # in Python and the shells (where // divides), // and /* */ elsewhere.
  const hash = !lang || /^(py|python|sh|bash|shell|zsh|r|rb|ruby|ya?ml|toml|ini)$/i.test(lang);
  const dash = /^(sql|lua|hs|haskell)$/i.test(lang);
  const comment = hash ? String.raw`#[^\n]*` : dash ? String.raw`--[^\n]*` : String.raw`\/\/[^\n]*|\/\*[\s\S]*?\*\/`;
  const re = new RegExp(
    String.raw`(${comment})|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|` + "`(?:\\\\.|[^`\\\\])*`" + String.raw`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)`,
    "g",
  );
  let out = "";
  let at = 0;
  for (const m of code.matchAll(re)) {
    const cls = m[1] ? "tk-c" : m[2] ? "tk-s" : m[3] ? "tk-n" : KEYWORDS.has(m[4]) ? "tk-k" : LITERALS.has(m[4]) ? "tk-l" : "";
    out += escape(code.slice(at, m.index)) + (cls ? `<span class="${cls}">${escape(m[0])}</span>` : escape(m[0]));
    at = m.index! + m[0].length;
  }
  return out + escape(code.slice(at));
}

md.use({
  renderer: {
    code({ text, lang }: { text: string; lang?: string }) {
      const l = (lang ?? "").trim().split(/\s/)[0];
      return `<pre><code${l ? ` class="language-${escape(l)}"` : ""}>${paint(text, l)}</code></pre>\n`;
    },
  },
} as any);

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
  // An image from an address would tell that address what's on the screen (a document can ask the
  // model to write one with the conversation in its URL). The CSP blocks it too; it isn't kept.
  if (node.tagName === "IMG" && !/^(data|blob):/i.test(node.getAttribute("src") ?? "")) node.remove();
});

/** Inside a memo, it renders again once KaTeX has loaded. */
export function renderMarkdown(src: string): string {
  mathReady();
  return DOMPurify.sanitize(md.parse(src, { async: false }) as string);
}

/** For HTML changed after renderMarkdown (the citation buttons, Message.tsx): cleaned again, so a
 * change made by text replacement can't leave anything the first pass took out. */
export const sanitize = (html: string) => DOMPurify.sanitize(html);
