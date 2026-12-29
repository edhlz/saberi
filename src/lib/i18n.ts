// The app's language: Portuguese, English or Spanish. The Portuguese text is written in the code,
// wrapped in t("…"), and is itself the key: lang/en.ts and lang/es.ts map each one to its translation, and
// anything missing shows in Portuguese. `bun scripts/i18n.ts` lists what's missing.
//
// What the desktop side says to the learner arrives in Portuguese too; heard() shows it in the
// app's language (lib/heard.ts lists those messages).
//
// The language is fixed for a run of the app: changing it reloads, so text built when a module
// loads (tables, menus) is in the right language too.
//
import { HEARD } from "./heard";
import { en } from "./lang/en";
import { es } from "./lang/es";

export type UiLang = "pt" | "en" | "es";
/** The languages the app can be shown in. */
export const UI_LANGS: { id: UiLang; name: string }[] = [
  { id: "pt", name: "Português" },
  { id: "en", name: "English" },
  { id: "es", name: "Español" },
];

const KEY = "ui.lang";

function stored(): UiLang | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "pt" || v === "en" || v === "es" ? v : null;
  } catch {
    return null;
  }
}

/** The system's language on a first visit: the first one it lists that the app has. English when
 * it has none of them, since it's the one most people elsewhere can read. */
function fromBrowser(): UiLang {
  const listed = typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language ?? ""];
  for (const l of listed) {
    const id = UI_LANGS.find((u) => u.id === l.slice(0, 2).toLowerCase())?.id;
    if (id) return id;
  }
  return "en";
}

export const lang: UiLang = (() => {
  const l = stored() ?? fromBrowser();
  try {
    localStorage.setItem(KEY, l);
  } catch {}
  return l;
})();

/** For Intl and toLocale*: dates and numbers read as in this language. */
export const locale = { pt: "pt-BR", en: "en-US", es: "es" }[lang];
// Screen readers, spell check and hyphenation read the page in it too.
if (typeof document !== "undefined") document.documentElement.lang = locale;

const DICT: Record<string, string> | null = lang === "en" ? en : lang === "es" ? es : null;

/**
 * The text in the app's language. `pt` is the Portuguese, which is also the key; `{name}` in it
 * is filled from `vars`. The same placeholders stay in the translations.
 */
export function t(pt: string, vars?: Record<string, string | number | null | undefined>): string {
  const s = DICT?.[pt] ?? pt;
  return vars ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k] ?? "") : all)) : s;
}

/**
 * t() for a sentence with elements inside (links, buttons): each `{name}` comes back as
 * `parts[name]`, in the order this language puts them, between the pieces of text.
 */
export function tx<T>(pt: string, parts: Record<string, T>): (string | T)[] {
  const s = DICT?.[pt] ?? pt;
  return s
    .split(/\{(\w+)\}/g)
    .map((piece, i) => (i % 2 ? (parts[piece] ?? `{${piece}}`) : piece))
    .filter((piece) => piece !== "");
}

// Each message with {placeholders} that can arrive, as a pattern that reads the values back.
const PATTERNS = DICT
  ? HEARD.filter((m) => m.includes("{")).map((m) => {
      const names: string[] = [];
      const source = m
        .split(/\{(\w+)\}/g)
        .map((piece, i) => (i % 2 ? (names.push(piece), "(.+?)") : piece.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
        .join("");
      return { key: m, names, re: new RegExp(`^${source}$`, "s") };
    })
  : [];

// What each translated message was when it arrived: checks on it read the Portuguese (original).
const arrived = new Map<string, string>();

/** A message the desktop side wrote in Portuguese, in the app's language. */
export function heard(message: string): string {
  if (!DICT) return message;
  let shown = DICT[message];
  if (!shown) {
    for (const p of PATTERNS) {
      const m = p.re.exec(message);
      if (m) {
        shown = t(p.key, Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]])));
        break;
      }
    }
  }
  if (!shown || shown === message) return message;
  arrived.set(shown, message);
  return shown;
}

/** The Portuguese a message arrived in, for code that looks inside it ("Configurações"). */
export const original = (message: string) => arrived.get(message) ?? message;

/** Changes the language and reloads into it. */
export function setLang(l: UiLang) {
  try {
    localStorage.setItem(KEY, l);
  } catch {}
  location.reload();
}
