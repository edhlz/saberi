import type { ParamMatcher } from "@sveltejs/kit";

/** The languages with an address of their own; English is the one without (lib/i18n/index.ts). */
export const match: ParamMatcher = (param) => param === "pt-br" || param === "es";
