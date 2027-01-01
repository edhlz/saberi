// How sure the learner says they are, against how often they're right: from the answers that
// were marked (by the app on multiple choice, by the tutor's kx-grade on the rest), across the
// recent sessions. Kept for a few hours, since it reads every session's messages.
import { createSignal } from "solid-js";
import { api } from "../ipc";
import { attempts } from "./evidence";
import { CONFIDENCE } from "../../components/Message";

export interface Level {
  label: string;
  answers: number;
  right: number;
}

// v2: counts the answers the tutor marked too.
const KEY = "calibration.v2";
const FRESH = 6 * 3600_000;
const SESSIONS = 40;

/** The three levels' cut-offs: answers from the old slider (0 to 100) fall into them too. */
const levelOf = (confidence: number) => (confidence < 40 ? 0 : confidence < 80 ? 1 : 2);

const [levels, setLevels] = createSignal<Level[] | null>(null);
export const calibration = levels;

function cached(): Level[] | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return c && Date.now() - c.at < FRESH ? c.levels : null;
  } catch {
    return null;
  }
}

/** Reads the cache, or the sessions when it's stale. Called from the progress screen. */
export async function loadCalibration() {
  const c = cached();
  if (c) return setLevels(c);
  const sessions = (await api.sessionsList()).slice(0, SESSIONS);
  const out: Level[] = CONFIDENCE.map((c) => ({ label: c.label, answers: 0, right: 0 }));
  for (const s of sessions) {
    const { messages } = await api.sessionGet(s.id).catch(() => ({ messages: [] }));
    for (const a of attempts(messages)) {
      if (a.confidence === undefined || a.correct === null) continue;
      const l = out[levelOf(a.confidence)];
      l.answers++;
      if (a.correct) l.right++;
    }
  }
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), levels: out }));
  } catch {}
  setLevels(out);
}

/** Below this, the percentages say more about luck than about the learner. */
export const ENOUGH = 6;
