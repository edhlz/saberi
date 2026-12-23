// The site's words. One language for now, Portuguese (pt.ts); the components read them through
// useI18n(), so another language can come back as a second dictionary without touching them.
import { pt, type Copy } from "./pt";

export type { Copy };

export interface I18n {
  t: Copy;
  /** The home page's address, for in-page links: `${home}/#perguntas`. */
  home: string;
}

const SITE: I18n = { t: pt, home: "" };

/** The page's words. */
export const useI18n = (): I18n => SITE;
