// Looking after the knowledge graph: finding an idea by what it says, and the ideas recorded
// twice (the tutor named the same thing differently in two sessions), to merge them.
import type { GraphNode } from "../ipc";

/** Two ideas at least this alike are offered as one recorded twice. */
export const ALIKE = 0.65;
type Idea = Pick<GraphNode, "id" | "label" | "statement">;

/** Words that say nothing of the idea, in the languages the tutor writes. */
const STOP = new Set(
  (
    "que para com uma por como mais dos das nos nas num numa seu sua seus suas ele ela eles elas isso esse essa este esta " +
    "quando onde entre sobre sem sao ser tem pelo pela pelos pelas ao aos the and for with from that this are its into " +
    "las los del una con por para como mas sus que entre sin"
  ).split(" "),
);

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** The words that carry meaning, cut to their first letters so "derivada" meets "derivadas". */
function words(s: string): Set<string> {
  return new Set(
    plain(s)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map((w) => w.slice(0, 6)),
  );
}

/** Letter triples of a short name: "regra da cadeia" and "regras da cadeia" stay close. */
function triples(s: string): Set<string> {
  const t = ` ${plain(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= t.length; i++) out.add(t.slice(i, i + 3));
  return out;
}

function dice(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return (2 * both) / (a.size + b.size);
}

interface Shape {
  key: string;
  name: Set<string>;
  nameWords: Set<string>;
  says: Set<string>;
}
const shapes = new Map<string, Shape>();
function shape(n: Idea): Shape {
  const key = `${n.label}\n${n.statement}`;
  const had = shapes.get(n.id);
  if (had?.key === key) return had;
  const s = { key, name: triples(n.label), nameWords: words(n.label), says: words(n.statement) };
  shapes.set(n.id, s);
  return s;
}

/** How much of the shorter set is in the longer: "Lei de Ohm" is all in "Primeira lei de Ohm". */
function within(a: Set<string>, b: Set<string>): number {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  if (!small.size) return 0;
  let both = 0;
  for (const x of small) if (big.has(x)) both++;
  // A one-word name is in many others ("Energia"): it counts for less.
  return (both / small.size) * (small.size > 1 ? 1 : 0.7);
}

/** How alike two ideas are, 0 to 1: their names, and the words of what they state. */
export function alike(a: Idea, b: Idea): number {
  const x = shape(a);
  const y = shape(b);
  const name = Math.max(within(x.nameWords, y.nameWords), dice(x.name, y.name));
  return 0.55 * name + 0.45 * dice(x.says, y.says);
}

/** The ideas most like `n`, the closest first. */
export function likeIdea(n: GraphNode, nodes: GraphNode[], min = 0, max = 6): { node: GraphNode; score: number }[] {
  return nodes
    .filter((m) => m.id !== n.id)
    .map((m) => ({ node: m, score: alike(n, m) }))
    .filter((x) => x.score >= min)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}

/** Pairs that look like one idea recorded twice, the likeliest first; `skip` holds "a|b" keys
 * the learner said are different. */
export function twins(nodes: GraphNode[], skip: Set<string> = new Set()): { a: GraphNode; b: GraphNode; score: number }[] {
  const out: { a: GraphNode; b: GraphNode; score: number }[] = [];
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      const score = alike(nodes[i], nodes[j]);
      if (score >= ALIKE && !skip.has(pairKey(nodes[i].id, nodes[j].id))) out.push({ a: nodes[i], b: nodes[j], score });
    }
  return out.sort((x, y) => y.score - x.score);
}

/** The same key whichever way round the pair is. */
export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Ideas whose name or statement has every word of `query`; names that start with it first. */
export function findIdeas(nodes: GraphNode[], query: string, max = 8): GraphNode[] {
  const q = plain(query).trim();
  if (!q) return [];
  const terms = q.split(/\s+/);
  const rank = (n: GraphNode) => {
    const name = plain(n.label);
    const all = `${name}\n${plain(n.statement)}`;
    if (!terms.every((t) => all.includes(t))) return -1;
    return name.startsWith(q) ? 3 : name.includes(q) ? 2 : terms.every((t) => name.includes(t)) ? 1 : 0;
  };
  return nodes
    .map((n) => ({ n, r: rank(n) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => b.r - a.r || a.n.label.localeCompare(b.n.label))
    .slice(0, max)
    .map((x) => x.n);
}

/** A name as a set of words, whatever the accents, plurals, small words and order:
 * "Regras da cadeia" and "Regra da Cadeia" are one name; "Derivada do seno" and "Derivada do
 * cosseno" are two. */
function nameKey(label: string): string {
  return [
    ...new Set(
      plain(label)
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w && !STOP.has(w) && !["de", "da", "do", "a", "o", "e", "of", "the"].includes(w))
        .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)),
    ),
  ]
    .sort()
    .join(" ");
}

/** The ideas a tutor turn records, each matched to the graph: one the graph already holds under
 * another id (the same name, and a statement alike) is recorded as that one, its name and
 * statement kept, since the learner may have edited them; the premises follow. Only the same
 * name counts here: in a formula one symbol makes another idea ("Derivada do seno", "Derivada
 * do cosseno"), and a wrong match would hide one. Ideas only alike are offered among the pairs
 * to merge instead. */
export function settleLearned<T extends Idea & { premises?: string[] }>(learned: T[], known: Idea[]): T[] {
  const ids = new Set(known.map((n) => n.id));
  const moved = new Map<string, string>();
  for (const n of learned) {
    if (ids.has(n.id)) continue;
    const key = nameKey(n.label);
    const same = key && known.find((m) => nameKey(m.label) === key && alike(n, m) >= ALIKE);
    if (same) moved.set(n.id, same.id);
  }
  if (!moved.size) return learned;
  const out = new Map<string, T>();
  for (const n of learned) {
    const to = moved.get(n.id);
    const was = to ? known.find((m) => m.id === to)! : null;
    const premises = [...new Set((n.premises ?? []).map((p) => moved.get(p) ?? p))].filter((p) => p !== (to ?? n.id));
    const settled = { ...n, ...(was ? { id: was.id, label: was.label, statement: was.statement } : {}), premises };
    // Two of this turn's ideas that turned out the same: one record, the premises of both.
    const had = out.get(settled.id);
    out.set(settled.id, had ? { ...had, premises: [...new Set([...(had.premises ?? []), ...premises])] } : settled);
  }
  return [...out.values()];
}
