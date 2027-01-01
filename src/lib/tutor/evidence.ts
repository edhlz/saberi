// What the learner has actually shown in a session: every answer to one of the tutor's
// questions, with the idea it checked, whether it was right (marked by the app on multiple
// choice, by the tutor's kx-grade on the rest), and how sure they said they were. Read back
// from the messages, so it needs no storage of its own.
//
// The tutor decides when an idea is learned (kx-learned); this is what the app holds that
// decision to, and what it counts for the tutor instead of letting it keep score itself.
import type { AssistantBody, Message, Plan, UserBody } from "../ipc";
import { parseSegments, type LearnedNode, type Question, type Segment } from "./protocol";

export interface Attempt {
  /** The idea the question checked, as the tutor tagged it; absent on untagged questions. */
  node?: string;
  kind: Question["kind"];
  /** Marked by the app (multiple choice with a key) or, for the rest, by the tutor's kx-grade
   * in its reply; null while nobody has. */
  correct: boolean | null;
  confidence?: number;
  /** Index of the learner's message in the session. */
  at: number;
}

/** Below this, the learner said they weren't sure ("Não sei bem"): right, but shaky. */
const LOW_CONFIDENCE = 40;

/** Every answered question in `messages`, in order. Surveys and hidden turns aren't answers.
 * `reply` is the tutor's answer still being applied (not yet among `messages`): its kx-grade
 * marks the last answer too. */
export function attempts(messages: Message[], reply?: string): Attempt[] {
  const out: Attempt[] = [];
  let pending: Question | null = null;
  // The answer the next tutor message speaks to, while nothing has marked it.
  let unmarked: Attempt | null = null;
  const tutorSays = (text: string) => {
    const segs = parseSegments(text);
    // A request for pages isn't the reply yet: the reply comes after the pages.
    if (segs.length && segs.every((s) => s.type === "read")) return;
    const grade = segs.find((s): s is Extract<Segment, { type: "grade" }> => s.type === "grade");
    if (unmarked && grade) unmarked.correct = grade.correct;
    unmarked = null;
    pending = null;
    for (const s of segs) if (s.type === "question") pending = s.question;
  };
  messages.forEach((m, i) => {
    if (m.role === "assistant") return tutorSays((m.body as AssistantBody).text);
    const b = m.body as UserBody;
    if (b.hidden || b.source) return;
    unmarked = null;
    // A request about the message (a quick button, a quoted passage) doesn't answer its question:
    // the tutor asks it again after helping.
    if (b.ask || b.quote) {
      pending = null;
      return;
    }
    const q: Question | null = pending;
    pending = null;
    if (!q || q.survey || b.choice?.survey) return;
    const a: Attempt = {
      ...(q.node ? { node: q.node } : {}),
      kind: q.kind,
      correct: q.kind === "choice" ? b.choice?.correct ?? null : null,
      ...(b.confidence !== undefined ? { confidence: b.confidence } : {}),
      at: i,
    };
    out.push(a);
    if (a.correct === null) unmarked = a;
  });
  if (reply !== undefined) tutorSays(reply);
  return out;
}

/** Whether each answer was right, by the id of the learner's message; only those marked. */
export function marksOf(messages: Message[]): Map<string, boolean> {
  return new Map(attempts(messages).flatMap((a) => (a.correct === null ? [] : [[messages[a.at].id, a.correct] as [string, boolean]])));
}

/** Index of the latest tutor message that recorded ideas, or -1. */
function lastRecord(messages: Message[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "assistant" && parseSegments((m.body as AssistantBody).text).some((s) => s.type === "learned")) return i;
  }
  return -1;
}

export type Verdict =
  | { keep: true; grade: 2 | 3 | 4; capped?: "no-evidence" | "missed" | "unsure" | "recognised" }
  | { keep: false; why: "last-wrong" };

/**
 * The answers that speak for `id`: those the tutor tagged with it, or, when none were, every
 * answer since the tutor last recorded anything (the stretch that taught this idea).
 */
function evidenceFor(id: string, all: Attempt[], since: number): Attempt[] {
  const tagged = all.filter((a) => a.node === id);
  return tagged.length ? tagged : all.filter((a) => a.at > since);
}

