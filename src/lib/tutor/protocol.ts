// The agent protocol. The tutor talks in Markdown and emits fenced `kx-*` blocks
// that the app parses. Plain fenced JSON works on every provider, including local
// models without tool calling, which is why we use it instead of tool calls.
import type { AssistantBody, Card, ChatMessage, Doc, Graph, Message, Part, Passage, Phase, Plan, Session, UserBody } from "../ipc";

export interface Question {
  /** "photo": done outside the app (in a program, on paper, in a lab) and answered with a photo or screenshot. */
  kind: "choice" | "open" | "ink" | "photo";
  prompt: string;
  options?: string[];
  answer?: number;
  /** About the learner (experience, preference): no option is wrong. */
  survey?: boolean;
  /** The options as the tutor wrote them, by shown position: `order[shown]` is the tutor's index. */
  order?: number[];
  /** The idea (proposition id) the question checks, so the app can count the answers per idea. */
  node?: string;
}

export interface LearnedNode {
  id: string;
  label: string;
  statement: string;
  premises?: string[];
  /** How firmly it was learned, 2 to 4: the first review's rating, so when it first comes back. */
  grade?: number;
}

export type Segment =
  | { type: "md"; text: string }
  | { type: "question"; question: Question }
  | { type: "plan"; plan: Plan }
  | { type: "learned"; nodes: LearnedNode[] }
  | { type: "phase"; phase: Phase }
  /** The tutor's verdict on the answer just given, when the app can't mark it (open, ink, photo). */
  | { type: "grade"; correct: boolean }
  /** Any other kx-* block: a feature in src/blocks, which reads `json` itself (blocks/index.ts). */
  | { type: "block"; tag: string; json: unknown }
  /** `doc` is the document's number in the app context (1 when there's one). */
  | { type: "read"; pages: number[]; doc: number };

const BLOCK = /```(kx-[a-z]+)[^\n]*\n([\s\S]*?)```/g;

/** Questions about the learner themself have no wrong option, whatever the model sent. */
const SELF_REPORT =
  // Word edges by letters, not \b: to \b an accented letter isn't part of a word, so "você" never ended one.
  /(?<!\p{L})(voc[êe]|seu|sua|you|your)(?!\p{L})[^?]*(?<!\p{L})(sabe|conhece|experi[êe]ncia|familiaridade|n[íi]vel|confort|estudou|j[áa] viu|know|experience|familiar|comfortable)/iu;

/**
 * Splits assistant text into Markdown and protocol blocks. A block that is still
 * streaming in is hidden until its closing fence arrives.
 */
