// A drawing the tutor makes itself (kx-drawing): SVG shapes and labels on a canvas of a given size,
// optionally built up in steps. Read and bounded here; the SVG is cleaned when it's drawn
// (Drawing.tsx), as it comes from the model.

export interface DrawingStep {
  svg: string;
  note?: string;
  /** Starts the picture over instead of adding to it. */
  replace: boolean;
}

export interface DrawingSpec {
  title?: string;
  w: number;
  h: number;
  /** What's there from the start. */
  svg: string;
  steps: DrawingStep[];
  note?: string;
}

const MAX_STEPS = 16;
const MAX_SVG = 24_000;
const MAX_TOTAL = 80_000;

const text = (v: unknown, max = 400) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const size = (v: unknown, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 60 && n <= 1600 ? Math.round(n) : fallback;
};
/** The shapes alone: a whole <svg> element the model may have written is unwrapped. */
const shapes = (v: unknown) =>
  typeof v === "string"
    ? v
        .replace(/^\s*<svg[^>]*>/i, "")
        .replace(/<\/svg>\s*$/i, "")
        .trim()
        .slice(0, MAX_SVG)
    : "";

export function parseDrawing(json: unknown): DrawingSpec | null {
  const v = json as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  const steps: DrawingStep[] = (Array.isArray(v.steps) ? v.steps : [])
    .slice(0, MAX_STEPS)
    .map((s) => (typeof s === "string" ? { svg: s } : (s as Record<string, unknown>)))
    .map((s) => ({ svg: shapes(s?.svg), note: text(s?.note), replace: s?.replace === true }))
    .filter((s) => s.svg);
  const svg = shapes(v.svg);
  if (!svg && !steps.length) return null;
  if (svg.length + steps.reduce((n, s) => n + s.svg.length, 0) > MAX_TOTAL) return null;
  return { title: text(v.title, 80), w: size(v.w ?? v.width, 480), h: size(v.h ?? v.height, 300), svg, steps, note: text(v.note) };
}

/** The SVG shown at step `k` (-1: before any step): the base, then each step up to k, starting
 * over at the last one that replaces. The newest layer is marked, to fade it in. */
export function layers(spec: DrawingSpec, k: number): string {
  let from = -1;
  for (let i = 0; i <= k; i++) if (spec.steps[i]?.replace) from = i;
  const parts = from < 0 ? [`<g>${spec.svg}</g>`] : [];
  for (let i = Math.max(0, from); i <= k; i++) parts.push(`<g class="${i === k ? "fresh" : ""}">${spec.steps[i].svg}</g>`);
  return parts.join("");
}
