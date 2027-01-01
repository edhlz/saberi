// Markdown + KaTeX. Model output is untrusted, so everything is sanitised before
// it reaches the DOM (the webview can call the backend).
import DOMPurify from "dompurify";
import { Marked, type TokenizerAndRendererExtension } from "marked";
import { createSignal } from "solid-js";
import { t } from "./i18n";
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

// Code the tutor shows, in the palette's colours: strings green, numbers sky, keywords lilac,
// true/false/None peach, calls sun, comments faint. Words only, no parser: enough to read a
// snippet by, and nothing for the app to carry.
const words = (s: string) => new Set(s.split(" "));
const KEYWORDS = words(
  "if else elif for while do return def function fn func class import from export as in is not and or let const var val new del try except catch finally raise throw throws with yield await async lambda match when case break continue pass switch default struct enum impl trait pub use mod mut ref type interface extends implements package namespace using template typename public private protected static final abstract override void int float double char bool boolean long short unsigned signed string global nonlocal assert goto sizeof typeof instanceof defer go chan range select then fi done esac echo local unless until foreach",
);
const SQL = words(
  "select from where and or not in is as join left right inner outer full cross on group by order having limit offset insert into values update set delete create alter drop table view index primary foreign key references unique default check constraint distinct union all case when then else end exists between like asc desc with int integer varchar text date boolean decimal",
);
const LITERALS = words("True False None null NULL true false undefined nil nullptr NaN self this");
const PLAIN = /^(text|txt|plain|plaintext|output|console)$/i;
/** How a language is written over its block, when its fence's tag isn't its name. */
const NAMES: Record<string, string> = {
  py: "Python", python: "Python", js: "JavaScript", javascript: "JavaScript", jsx: "JSX", ts: "TypeScript", typescript: "TypeScript", tsx: "TSX",
  c: "C", cpp: "C++", "c++": "C++", cs: "C#", csharp: "C#", java: "Java", kt: "Kotlin", kotlin: "Kotlin", swift: "Swift", go: "Go", rs: "Rust", rust: "Rust",
  rb: "Ruby", ruby: "Ruby", php: "PHP", r: "R", lua: "Lua", hs: "Haskell", haskell: "Haskell", sql: "SQL", html: "HTML", xml: "XML", css: "CSS", json: "JSON",
  yaml: "YAML", yml: "YAML", toml: "TOML", sh: "Shell", bash: "Bash", shell: "Shell", zsh: "Shell", md: "Markdown", markdown: "Markdown",
};

function paint(code: string, lang: string) {
  if (PLAIN.test(lang)) return escape(code);
  // A comment is # in Python and the shells (where // divides), // and /* */ elsewhere.
  const hash = !lang || /^(py|python|sh|bash|shell|zsh|r|rb|ruby|ya?ml|toml|ini)$/i.test(lang);
  const dash = /^(sql|lua|hs|haskell)$/i.test(lang);
  const markup = /^(html|xml|svg)$/i.test(lang);
  const sql = /^sql$/i.test(lang);
  const rust = /^(rs|rust)$/i.test(lang);
  const comment = markup ? String.raw`<!--[\s\S]*?-->` : hash ? String.raw`#[^\n]*` : dash ? String.raw`--[^\n]*` : String.raw`\/\/[^\n]*|\/\*[\s\S]*?\*\/`;
  // In markup, a quote in the text is only a quote; an attribute's follows an equals sign.
  const string = markup
    ? String.raw`(?<==)"[^"]*"|(?<==)'[^']*'`
    : String.raw`"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|` + "`(?:\\\\.|[^`\\\\])*`";
  // Rust: a quote is one character ('a'), or a lifetime (&'a str) that never closes.
  const quoted = rust ? String.raw`"(?:\\[\s\S]|[^"\\])*"|'(?:\\[^'\n]+|\\'|[^'\\\n])'` : string;
  // And a macro's call carries its mark: println!(…), vec![…].
  const macro = rust ? String.raw`(?:!(?=\s?[(\[{]))?` : "";
  const re = new RegExp(String.raw`(${comment})|(${quoted})|(\b\d[\d_]*(?:\.\d+)?\b)|([\p{L}_][\p{L}\p{N}_]*${macro})`, "gu");
  const kind = (word: string, from: number, to: number) => {
    // In markup only the tags' names, not every word of the text.
    if (markup) return /<\/?$/.test(code.slice(Math.max(0, from - 2), from)) ? "tk-k" : "";
    if (word.endsWith("!")) return "tk-f";
    if (LITERALS.has(word)) return "tk-l";
    // After a dot or :: it's a member's name (String::from, map.delete), but .await and .class.
    const member = (sql ? /(?<!\.)\.$/ : /(?:(?<!\.)\.|::)$/).test(code.slice(Math.max(0, from - 2), from));
    if (member && word !== "await" && word !== "class") return code[to] === "(" ? "tk-f" : "";
    if (sql ? SQL.has(word.toLowerCase()) : KEYWORDS.has(word)) return "tk-k";
    return code[to] === "(" ? "tk-f" : "";
  };
  let out = "";
  let at = 0;
  for (const m of code.matchAll(re)) {
    const end = m.index + m[0].length;
    const cls = m[1] ? "tk-c" : m[2] ? "tk-s" : m[3] ? "tk-n" : kind(m[4], m.index, end);
    out += escape(code.slice(at, m.index)) + (cls ? `<span class="${cls}">${escape(m[0])}</span>` : escape(m[0]));
    at = end;
  }
  return out + escape(code.slice(at));
}

md.use({
  renderer: {
    code({ text, lang }: { text: string; lang?: string }) {
      const l = (lang ?? "").trim().split(/\s/)[0];
      const name = PLAIN.test(l) ? t("texto") : l ? (NAMES[l.toLowerCase()] ?? l) : t("código");
      // The button works from Markdown (components/Message.tsx).
      return `<div class="code-box"><div class="code-head"><span>${escape(name)}</span><button type="button" class="code-copy">${escape(t("Copiar"))}</button></div><pre><code>${paint(text, l)}</code></pre></div>\n`;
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
