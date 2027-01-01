// The mock exam under way, kept outside its screen: leaving pauses it, and it waits there with the
// clock stopped, even after the app closes. The questions go on being written meanwhile.
import { createSignal } from "solid-js";
import type { ExamItem, GraphNode } from "../ipc";
import { t } from "../i18n";
import type { InkPage } from "../../components/InkPad";
import { pickIdeas, writeExam } from "./exam";
import { parseRun, type ExamRun } from "./examSheet";

/** Not a preference (kx.*): it stays out of the backups. */
const KEY = "exam.run";

function stored(): ExamRun | null {
  try {
    return parseRun(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

const [run, setRun] = createSignal<ExamRun | null>(stored());
/** The questions being written, before there's an exam to answer. */
const [writing, setWriting] = createSignal<{ ready: number; of: number } | null>(null);
const [writeError, setWriteError] = createSignal<string | null>(null);
/** Strokes on each question's page of the board. */
const [drawn, setDrawn] = createSignal<Record<number, number>>({});
export { drawn, run, setDrawn, setWriteError, writeError, writing };

/** The board's pages, a drawing per question. Only in memory: closing the app clears them. */
export const boards = new Map<number, InkPage>();

function keep(next: ExamRun | null) {
  setRun(next);
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {}
}

export function updateRun(change: Partial<ExamRun>) {
  const r = run();
  if (r) keep({ ...r, ...change });
}

/** Handed in, or given up on. */
export function endRun() {
  keep(null);
  boards.clear();
  setDrawn({});
}

/** Writes an exam and leaves it ready, with its clock at zero. `pace` in minutes per question, 0 for no limit. */
export async function prepareRun(pool: GraphNode[], size: number, pace: number, subject: string | null) {
  if (writing()) return;
  setWriteError(null);
  setWriting({ ready: 0, of: size });
  try {
    const nodes = await pickIdeas(pool, size);
    const items: ExamItem[] = await writeExam(nodes, (ready) => setWriting({ ready, of: nodes.length }));
    endRun();
    keep({ items, at: 0, used: 0, limit: pace ? pace * 60 * items.length : null, subject });
  } catch (e) {
    setWriteError(e instanceof Error ? e.message : t("O tutor não mandou as questões."));
  } finally {
    setWriting(null);
  }
}
