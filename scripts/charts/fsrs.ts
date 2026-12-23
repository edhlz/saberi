// FSRS-5 as src-tauri/src/fsrs.rs computes it, for the README's charts. Keep the two the same.
const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898,
  0.51655, 0.6621,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
export const RETENTION = 0.9;

export interface Memory {
  stability: number;
  difficulty: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const initDifficulty = (g: number) => W[4] - Math.exp(W[5] * (g - 1)) + 1;

export const retrievability = (days: number, stability: number) => (1 + (FACTOR * Math.max(0, days)) / stability) ** DECAY;

export function intervalDays(stability: number, retention = RETENTION) {
  const i = (stability / FACTOR) * (retention ** (1 / DECAY) - 1);
  return clamp(Math.round(i), 1, 36_500);
}

export function first(rating: number): Memory {
  const r = clamp(rating, 1, 4);
  return { stability: W[r - 1], difficulty: clamp(initDifficulty(r), 1, 10) };
}

export function next(m: Memory, days: number, rating: number): Memory {
  const g = clamp(rating, 1, 4);
  const r = retrievability(days, m.stability);
  const d = m.difficulty + (-W[6] * (g - 3) * (10 - m.difficulty)) / 9;
  const difficulty = clamp(W[7] * initDifficulty(4) + (1 - W[7]) * d, 1, 10);
  let stability: number;
  if (g === 1) {
    const s = W[11] * m.difficulty ** -W[12] * ((m.stability + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r));
    stability = Math.min(s, m.stability);
  } else {
    const hard = g === 2 ? W[15] : 1;
    const easy = g === 4 ? W[16] : 1;
    stability = m.stability * (Math.exp(W[8]) * (11 - m.difficulty) * m.stability ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
  }
  return { stability: Math.max(0.1, stability), difficulty };
}

/** The gaps between reviews when every one is rated `grade`, from the first lesson. */
export function gaps(grade: number, count: number): number[] {
  let m = first(grade);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const d = intervalDays(m.stability);
    out.push(d);
    m = next(m, d, grade);
  }
  return out;
}
