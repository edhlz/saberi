// Spaced review: the tutor turns a due proposition into one retrieval question,
// then grades the answer into an FSRS rating the learner can accept or change.
import { api, llmComplete, tutorPrefs, type Card, type Part, type TutorLang } from "../ipc";
import { shuffled, type Question } from "../tutor/protocol";
import { buildPrompt, type PromptSpec } from "../tutor/prompts";
import { note, settings } from "../store";
import { lang, t } from "../i18n";

export type Rating = 1 | 2 | 3 | 4;

/** How remembering went, in the learner's words, each in its highlighter colour (red to green). */
export const RATINGS: { r: Rating; label: string; hint: string; tone: string }[] = [
  { r: 1, label: t("Não lembrei"), hint: t("Não lembrei ou errei"), tone: "red" },
  { r: 2, label: t("Com esforço"), hint: t("Lembrei com esforço ou pela metade"), tone: "peach" },
  { r: 3, label: t("Lembrei"), hint: t("Lembrei certo"), tone: "green" },
  { r: 4, label: t("Na hora"), hint: t("Lembrei na hora, sem dúvida"), tone: "sky" },
];

/** The model used for reviews: the teacher, when one is set up. Without one, review goes on
 * as flashcards the learner rates. */
export function reviewModel() {
  const s = settings();
  return s?.teacher.model ? s.teacher : null;
}

// The tutor's question for each idea, kept on this computer: flashcards ask it again
// when no tutor is set up, instead of a plain "what do you remember?".
const ASKED = "review.q.";
export function savedQuestion(nodeId: string): string | null {
  try {
    return localStorage.getItem(ASKED + nodeId);
  } catch {
    return null;
  }
}
function saveQuestion(nodeId: string, q: string) {
  try {
    localStorage.setItem(ASKED + nodeId, q);
  } catch {}
}

/** The language reviews and mock exams are written in: the one chosen for the tutor, or the app's.
 * Never the saved idea's: learned before the app changed language, it would be asked in the old one. */
export function writtenIn(): Exclude<TutorLang, "auto"> {
  const chosen = tutorPrefs(settings()).language;
  return chosen !== "auto" ? chosen : lang === "pt" ? "pt-BR" : lang;
}

/** `maxTokens` leaves room for models that reason before answering: that counts too. */
async function complete(spec: PromptSpec, user: string, maxTokens: number, image?: string) {
  const m = reviewModel();
  if (!m) throw new Error(t("Escolha um modelo professor em Configurações."));
  const r = await llmComplete({
    provider_id: m.provider_id,
    model: m.model,
    system: buildPrompt(spec),
    messages: [{ role: "user", content: [{ type: "text", text: user }, ...imagePart(image)] }],
    max_tokens: maxTokens,
  });
  api.usageAdd(null, m.model, r.usage).catch(note("usage"));
  return r.text;
}

function imagePart(url?: string): Part[] {
  const m = url && /^data:([^;]+);base64,(.*)$/.exec(url);
  return m ? [{ type: "image", media_type: m[1], data: m[2] }] : [];
}

/** A review question: written, multiple choice (graded here, without the tutor) or on the pen canvas. */
export type ReviewQuestion = Pick<Question, "kind" | "prompt" | "options" | "answer" | "order">;

/** The KIND/QUESTION/OPTION/ANSWER form of review-ask. Anything else is a plain written question,
 * as older servers send; a choice that doesn't add up (no key, too few options) is asked as written. */
function parseReviewQuestion(text: string): ReviewQuestion {
  const kind = /^\s*KIND:\s*(OPEN|CHOICE|INK)\b/i.exec(text)?.[1]?.toUpperCase();
  const q = /QUESTION:\s*([\s\S]*?)(?=\n\s*(?:OPTION|ANSWER):|$)/i.exec(text)?.[1]?.trim();
  if (!kind || !q) return { kind: "open", prompt: text.trim() };
  if (kind === "CHOICE") {
    const options = [...text.matchAll(/^\s*OPTION:\s*(.+)$/gim)].map((m) => m[1].trim()).filter(Boolean);
    const answer = Number(/^\s*ANSWER:\s*(\d+)/im.exec(text)?.[1]) - 1;
    if (options.length >= 2 && answer >= 0 && answer < options.length) return shuffled({ kind: "choice", prompt: q, options, answer });
  }
  return { kind: kind === "INK" ? "ink" : "open", prompt: q };
}

