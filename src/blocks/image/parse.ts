// A real picture (kx-image): what to look for, and the tutor's words around it. Read and bounded
// here; the search is the app's (src-tauri/src/images.rs).

export interface ImageSpec {
  /** What to look for, in English. */
  query: string;
  title?: string;
  note?: string;
}

/** Sent to a public site: a few words, never a passage of the conversation. */
const MAX_QUERY = 80;

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Words alone: ":" and the like are operators in the site's search. "" when unusable. */
function words(v: unknown): string {
  const q = typeof v === "string" ? v.replace(/[^\p{L}\p{N}\s'’-]+/gu, " ").replace(/(^|\s)-+/g, " ").replace(/\s+/g, " ").trim() : "";
  return q.length > MAX_QUERY ? "" : q;
}

export function parseImage(json: unknown): ImageSpec | null {
  const v = json as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  const query = words(v.query);
  if (!query) return null;
  return { query, title: text(v.title, 80), note: text(v.note, 400) };
}

/** What the model said of `count` numbered pictures: the place of the one that fits, or what to
 * search for instead. null when it said neither. */
export function readChoice(text: string, count: number): { pick: number } | { search: string } | null {
  const n = Number(/PICK:\W*(\d+)/i.exec(text)?.[1]);
  if (n >= 1 && n <= count) return { pick: n - 1 };
  const search = words(/SEARCH:\s*([^\n]+)/i.exec(text)?.[1]);
  return search ? { search } : null;
}