/**
 * Holds one kx-learned node to the answers behind it:
 * - the last answer was marked wrong: not recorded, it isn't learned yet;
 * - nothing answered, a miss on the way, or low confidence at the end: grade 2 at most;
 * - grade 4 takes two answers not marked wrong, at least one worked out (open or by hand),
 *   since picking among options is easier than producing the answer.
 */
function judge(node: LearnedNode, all: Attempt[], since: number): Verdict {
  const grade = (node.grade ?? 3) as 2 | 3 | 4;
  const ev = evidenceFor(node.id, all, since);
  if (!ev.length) return { keep: true, grade: 2, ...(grade > 2 ? { capped: "no-evidence" as const } : {}) };
  const last = ev[ev.length - 1];
  if (last.correct === false) return { keep: false, why: "last-wrong" };
  if (grade > 2 && ev.some((a) => a.correct === false)) return { keep: true, grade: 2, capped: "missed" };
  if (grade > 2 && last.confidence !== undefined && last.confidence < LOW_CONFIDENCE) return { keep: true, grade: 2, capped: "unsure" };
  if (grade === 4) {
    const good = ev.filter((a) => a.correct !== false);
    if (good.length < 2 || !good.some((a) => a.kind !== "choice")) return { keep: true, grade: 3, capped: "recognised" };
  }
  return { keep: true, grade };
}

/** `nodes` as they may be recorded after `messages` (the session up to the tutor's reply), with
 * the reply that records them: its kx-grade counts for the answer just given. */
export function gateLearned(messages: Message[], nodes: LearnedNode[], reply?: string): { kept: LearnedNode[]; dropped: LearnedNode[] } {
  const all = attempts(messages, reply);
  const since = lastRecord(messages);
  const kept: LearnedNode[] = [];
  const dropped: LearnedNode[] = [];
  for (const n of nodes) {
    const v = judge(n, all, since);
    if (v.keep) kept.push({ ...n, grade: v.grade });
    else dropped.push(n);
  }
  return { kept, dropped };
}

const WHY: Record<string, string> = {
  "last-wrong": "NOT recorded: their last answer on it was wrong. Check it again on a new case before recording it.",
  "no-evidence": "recorded at grade 2 only: no answer of theirs backed it. Ask about it before recording an idea.",
  missed: "recorded at grade 2: they missed it on the way.",
  unsure: "recorded at grade 2: they said they weren't sure.",
  recognised: "recorded at grade 3: grade 4 needs two right answers, one of them worked out (open or ink), not only picked.",
};

/**
 * For the tutor's context: the answers counted per idea in this session, and what the app did
 * with the ideas the tutor's previous message recorded. Empty when there is nothing to say.
 */
