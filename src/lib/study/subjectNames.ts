// Subject names as text: tidying what a model or the learner calls a subject, and reading the
// list of a sorted library. Nothing here touches the app, so it runs in the tests as it is
// (subjects.ts wires it in).

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A subject's name ready to file under: the spelling already in use when it is one of `known`.
 * null when there is no name in it. */
export function subjectName(raw: unknown, known: string[]): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").replace(/^["'*\s]+|["'*.\s]+$/g, "");
  if (!name || name.length > 40 || !/\p{L}/u.test(name)) return null;
  return known.find((k) => fold(k) === fold(name)) ?? name[0].toLocaleUpperCase() + name.slice(1);
}

/** A model's "N: Subject" lines: item number (from 1) to its subject. "?" leaves it out, and a
 * name first seen in one line keeps its spelling in the next. */
export function parseSorted(text: string, count: number, known: string[]): Map<number, string> {
  const out = new Map<number, string>();
  const names = [...known];
  for (const m of text.matchAll(/^\s*(\d+)\s*[:.)]\s*(.+)$/gm)) {
    const n = Number(m[1]);
    const name = subjectName(m[2], names);
    if (n < 1 || n > count || !name) continue;
    if (!names.includes(name)) names.push(name);
    out.set(n, name);
  }
  return out;
}