export function parseSegments(text: string, streaming = false): Segment[] {
  // Models sometimes mangle the fence of a read request: no opening fence, or
  // tool-call syntax like `<invoke:kx-read`. A message that holds nothing but
  // `{"pages":[...]}` and such wrapping is still a read.
  if (!streaming) {
    const m = /\{\s*(?:"doc"\s*:\s*\d+\s*,\s*)?"pages"\s*:\s*\[[\d,\s]*\]\s*(?:,\s*"doc"\s*:\s*\d+\s*)?\}/.exec(text);
    const wrapping = m && text.replace(m[0], "").replace(/```|kx-read|invoke|antml|function_calls|parameter|[<>:\/"=\s]/g, "");
    if (m && !wrapping) {
      const seg = toSegment("kx-read", m[0]);
      if (seg) return [seg];
    }
  }
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(BLOCK)) {
    const before = text.slice(last, m.index);
    if (before.trim()) out.push({ type: "md", text: before });
    last = m.index! + m[0].length;
    const seg = toSegment(m[1], m[2]);
    if (seg) out.push(seg);
  }
  let tail = text.slice(last);
  if (streaming) {
    const open = tail.indexOf("```kx-");
    if (open >= 0) tail = tail.slice(0, open);
  }
  if (tail.trim()) out.push({ type: "md", text: tail });
  // The question is what the learner answers next: keep it last even when the
  // model sends a plan or learned block after it.
  const q = out.findIndex((s) => s.type === "question");
  if (q >= 0 && q < out.length - 1 && out.slice(q + 1).every((s) => s.type !== "md")) out.push(...out.splice(q, 1));
  return out;
}

/** The segments parsed again (each streaming delta), with the ones that haven't changed kept as
 * the objects they were, position by position, so what's drawn from them isn't drawn again. */
export function keepSegments(prev: Segment[] | undefined, next: Segment[]): Segment[] {
  if (!prev) return next;
  return next.map((s, i) => (prev[i] && sameSegment(prev[i], s) ? prev[i] : s));
}

function sameSegment(a: Segment, b: Segment) {
  if (a.type !== b.type) return false;
  if (a.type === "md") return a.text === (b as typeof a).text;
  return JSON.stringify(a) === JSON.stringify(b);
}

function toSegment(tag: string, raw: string): Segment | null {
  let v: any;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  switch (tag) {
    case "kx-question":
      if (typeof v?.prompt !== "string") return null;
      return {
        type: "question",
        question: shuffled({
          kind: v.kind === "choice" || v.kind === "ink" || v.kind === "photo" ? v.kind : "open",
          prompt: v.prompt,
          options: Array.isArray(v.options) ? v.options.map(String) : undefined,
          answer: Number.isInteger(v.answer) && !SELF_REPORT.test(v.prompt) ? v.answer : undefined,
          survey: v.survey === true || SELF_REPORT.test(v.prompt),
          ...(typeof v.node === "string" && slug(v.node) ? { node: slug(v.node) } : {}),
        }),
      };
    case "kx-plan":
      if (!Array.isArray(v?.nodes)) return null;
      return { type: "plan", plan: { goal: String(v.goal ?? ""), nodes: v.nodes.filter((n: any) => n?.id) } };
    case "kx-learned":
      if (!Array.isArray(v?.nodes)) return null;
      return {
        type: "learned",
        nodes: v.nodes.filter((n: any) => n?.id && n?.statement).map((n: any) => ({
          id: slug(String(n.id)),
          label: String(n.label ?? n.id),
          statement: String(n.statement),
          premises: Array.isArray(n.premises) ? n.premises.map((p: any) => slug(String(p))) : [],
          ...([2, 3, 4].includes(n.grade) ? { grade: n.grade } : {}),
        })),
      };
    case "kx-grade":
      return typeof v?.correct === "boolean" ? { type: "grade", correct: v.correct } : null;
    case "kx-phase":
      return ["probe", "plan", "teach", "practice", "done"].includes(v?.phase) ? { type: "phase", phase: v.phase } : null;
    case "kx-read": {
      const pages = (Array.isArray(v?.pages) ? v.pages : []).map(Number).filter((n: number) => Number.isInteger(n) && n > 0);
      const doc = Number(v?.doc);
      return pages.length
        ? { type: "read", pages: [...new Set<number>(pages)].sort((a, b) => a - b).slice(0, MAX_READ), doc: Number.isInteger(doc) && doc > 0 ? doc : 1 }
        : null;
    }
    default:
      return { type: "block", tag, json: v };
  }
}

/** Options that point at other options or at their order stay where the tutor put them. */
const ORDERED = /anteriores|acima|abaixo|above|below|all of|none of|todas|nenhuma|\b[A-E]\s+e\s+[A-E]\b/i;

/**
 * Models put the right option in the same few places and make it the most careful one,
 * so a graded question's options are shuffled. The order comes from the question itself:
 * the same message shows the same order every time it is opened.
 */
export function shuffled(q: Question): Question {
  const opts = q.options;
  if (q.kind !== "choice" || !opts || opts.length < 3 || q.answer === undefined || q.answer < 0 || q.answer >= opts.length) return q;
  // Scales and number answers read in order.
  if (opts.some((o) => ORDERED.test(o)) || opts.every((o) => /^[\s$\d.,+\-−/^()%πe]+$/.test(o))) return q;
  let seed = 2166136261;
  for (const ch of q.prompt + "\u0000" + opts.join("\u0000")) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const rand = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) ^ Math.imul(seed ^ (seed >>> 13), 3266489909)) >>> 0) / 4294967296;
  const order = opts.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { ...q, options: order.map((i) => opts[i]), answer: order.indexOf(q.answer), order };
}

/** Pages the tutor may read in one request. */
export const MAX_READ = 6;