export function evidenceContext(messages: Message[]): string {
  const all = attempts(messages);
  const lines: string[] = [];
  const byNode = new Map<string, Attempt[]>();
  for (const a of all) if (a.node) byNode.set(a.node, [...(byNode.get(a.node) ?? []), a]);
  for (const [id, ev] of byNode) {
    const right = ev.filter((a) => a.correct === true).length;
    const wrong = ev.filter((a) => a.correct === false).length;
    const open = ev.length - right - wrong;
    const last = ev[ev.length - 1];
    const lastSaid = last.correct === true ? "right" : last.correct === false ? "wrong" : "not marked";
    const parts = [`${ev.length} answer${ev.length > 1 ? "s" : ""}`, `${right} right`, `${wrong} wrong`, open ? `${open} not marked (you sent no kx-grade)` : ""];
    lines.push(`- ${id}: ${parts.filter(Boolean).join(", ")}; last ${lastSaid}`);
  }
  // The previous tutor message's record, judged on the answers before it.
  const prev = messages.map((m, i) => ({ m, i })).filter(({ m }) => m.role === "assistant").pop();
  const notes: string[] = [];
  if (prev) {
    const before = messages.slice(0, prev.i);
    const text = (prev.m.body as AssistantBody).text;
    const earlier = attempts(before, text);
    const since = lastRecord(before);
    for (const s of parseSegments(text)) {
      if (s.type !== "learned") continue;
      for (const n of s.nodes) {
        const v = judge(n, earlier, since);
        const why = v.keep ? v.capped : v.why;
        if (why) notes.push(`- ${n.id}: ${WHY[why]}`);
      }
    }
  }
  return [
    lines.length ? `EVIDENCE THIS SESSION (the learner's answers, counted by the app per idea)\n${lines.join("\n")}` : "",
    recentContext(all),
    notes.length ? `YOUR LAST RECORD (kx-learned, as the app applied it)\n${notes.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** How many of the latest marked answers the pace is read from. */
const RECENT = 6;

/**
 * The run of their latest marked answers, whatever idea each was on, and what it says about
 * the pace: a steady run of right answers asks for bigger steps, misses close together for
 * smaller ones. Aiming between the two keeps them right most of the time, not every time.
 */
function recentContext(all: Attempt[]): string {
  const marked = all.filter((a) => a.correct !== null).slice(-RECENT);
  if (marked.length < 3) return "";
  const right = marked.filter((a) => a.correct).length;
  const run = marked.map((a) => (a.correct ? "right" : "wrong")).join(", ");
  const last3 = marked.slice(-3).filter((a) => !a.correct).length;
  const last4 = marked.slice(-4);
  const steady = last4.length === 4 && last4.every((a) => a.correct && (a.confidence === undefined || a.confidence >= LOW_CONFIDENCE));
  const pace =
    last3 >= 2
      ? "They are struggling: step back. A smaller step, a simpler case or a fully worked example before the next try, and nothing new until this holds."
      : steady
        ? "They are getting these right steadily and surely: take bigger steps and harder checks (a less familiar case, fewer hints), and skip what they show they already know."
        : "The pace fits: keep it.";
  return `RECENT ANSWERS (their last ${marked.length} marked, oldest first: ${run}; ${right} of ${marked.length} right)\n${pace}`;
}

/** Away this long, the learner is coming back to the session rather than going on with it. */
const AWAY = 20 * 3600_000;

/**
 * When the learner's latest turn comes after a long time away from the session: how long,
 * so the tutor has them bring back what was covered before building on it. "" otherwise.
 */
export function returnContext(messages: Message[]): string {
  const seen = messages.filter((m) => !(m.role === "user" && ((m.body as UserBody).hidden || (m.body as UserBody).source)));
  const last = seen[seen.length - 1];
  const before = seen[seen.length - 2];
  if (!last || last.role !== "user" || !before || !seen.slice(0, -1).some((m) => m.role === "assistant")) return "";
  const gap = last.created_at - before.created_at;
  if (gap < AWAY) return "";
  const days = Math.round(gap / 86_400_000);
  const away = days <= 1 ? "about a day" : `${days} days`;
  return (
    `RETURNING\nThe learner is back after ${away} away from this session. Answer what they just sent first; ` +
    "then, before the next new step, ask one or two quick questions that make them bring back what this session already covered " +
    "(the plan's done steps, the ideas recorded), and repair what has faded. Don't recap it for them first: retrieving it is the point."
  );
}

/**
 * When the plan's goal (its last node) has just been confirmed, its last two answers right
 * and the latest answer of all among them, while the plan doesn't have it done yet: closing
 * is due, and the app says so instead of leaving the tutor to notice it among other rules.
 * The latest answer may be one only the tutor can mark (open, ink), in this very reply: then
 * closing is due if it marks it right.
 */
export function closingContext(plan: Plan | null, messages: Message[]): string {
  const goal = plan?.nodes[plan.nodes.length - 1];
  if (!goal || goal.status === "done") return "";
  const all = attempts(messages);
  const mine = all.filter((a) => a.node === goal.id);
  const [a, b] = mine.slice(-2);
  if (!a || !b || a.correct !== true || b.correct === false || all[all.length - 1] !== b) return "";
  const why =
    b.correct === true
      ? `The goal's own step (${goal.id}) is confirmed: their last two answers on it were right.`
      : `Their previous answer on the goal's own step (${goal.id}) was right, and the latest is yours to mark: if you mark it right, the step is confirmed.`;
  return (
    `CLOSING\n${why} ` +
    "Then start closing now, as PHASES 4 says: in this reply record it, mark it done in kx-plan, and ask them to explain the goal in their own words. " +
    "No other exercise first, not even one that mixes in an earlier step: the last problem of the closing does that."
  );
}
