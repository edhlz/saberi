// The date of the exam a session prepares for. The learner sets it in the session's menu; the
// tutor paces the lesson to it, and spaced review brings the session's ideas back before it
// (src-tauri/src/db.rs, due_for_exam).
import type { Session } from "../ipc";
import { sessions } from "../store";
import { locale, t } from "../i18n";

const DAY = 86_400_000;

/** Whole days from today to the exam's day: 0 today, 1 tomorrow, negative once it's past. */
export function daysUntil(at: number): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((at - today.getTime()) / DAY);
}

/** A date input's "2026-12-20" as local midnight, in ms; null when empty or not a date. */
export function fromInput(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null;
}

/** The exam's date for a date input. */
export function toInput(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" });
export const examDate = (at: number) => day.format(new Date(at));

/** "Prova hoje", "Prova amanhã", "Prova em 12 dias"; null once it's past. */
export function examIn(at: number): string | null {
  const d = daysUntil(at);
  if (d < 0) return null;
  if (d === 0) return t("Prova hoje");
  if (d === 1) return t("Prova amanhã");
  return t("Prova em {d} dias", { d });
}

/** Sessions with an exam today or ahead, the nearest first. */
export function upcomingExams(): (Session & { exam_at: number })[] {
  return sessions()
    .filter((s): s is Session & { exam_at: number } => s.exam_at !== null && daysUntil(s.exam_at) >= 0)
    .sort((a, b) => a.exam_at - b.exam_at);
}

/** The exam, for the tutor's app context: how long is left, and how to pace the lesson to it. */
export function examContext(session: Session): string {
  if (session.exam_at === null) return "";
  const d = daysUntil(session.exam_at);
  if (d < 0) return "";
  const when = d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`;
  const pace =
    d <= 2
      ? "There is no time to build much new. Favour the ideas most likely to be asked and the ones they hold least firmly; practise in the exam's format; keep each step short. Say plainly what to leave out if the plan can't fit."
      : d <= 10
        ? "Time is short: plan the minimal route that covers the goal, give priority to what is most likely to be asked, and check each step with exam-style questions. If the plan can't fit, say which parts to cut."
        : "There is time to build understanding properly; still, keep the plan sized so it is done well before the exam, leaving the last days for practice and review.";
  return `EXAM\nThe learner's exam on this is ${when} (${new Date(session.exam_at).toDateString()}). ${pace} Spaced review already brings this session's ideas back before the exam.`;
}
