// The site's words, by the language in the address: English at /, Portuguese at /pt-br and
// Spanish at /es. The components read them through useI18n(). Going from one language to another
// loads the page anew (data-sveltekit-reload on the links), so words read once stay right.
// A first visit to / goes to the browser's language: the script in app.html, which has its own
// list of the addresses.
import { page } from "$app/state";
import { en } from "./en";
import { es } from "./es";
import { pt, type Copy } from "./pt";

export type { Copy };

export interface Lang {
  /** The first part of the address; empty for the default. */
  path: "" | "pt-br" | "es";
  /** For <html lang>, hreflang and the like. */
  tag: string;
  og: string;
  /** Its own name, and the short one in the bar. */
  name: string;
  short: string;
  /** The share image, in static/. */
  image: string;
  t: Copy;
}

export const LANGS: Lang[] = [
  { path: "", tag: "en", og: "en_US", name: "English", short: "EN", image: "/og-en.png", t: en },
  { path: "pt-br", tag: "pt-BR", og: "pt_BR", name: "Português", short: "PT", image: "/og-pt.png", t: pt },
  { path: "es", tag: "es", og: "es_ES", name: "Español", short: "ES", image: "/og-es.png", t: es },
];

/** The language of an address: "/es" and "/es/anything" are Spanish; what isn't known, English. */
export function langOf(pathname: string): Lang {
  const first = pathname.split("/")[1]?.toLowerCase();
  return LANGS.find((l) => l.path && l.path === first) ?? LANGS[0];
}

export const homeOf = (l: Lang) => `/${l.path}`;

export interface I18n {
  t: Copy;
  lang: Lang;
  /** The home page's address, for in-page links: `${home}#faq`. */
  home: string;
}

/** The page's words. Called while a component is being set up. */
export function useI18n(): I18n {
  const lang = langOf(page.url.pathname);
  return { t: lang.t, lang, home: homeOf(lang) };
}