export function slug(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function lastQuestion(text: string): Question | null {
  const segs = parseSegments(text);
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    if (s.type === "question") return s.question;
  }
  return null;
}

/** Characters of "about you" sent to the tutor. */
export const ABOUT_MAX = 600;

/** A session's first message as the learner wrote it. Up to 0.1.8 the app saved it as
 * "I want to practice: <goal>", in the app's language, with a "(material: …)" line. */
export function openingText(text: string, goal: string): string {
  const said = text.replace(/\n\(material: [^\n]*\)$/, "");
  return goal && /^[^:\n]{1,24}: $/.test(said.slice(0, -goal.length)) && said.endsWith(goal) ? goal : text;
}

/** Tokens for a cheap relevance score between the goal and graph nodes. */
export function tokens(s: string): Set<string> {
  return new Set(s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((t) => t.length > 2));
}

/** Picks the graph nodes most relevant to the goal so the prompt stays small. */
export function graphContext(graph: Graph, goal: string, limit = 80): string {
  if (!graph.nodes.length) return "(empty: this is the learner's first session)";
  const g = tokens(goal);
  const scored = graph.nodes.map((n) => {
    let s = 0;
    for (const t of tokens(`${n.label} ${n.statement}`)) if (g.has(t)) s++;
    return { n, s };
  });
  scored.sort((a, b) => b.s - a.s || (b.n.created_at ?? 0) - (a.n.created_at ?? 0));
  return scored
    .slice(0, limit)
    .map(({ n }) => `- ${n.id}: ${n.statement}`)
    .join("\n");
}

/** For practice: the ideas spaced review says are slipping, the ones near the goal first, then
 * by how likely they are to be forgotten now (each lapse counts as a little more risk). */
export function weakContext(cards: Card[], goal: string, limit = 12): string {
  const g = tokens(goal);
  const weak = cards
    .map((c) => {
      let near = 0;
      for (const t of tokens(`${c.node.label} ${c.node.statement}`)) if (g.has(t)) near++;
      return { c, near, risk: 1 - c.recall + 0.15 * c.lapses };
    })
    .filter(({ c }) => c.recall < 0.85 || c.lapses > 0)
    .sort((a, b) => Number(b.near > 0) - Number(a.near > 0) || b.risk - a.risk);
  if (!weak.length) return "";
  return weak
    .slice(0, limit)
    .map(({ c }) => `- ${c.node.id}: ${c.node.statement} (recall now ${Math.round(c.recall * 100)}%, forgotten ${c.lapses}x)`)
    .join("\n");
}

/** The short name the tutor cites a document by when a session studies several: "(Name, p. 4)".
 * The first words of its title, made distinct from the others' by a number. */
function citeNames(docs: Pick<Doc, "title">[]): string[] {
  const names: string[] = [];
  for (const d of docs) {
    // The title before a subtitle or an author: "Cálculo Volume 1 - James Stewart" is "Cálculo Volume 1".
    const head = d.title.replace(/\.pdf$/i, "").split(/\s[-–—|]\s|:\s/)[0];
    const words = head.replace(/[(),]/g, " ").split(/\s+/).filter(Boolean);
    let name = "";
    for (const w of words) {
      if (name && (name + " " + w).length > 28) break;
      name = name ? `${name} ${w}` : w;
    }
    name ||= "PDF";
    names.push(names.includes(name) ? `${name} ${names.length + 1}` : name);
  }
  return names;
}

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Which document a citation's name points at (its index), or -1 when none clearly. */
export function citedDoc(name: string, docs: Pick<Doc, "title">[]): number {
  const n = fold(name);
  if (!n) return -1;
  const names = citeNames(docs).map(fold);
  const exact = names.indexOf(n);
  if (exact >= 0) return exact;
  // Models shorten or lengthen the name: a title that holds it, or a name it holds.
  const loose = docs.findIndex((d, i) => fold(d.title).includes(n) || n.includes(names[i]));
  return loose;
}

const pagesOf = (p: Passage) => (p.page_start === p.page_end ? `p. ${p.page_start}` : `pp. ${p.page_start}-${p.page_end}`);

/** The session's documents as they stand all session: their names, how to read and cite them,
 * and their outlines. It changes only when a document is added, so it goes with the system
 * prompt, which the provider keeps cached, instead of being sent anew every turn. */
