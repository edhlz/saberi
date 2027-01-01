// Mock exams (simulados): multiple-choice questions on the ideas already in the knowledge graph,
// answered against the clock with no help. The ideas missed come back for review the next day,
// and every exam is kept for the progress screen.
import { api, llmComplete, tutorPrefs, type Card, type ExamItem, type GraphNode } from "../ipc";
import { agreed, parseCheck, parseExam } from "./examSheet";
import { reviewModel, writtenIn } from "./review";
import { graph, note, sessions, settings } from "../store";
import { t } from "../i18n";

export { clock, scored } from "./examSheet";

/** Questions written per call: several calls run at once, so a long exam is ready sooner. */
const BATCH = 5;
export const SIZES = [10, 20, 30] as const;
/** Minutes per question; 0 for no limit. */
export const PACES = [0, 1, 2, 3] as const;
/** Fewer ideas than this make an exam of the same few questions. */
export const MIN_IDEAS = 3;

/** The ideas an exam on `subject` draws from (null: all of them). A session's subject counts for
 * every idea it taught first. */
export function ideasFor(subject: string | null): GraphNode[] {
  const nodes = graph().nodes;
  if (subject === null) return nodes;
  const ids = new Set(sessions().filter((s) => s.subject === subject).map((s) => s.id));
  return nodes.filter((n) => n.session_id && ids.has(n.session_id));
}

/** `n` ideas to ask about: the weakest first, then the rest at random, each once while there are
 * enough; with few ideas some come back, in other questions. */
export async function pickIdeas(pool: GraphNode[], n: number): Promise<GraphNode[]> {
  const cards: Card[] = await api.reviewsDue(Date.now() + 10 * 365 * 86_400_000, 1000).catch(() => []);
  const recall = new Map(cards.map((c) => [c.node.id, c.recall - 0.1 * c.lapses]));
  const shuffledPool = [...pool].sort(() => Math.random() - 0.5);
  // Half by weakness, half at random: the exam covers the subject, not only what's slipping.
  const weak = [...shuffledPool].sort((a, b) => (recall.get(a.id) ?? 1) - (recall.get(b.id) ?? 1)).slice(0, Math.ceil(n / 2));
  const rest = shuffledPool.filter((x) => !weak.includes(x));
  const picked = [...weak, ...rest].slice(0, n);
  while (picked.length < n && pool.length) picked.push(shuffledPool[picked.length % shuffledPool.length]);
  return picked.sort(() => Math.random() - 0.5);
}

const STYLE: Partial<Record<string, string>> = {
  enem: "in the style of the ENEM: a short context (a situation, a piece of data, a quote) before the question, and five options",
  concurso: "in the style of Brazilian public-service exams (concursos, banca CESPE/FGV/FCC): direct, precise wording, and five options",
  faculdade: "in the style of a university course exam, with four options",
  escola: "in the style of a school test, with four options",
};

const LANG: Record<string, string> = {
  "pt-BR": "Brazilian Portuguese",
  "pt-PT": "European Portuguese",
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
};

function system(): string {
  const prefs = tutorPrefs(settings());
  const style = STYLE[prefs.area] ?? "with four options";
  return `You write the questions of a timed mock exam, ${style}. Each question checks one proposition the learner was taught; it is answered with no help and graded automatically.
- One question per proposition given, in the same order, about that proposition's idea applied to a case: never a restatement of the proposition, and never with its answer in the stem.
- Exactly one option is correct. Every wrong option is a mistake a learner would really make (a misconception, a sign slip, a step skipped). Options alike in length and wording; no "all of the above"; never refer to positions.
- Solve each question yourself before writing ANSWER. Math in $...$.
- WHY: one or two sentences on why the right option is right and the tempting wrong one isn't, addressed to the learner.
- Write in ${LANG[writtenIn()]}, whatever language the propositions are in.
Output exactly this for each question, separated by a line with ---, nothing before or after:
ID: <the proposition's id>
QUESTION: <the stem>
OPTION: <option>   (one line each)
ANSWER: <the correct option's number, from 1>
WHY: <explanation>`;
}

const CHECK = `You check the answer key of a multiple-choice exam. Solve each question on your own, carefully, as a strict examiner would.
Reply with one line per question and nothing else: "N: K", where N is the question's number and K the number of the one correct option (from 1). Write "N: ?" when no option is correct, or more than one is, or the question can't be answered as written.`;

async function batch(nodes: GraphNode[]): Promise<ExamItem[]> {
  const m = reviewModel();
  if (!m) throw new Error(t("Escolha um modelo professor em Configurações."));
  const user = nodes.map((n, i) => `${i + 1}. id: ${n.id}\n   proposition: ${n.statement}`).join("\n");
  const r = await llmComplete({
    provider_id: m.provider_id,
    model: m.model,
    system: system(),
    messages: [{ role: "user", content: [{ type: "text", text: `Propositions:\n${user}` }] }],
    max_tokens: 1200 * nodes.length + 2000,
  });
  api.usageAdd(null, m.model, r.usage).catch(note("usage"));
  const items = parseExam(r.text, nodes);
  if (!items.length) return items;
  // The questions alone, without the key or the explanations: a small call next to writing them.
  const asked = items.map((q, i) => `${i + 1}. ${q.prompt}\n${q.options.map((o, k) => `   ${k + 1}) ${o}`).join("\n")}`).join("\n\n");
  try {
    const c = await llmComplete({
      provider_id: m.provider_id,
      model: m.model,
      system: CHECK,
      messages: [{ role: "user", content: [{ type: "text", text: asked }] }],
      // Models that reason first spend part of it before the answers.
      max_tokens: 600 * items.length + 2000,
    });
    api.usageAdd(null, m.model, c.usage).catch(note("usage"));
    return agreed(items, parseCheck(c.text));
  } catch (e) {
    // The check failing doesn't take the questions with it: they were solved once when written.
    console.warn("exam check", e);
    return items;
  }
}

/** Writes the exam's questions, a few at a time in parallel; `onReady` counts them as they come. */
export async function writeExam(nodes: GraphNode[], onReady: (n: number) => void): Promise<ExamItem[]> {
  const groups: GraphNode[][] = [];
  for (let i = 0; i < nodes.length; i += BATCH) groups.push(nodes.slice(i, i + BATCH));
  let ready = 0;
  const results = await Promise.allSettled(
    groups.map((g) =>
      batch(g).then((items) => {
        onReady((ready += items.length));
        return items;
      }),
    ),
  );
  const items = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!items.length) {
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    throw failed?.reason instanceof Error ? failed.reason : new Error(t("O tutor não mandou as questões."));
  }
  return items;
}
