// The app's translations, checked against its code: every t("…") and tx("…") in src/ is a
// Portuguese text and its key (src/lib/i18n.ts), as is every said("…") in src/lib/heard.ts (what the
// server and the desktop side say), and src/lib/lang/en.ts and es.ts give each one in that language.
//   bun scripts/i18n.ts            lists what each language is missing or no longer uses
//   bun scripts/i18n.ts --missing  prints the missing keys as JSON, to translate
//   bun scripts/i18n.ts --check    the same list, failing if anything is missing (for CI)
// Placeholders ({name}) must be the same in a translation as in its key; mismatches are listed too.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { en } from "../src/lib/lang/en";
import { es } from "../src/lib/lang/es";

const SRC = join(import.meta.dir, "..", "src");
// t("…"), the literal possibly on the next line. Only plain double-quoted strings: a key has to be
// readable here, so t() is never given a variable or a template.
const CALL = /\b(?:t|tx|said)\(\s*("(?:[^"\\\n]|\\.)*")/g;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "lang" ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const keys = new Set<string>();
for (const file of files(SRC)) {
  for (const m of readFileSync(file, "utf8").matchAll(CALL)) keys.add(JSON.parse(m[1]));
}

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
const DICTS = { en, es };
const report = Object.entries(DICTS).map(([lang, dict]) => ({
  lang,
  missing: [...keys].filter((k) => !(k in dict)),
  unused: Object.keys(dict).filter((k) => !keys.has(k)),
  placeholders: Object.entries(dict).filter(([k, v]) => keys.has(k) && holes(k) !== holes(v)).map(([k]) => k),
}));

const arg = process.argv[2];
if (arg === "--missing") {
  console.log(JSON.stringify([...new Set(report.flatMap((r) => r.missing))], null, 2));
} else {
  console.log(`${keys.size} texts in t() calls.`);
  for (const r of report) {
    console.log(`${r.lang}: ${r.missing.length} missing, ${r.unused.length} unused, ${r.placeholders.length} with other placeholders`);
    for (const k of r.placeholders) console.log(`  placeholders differ: ${JSON.stringify(k)}`);
    if (arg !== "--check") for (const k of r.unused) console.log(`  unused: ${JSON.stringify(k)}`);
  }
  if (arg === "--check" && report.some((r) => r.missing.length || r.placeholders.length)) process.exit(1);
}
