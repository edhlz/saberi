// Writes THIRD-PARTY.txt: what the app ships that other people made, with their licenses.
// The installers carry it (bundle.resources in src-tauri/tauri.conf.json).
//   bun scripts/licenses.ts           writes the file
//   bun scripts/licenses.ts --check   fails when it doesn't match the lockfiles
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const OUT = "THIRD-PARTY.txt";
/** License files, whatever the case and suffix: LICENSE, LICENSE-MIT, COPYING, NOTICE.txt… */
const FILE = /^(licen[cs]e|copying|copyright|notice|unlicense|ofl)([-_.].*)?$/i;
const CODE = /\.(rs|js|ts|mjs|json|toml|py|go|c|h|html|sh|spdx)$/i;
/** How deep to look inside a package: whisper.cpp's license is inside whisper-rs-sys. */
const DEPTH = 4;

type Pkg = { name: string; version: string; license: string; url: string; authors: string[]; dir: string };

/** npm packages the interface uses, theirs included; the build tools stay out. */
function npm(): Pkg[] {
  const found = new Map<string, Pkg>();
  const visit = (name: string, from: string) => {
    let base = from;
    while (!existsSync(join(base, "node_modules", name, "package.json"))) {
      if (base === ".") throw new Error(`${name} não está em node_modules: rode bun install`);
      base = dirname(base);
    }
    const dir = join(base, "node_modules", name);
    if (found.has(dir)) return;
    const p = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const url = typeof p.repository === "string" ? p.repository : (p.repository?.url ?? p.homepage ?? "");
    const author = typeof p.author === "string" ? p.author : p.author?.name;
    found.set(dir, { name, version: p.version, license: p.license ?? "?", url, authors: author ? [author] : [], dir });
    for (const d of Object.keys(p.dependencies ?? {})) visit(d, dir);
  };
  for (const d of Object.keys(JSON.parse(readFileSync("package.json", "utf8")).dependencies)) visit(d, ".");
  return [...found.values()];
}

/** Crates linked into the app on any system; the ones only used to build or test stay out. */
function crates(): Pkg[] {
  const run = Bun.spawnSync(["cargo", "metadata", "--format-version", "1", "--locked"], { cwd: "src-tauri", stderr: "pipe" });
  if (!run.success) throw new Error(run.stderr.toString());
  const meta = JSON.parse(run.stdout.toString());
  const nodes = new Map<string, any>(meta.resolve.nodes.map((n: any) => [n.id, n]));
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k: any) => k.kind === null)) visit(d.pkg);
  };
  visit(meta.resolve.root);
  return meta.packages
    .filter((p: any) => seen.has(p.id) && p.id !== meta.resolve.root)
    .map((p: any) => ({
      name: p.name, version: p.version, license: p.license ?? "?", url: p.repository ?? p.homepage ?? "",
      authors: p.authors, dir: dirname(p.manifest_path),
    }));
}

function licenseFiles(dir: string, depth = DEPTH): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return depth > 0 && e.name !== "node_modules" ? licenseFiles(path, depth - 1) : [];
    return e.isFile() && FILE.test(e.name) && !CODE.test(e.name) ? [path] : [];
  });
}

/** For the packages that declare MIT and forget its text; the other texts they name are in the file already. */
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

const clean = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "");
const label = (p: Pkg) => `${p.name} ${p.version}`;
const byName = (a: Pkg, b: Pkg) => (label(a) < label(b) ? -1 : 1);

function build() {
  const groups: [string, Pkg[]][] = [["Interface (npm)", npm().sort(byName)], ["Programa (Rust)", crates().sort(byName)]];
  const texts = new Map<string, { text: string; from: string[] }>();
  const bare: Pkg[] = [];
  for (const [, list] of groups)
    for (const p of list) {
      const files = licenseFiles(p.dir).sort();
      if (!files.length) bare.push(p);
      for (const f of files) {
        const text = clean(readFileSync(f, "utf8"));
        if (!text) continue;
        const key = text.replace(/\s+/g, " ").toLowerCase();
        const entry = texts.get(key) ?? { text, from: [] };
        entry.from.push(`${label(p)} (${relative(p.dir, f)})`);
        texts.set(key, entry);
      }
    }
  const rule = "=".repeat(80);
  const out = [
    "Saberi é software livre sob a AGPL-3.0-or-later (arquivo LICENSE).",
    "Ele inclui o trabalho de outras pessoas, listado aqui com as licenças de cada um.",
    "",
    "Saberi is free software under the AGPL-3.0-or-later (see LICENSE).",
    "It includes the work of other people, listed here with their licenses.",
    "",
    "Gerado por scripts/licenses.ts: não edite à mão.",
  ];
  for (const [title, list] of groups) {
    out.push("", rule, `${title}: ${list.length}`, rule, "");
    for (const p of list) out.push(`${label(p)} | ${p.license}${p.url ? ` | ${p.url.replace(/^git\+/, "")}` : ""}`);
  }
  if (bare.length) {
    out.push("", rule, "Sem arquivo de licença no pacote: vale a licença declarada / as declared", rule, "");
    for (const p of bare) out.push(`${label(p)} | ${p.license} | ${p.authors.join(", ") || "autores no repositório"}`);
    out.push("", "MIT License", "", MIT);
  }
  for (const { text, from } of texts.values()) out.push("", rule, ...from, rule, "", text);
  return { text: out.join("\n") + "\n", groups, bare, texts };
}

const { text, groups, bare, texts } = build();
if (process.argv.includes("--check")) {
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== text) {
    console.error(`${OUT} não bate com as dependências: rode bun scripts/licenses.ts`);
    process.exit(1);
  }
  console.log(`${OUT} em dia.`);
} else {
  writeFileSync(OUT, text);
  console.log(`${OUT}: ${groups.map(([t, l]) => `${t} ${l.length}`).join(", ")}; ${texts.size} textos; ${bare.length} sem arquivo; ${Math.round(text.length / 1024)} KB`);
  for (const p of bare) console.log(`  sem arquivo: ${label(p)} | ${p.license}`);
}