export function outlineContext(docs: Doc[]): string {
  if (!docs.length) return "";
  const names = citeNames(docs);
  const many = docs.length > 1;
  // The outlines share the room one had.
  const lines = Math.max(40, Math.floor(200 / docs.length));
  const part = (doc: Doc, i: number) => {
    const outline = doc.outline.length
      ? doc.outline
          .slice(0, lines)
          .map((o) => `${"  ".repeat(o.depth)}- ${o.title} (p. ${o.page})`)
          .join("\n")
      : "(the PDF has no outline; read early pages to find the table of contents)";
    const head = many
      ? `DOCUMENT ${i + 1}: ${doc.title} (${doc.pages} pages). Read it with "doc": ${i + 1}; cite it as (${names[i]}, p. N).`
      : `Title: ${doc.title} (${doc.pages} pages)`;
    return `${head}\n\nOUTLINE\n${outline}`;
  };
  return many
    ? `SOURCE DOCUMENTS (${docs.length}, studied together)\n\n${docs.map(part).join("\n\n=====\n\n")}`
    : `SOURCE DOCUMENT\n${part(docs[0], 0)}`;
}

/** The excerpts retrieved for this turn from each document (their outlines are in the system prompt). */
export function sourceContext(found: { doc: Doc; passages: Passage[] }[]): string {
  const many = found.length > 1;
  const part = ({ passages }: (typeof found)[number], i: number) => {
    const excerpts = passages.length ? passages.map((p) => `[${pagesOf(p)}]\n${p.text}`).join("\n\n---\n\n") : "(no excerpt matched this turn)";
    return many ? `DOCUMENT ${i + 1}\n${excerpts}` : excerpts;
  };
  return `RELEVANT EXCERPTS (retrieved for this turn)\n${found.map(part).join("\n\n=====\n\n")}`;
}