function describe(card: Card) {
  const premises = card.premises.length ? `\nIt builds on: ${card.premises.join(" | ")}` : "";
  return `Proposition: ${card.node.statement}\nTopic: ${card.node.label}${premises}`;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Does the question carry the proposition itself: one of its formulas, or nearly
 * all of its words? Then reading it back would be the answer. */
function givesAway(question: string, statement: string): boolean {
  const q = plain(question).replace(/\s+/g, "");
  const formulas = [...statement.matchAll(/\$([^$]{3,})\$/g)].map((m) => plain(m[1]).replace(/\s+/g, ""));
  if (formulas.some((f) => q.includes(f))) return true;
  const words = new Set(plain(statement.replace(/\$[^$]*\$/g, " ")).match(/\p{L}{5,}/gu) ?? []);
  if (words.size < 4) return false;
  const seen = [...words].filter((w) => q.includes(w)).length;
  return seen / words.size >= 0.7;
}

// Plain text, not JSON: LaTeX backslashes break JSON strings.
export async function askQuestion(card: Card): Promise<ReviewQuestion> {
  const ask = async (user: string) =>
    parseReviewQuestion((await complete({ id: "review-ask", language: writtenIn() }, user, 2000)).trim().replace(/^["“]|["”]$/g, ""));
  let q = await ask(describe(card));
  // Asked once more when the question gives the answer away; the second one stands. (A choice
  // carries the idea among its options by design: only its question counts.)
  if (q.prompt && givesAway(q.prompt, card.node.statement))
    q = await ask(`${describe(card)}\n\nThis question gives the answer away, so it can't be used: ${q.prompt}\nWrite a different one that doesn't state the proposition.`).then((n) => (n.prompt ? n : q));
  if (!q.prompt) throw new Error(t("O tutor não mandou uma pergunta."));
  saveQuestion(card.node.id, q.prompt);
  return q;
}

/** A pick among the options, graded here: right is a 3 (recognising is easier than recalling,
 * so never more), wrong a 1. */
export function gradeChoice(q: ReviewQuestion, picked: number): { rating: Rating; correct: boolean } {
  const correct = picked === q.answer;
  return { rating: correct ? 3 : 1, correct };
}

export async function gradeAnswer(card: Card, question: string, answer: string, ink?: string): Promise<{ rating: Rating; feedback: string }> {
  const said = ink ? `${answer ? `${answer}\n` : ""}[handwritten work attached as an image]` : answer || "(blank)";
  const text = await complete({ id: "review-grade", language: writtenIn() }, `${describe(card)}\n\nQuestion: ${question}\n\nLearner's answer: ${said}`, 3000, ink);
  const m = /RATING:\s*([1-4])/i.exec(text);
  if (!m) throw new Error(t("A correção do tutor veio em um formato inesperado."));
  return { rating: +m[1] as Rating, feedback: text.slice(m.index + m[0].length).trim() };
}

/** "amanhã", "3 dias", "2 semanas", "4 meses", "1 ano" */
export function inDays(d: number): string {
  if (d <= 1) return t("amanhã");
  if (d < 14) return t("{d} dias", { d });
  if (d < 60) return t("{n} semanas", { n: Math.round(d / 7) });
  if (d < 365) {
    const m = Math.round(d / 30);
    return m === 1 ? t("1 mês") : t("{m} meses", { m });
  }
  const y = Math.round(d / 365);
  return y === 1 ? t("1 ano") : t("{y} anos", { y });
}
