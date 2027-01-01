// Subject names as text: tidying what a model or the learner calls a subject, and reading the
// list of a sorted library. Nothing here touches the app, so it runs in the tests as it is
// (subjects.ts wires it in).

import type { UiLang } from "../i18n";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The usual subjects in the app's three languages, with other names each goes by. A tutor teaching
 * in English calls "Física" Physics, whatever it's told: here both are the same subject. */
const SAME: (Record<UiLang, string> & { also?: string[] })[] = [
  { pt: "Matemática", en: "Mathematics", es: "Matemáticas", also: ["Math", "Maths"] },
  { pt: "Física", en: "Physics", es: "Física" },
  { pt: "Química", en: "Chemistry", es: "Química" },
  { pt: "Biologia", en: "Biology", es: "Biología" },
  { pt: "História", en: "History", es: "Historia" },
  { pt: "Geografia", en: "Geography", es: "Geografía" },
  { pt: "Filosofia", en: "Philosophy", es: "Filosofía" },
  { pt: "Sociologia", en: "Sociology", es: "Sociología" },
  { pt: "Psicologia", en: "Psychology", es: "Psicología" },
  { pt: "Português", en: "Portuguese", es: "Portugués" },
  { pt: "Inglês", en: "English", es: "Inglés" },
  { pt: "Espanhol", en: "Spanish", es: "Español" },
  { pt: "Literatura", en: "Literature", es: "Literatura" },
  { pt: "Artes", en: "Art", es: "Arte", also: ["Arts"] },
  { pt: "Música", en: "Music", es: "Música" },
  { pt: "Cálculo", en: "Calculus", es: "Cálculo" },
  { pt: "Álgebra", en: "Algebra", es: "Álgebra" },
  { pt: "Álgebra Linear", en: "Linear Algebra", es: "Álgebra Lineal" },
  { pt: "Geometria", en: "Geometry", es: "Geometría" },
  { pt: "Estatística", en: "Statistics", es: "Estadística" },
  { pt: "Programação", en: "Programming", es: "Programación" },
  { pt: "Ciência da Computação", en: "Computer Science", es: "Ciencias de la Computación" },
  { pt: "Economia", en: "Economics", es: "Economía" },
  { pt: "Direito", en: "Law", es: "Derecho" },
  { pt: "Anatomia", en: "Anatomy", es: "Anatomía" },
  { pt: "Fisiologia", en: "Physiology", es: "Fisiología" },
  { pt: "Astronomia", en: "Astronomy", es: "Astronomía" },
];

/** What a name means, whichever language it's in, and how `lang` writes it. The number of a course
 * in parts (Calculus II) stays, and keeps the parts apart. */
function meaning(name: string, lang: UiLang): { key: string; name: string } {
  const [, base, part = ""] = name.match(/^(.*?)(\s+(?:[IVX]+|\d+))?$/)!;
  const i = SAME.findIndex((s) => [s.pt, s.en, s.es, ...(s.also ?? [])].some((n) => fold(n) === fold(base)));
  return i < 0 ? { key: fold(name), name } : { key: i + fold(part), name: SAME[i][lang] + part };
}

/** A subject's name ready to file under, in the app's language: the spelling already in use when
 * `known` has the subject, in any language. null when there is no name in it. */
export function subjectName(raw: unknown, known: string[], lang: UiLang): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/\s+/g, " ").replace(/^["'*\s]+|["'*.\s]+$/g, "");
  if (!name || name.length > 40 || !/\p{L}/u.test(name)) return null;
  const means = meaning(name, lang);
  const used = known.filter((k) => meaning(k, lang).key === means.key);
  return used.find((k) => fold(k) === fold(means.name)) ?? used[0] ?? means.name[0].toLocaleUpperCase() + means.name.slice(1);
}

/** A model's "N: Subject" lines: item number (from 1) to its subject. "?" leaves it out, and a
 * name first seen in one line keeps its spelling in the next. */
export function parseSorted(text: string, count: number, known: string[], lang: UiLang): Map<number, string> {
  const out = new Map<number, string>();
  const names = [...known];
  for (const m of text.matchAll(/^\s*(\d+)\s*[:.)]\s*(.+)$/gm)) {
    const n = Number(m[1]);
    const name = subjectName(m[2], names, lang);
    if (n < 1 || n > count || !name) continue;
    if (!names.includes(name)) names.push(name);
    out.set(n, name);
  }
  return out;
}