/** What changes every turn, appended to the latest learner turn. */
export function turnContext(
  session: Session,
  graph: Graph,
  source?: string,
  weak?: string,
  evidence?: string,
  extra: { calibration?: string; sections?: string[] } = {},
): string {
  return [
    "[app context]",
    `LEARNER GOAL\n${session.goal}`,
    `CURRENT PHASE\n${session.phase}`,
    session.plan ? `CURRENT PLAN\n${JSON.stringify(session.plan)}` : "",
    // The ideas nearest the goal and the plan's steps: those the tutor is about to teach or
    // record, so an idea already there is seen and its id reused.
    `KNOWLEDGE GRAPH (propositions the learner has already been taught)\n${graphContext(graph, [session.goal, ...(session.plan?.nodes ?? []).map((n) => n.label)].join(" "))}`,
    weak ? `WEAK IDEAS (from spaced review: most likely to be forgotten now, those near the goal first)\n${weak}` : "",
    ...(extra.sections ?? []),
    extra.calibration ? `CALIBRATION (their stated confidence against how often they were right, across sessions)\n${extra.calibration}` : "",
    evidence ?? "",
    source ?? "",
    "[end of app context]",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------- history ----------

function dataUrlPart(url: string): Part | null {
  const m = /^data:([^;]+);base64,(.*)$/.exec(url);
  return m ? { type: "image", media_type: m[1], data: m[2] } : null;
}

/** What each quick button under the tutor's message asks for (UserBody.ask). Each ends back where
 * the lesson was, so a pending question is asked again rather than dropped. */
const BACK = "Then go back to where we were: if you had asked a question, ask it again (or an easier one first).";
const ASKS: Record<NonNullable<UserBody["ask"]>, string> = {
  lost: `I didn't understand your last message. Find what was hard in it and come at it from a different angle (a concrete example, a picture, a simpler case), not the same explanation in other words. ${BACK}`,
  example: `Show me another example of this same idea, a new concrete case worked through. ${BACK}`,
  simpler: `Explain that more simply: everyday words, smaller steps, one familiar example, no new terms. ${BACK}`,
  why: `Why is that so? Show the reason behind your last step, built on what I already understand, not just the rule. ${BACK}`,
};

function userTurnText(b: UserBody): string {
  if (b.source) return b.text;
  const lines: string[] = [];
  if (b.choice) {
    // The tutor's own numbering, whatever order the options were shown in, and the text to be sure.
    const theirs = (i: number) => (b.choice!.order?.[i] ?? i) + 1;
    lines.push(`[answer] option ${theirs(b.choice.index)}${b.choice.text ? `: ${b.choice.text}` : ""}`);
    if (b.choice.correct === null && b.choice.survey) lines.push("[self-report] not graded");
    else if (b.choice.correct === null)
      lines.push("[not auto-graded] your question had no answer key: tell the learner whether this option is right, with a kx-grade, before going on");
    else
      lines.push(`[auto-graded] ${b.choice.correct ? "correct" : `incorrect (correct is option ${theirs(b.choice.correctIndex ?? 0)})`}`);
  }
  if (b.ask) lines.push(`[asks] ${ASKS[b.ask]}`);
  if (b.quote) {
    lines.push(`[about this passage of your messages] "${b.quote}"`);
    if (!b.text.trim()) lines.push(`Explain this passage: what it means and why it holds. ${BACK}`);
  }
  if (b.page) lines.push(`[about p. ${b.page}] asked while looking at this page of the document; its text follows.`);
  if (b.text.trim()) lines.push(b.choice ? `[comment] ${b.text}` : b.text);
  if (b.confidence !== undefined) lines.push(`[confidence] ${b.confidence}/100`);
  if (b.thinking?.trim()) lines.push(`[thinking] ${b.thinking}`);
  if (b.ink) lines.push(b.inkTranscript ? `[ink] transcript of handwritten work:\n${b.inkTranscript}` : "[ink] handwritten work attached");
  b.photos?.forEach((_, i) => {
    const said = b.photoTranscripts?.[i];
    const n = b.photos!.length > 1 ? ` ${i + 1}` : "";
    lines.push(said ? `[photo${n}] the learner attached a photo of their material; its transcript:\n${said}` : `[photo${n}] the learner attached a photo of their material`);
  });
  return lines.join("\n") || "(empty)";
}

/**
 * Builds the model history. Only the most recent ink image is sent as pixels;
 * older ones become text so long sessions don't resend every image.
 *
 * With `context`, it is appended to the last learner turn, and everything
 * before it is marked as a cacheable prefix: earlier turns never change, so the
 * next request reuses it.
 */
export function buildHistory(messages: Message[], context?: string): ChatMessage[] {
  let lastInk = -1;
  let lastPhotos = -1;
  // Page text is large: only the two latest reads are sent in full.
  const reads: number[] = [];
  messages.forEach((m, i) => {
    if (m.role === "user" && (m.body as UserBody).ink) lastInk = i;
    if (m.role === "user" && (m.body as UserBody).photos?.length) lastPhotos = i;
    if (m.role === "user" && (m.body as UserBody).source) reads.push(i);
  });
  const fullReads = new Set(reads.slice(-2));
  const out: ChatMessage[] = [];
  messages.forEach((m, i) => {
    if (m.role === "assistant") {
      const b = m.body as AssistantBody;
      if (b.text) out.push({ role: "assistant", content: [{ type: "text", text: b.text }] });
      return;
    }
    const b = m.body as UserBody;
    const text =
      b.source && !fullReads.has(i)
        ? `[source] pages ${b.source.pages.join(", ")} were read earlier; request them again with kx-read if you need the exact text.`
        : userTurnText(b);
    const content: Part[] = [{ type: "text", text }];
    if (b.ink && !b.inkTranscript && i === lastInk) {
      const img = dataUrlPart(b.ink);
      if (img) content.push(img);
    }
    // The latest photos go as pixels too: a transcript can miss a figure. Older ones are their text.
    if (i === lastPhotos) for (const p of b.photos ?? []) {
      const img = dataUrlPart(p);
      if (img) content.push(img);
    }
    // Providers require alternating roles; merge consecutive user turns.
    const prev = out[out.length - 1];
    if (prev?.role === "user") prev.content.push(...content);
    else out.push({ role: "user", content });
  });
  const last = out[out.length - 1];
  if (context && last?.role === "user") {
    const end = [...last.content].reverse().find((p) => p.type === "text");
    if (end?.type === "text") end.cache = true;
    last.content.push({ type: "text", text: context });
  }
  return out;
}
