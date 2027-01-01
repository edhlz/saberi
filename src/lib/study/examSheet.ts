// The mock exam's questions as text: reading them out of a model's reply, checking their key
// against a second, blind solve, and scoring the answers. Nothing here touches the app, so it
// runs in the tests as it is (exam.ts wires it in).
import type { ExamItem, GraphNode } from "../ipc";
import { shuffled, slug } from "../tutor/protocol";

/** The questions in a model's reply; those that don't add up (no key, too few options) are left out. */
export function parseExam(text: string, nodes: GraphNode[]): ExamItem[] {
  const out: ExamItem[] = [];
  for (const part of text.split(/^\s*-{3,}\s*$/m)) {
    const id = /^\s*ID:\s*(.+)$/im.exec(part)?.[1]?.trim();
    const prompt = /QUESTION:\s*([\s\S]*?)(?=\n\s*OPTION:)/i.exec(part)?.[1]?.trim();
    const options = [...part.matchAll(/^\s*OPTION:\s*(.+)$/gim)].map((m) => m[1].trim()).filter(Boolean);
    const answer = Number(/^\s*ANSWER:\s*(\d+)/im.exec(part)?.[1]) - 1;
    const why = /^\s*WHY:\s*([\s\S]*)$/im.exec(part)?.[1]?.trim() ?? "";
    if (!prompt || options.length < 3 || !(answer >= 0 && answer < options.length)) continue;
    const node = nodes.find((n) => n.id === id) ?? nodes.find((n) => n.id === slug(id ?? "")) ?? nodes[out.length];
    const q = shuffled({ kind: "choice", prompt, options, answer });
    out.push({ node: node?.id ?? "", label: node?.label ?? "", prompt, options: q.options!, answer: q.answer!, picked: null, why });
  }
  return out;
}

/** The checker's answers: question number to option index (from 0), or null for "?". */
export function parseCheck(text: string): Map<number, number | null> {
  const out = new Map<number, number | null>();
  for (const m of text.matchAll(/^\s*(\d+)\s*[:.)-]\s*(\d+|\?)/gm)) out.set(Number(m[1]), m[2] === "?" ? null : Number(m[2]) - 1);
  return out;
}

/** The questions whose key a second, blind solve agrees with. A question it disagrees with, or
 * finds no single answer to, is left out: a wrong key costs the learner's trust in the whole
 * exam. One it didn't answer stays. */
export function agreed(items: ExamItem[], check: Map<number, number | null>): ExamItem[] {
  return items.filter((q, i) => {
    const k = check.get(i + 1);
    return k === undefined || k === q.answer;
  });
}

/** The exam's score with the questions the learner marked as wrongly written left out. */
export function scored(detail: ExamItem[]): { questions: number; correct: number } {
  const counted = detail.filter((i) => !i.flagged);
  return { questions: counted.length, correct: counted.filter((i) => i.picked === i.answer).length };
}

/** "12:05", "1:02:09" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** An exam not handed in yet. */
export interface ExamRun {
  items: ExamItem[];
  /** The question on screen. */
  at: number;
  /** Seconds on the clock so far. */
  used: number;
  /** Seconds allowed; null for no limit. */
  limit: number | null;
  subject: string | null;
}

/** The exam stored on this device, or null when there's none or it can't be read. */
export function parseRun(raw: string | null): ExamRun | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<ExamRun> | null;
    if (!r || !Array.isArray(r.items) || !r.items.length) return null;
    if (!r.items.every((i) => i && typeof i.prompt === "string" && Array.isArray(i.options) && typeof i.answer === "number")) return null;
    const at = Number.isInteger(r.at) ? Math.max(0, Math.min(r.items.length - 1, r.at!)) : 0;
    return { items: r.items, at, used: Math.max(0, Number(r.used) || 0), limit: typeof r.limit === "number" ? r.limit : null, subject: r.subject ?? null };
  } catch {
    return null;
  }
}
