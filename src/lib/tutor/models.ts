// The tutor's model: whether it can answer as configured, and how a model's id reads.
import type { Settings } from "../ipc";

/** The provider that answers through Claude Code on the owner's plan (src-tauri/src/plano.rs):
 * no key, and no cost per token. */
export const PLAN = "plano";

/** Whether the tutor's model can answer as configured. Claude Code (the "plano" provider) and
 * local servers such as Ollama need no key; Anthropic's API does. */
export function teacherReady(s: Settings) {
  if (!s.teacher.model) return false;
  const p = s.providers.find((p) => p.id === s.teacher.provider_id);
  return !!p && (p.kind !== "anthropic" || !!p.has_key);
}

/** A server on this computer: no key, and nothing to pay. */
export const isLocal = (p: { base_url: string }) => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(p.base_url);

/** The models in use that are paid by the token and have no price in the settings: what they cost
 * isn't known, which is not the same as nothing. */
export function unpriced(s: Settings): string[] {
  const paid = [s.teacher, s.vision].filter((m) => {
    if (!m.model || m.provider_id === PLAN || s.prices[m.model]) return false;
    const p = s.providers.find((p) => p.id === m.provider_id);
    return !!p && !isLocal(p);
  });
  return [...new Set(paid.map((m) => m.model))];
}

/** "claude-opus-5-5" → "Opus 5.5", "claude-haiku-4-5-20251001" → "Haiku 4.5"; other ids as they are. */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(\[1m\])?$/.exec(id);
  if (!m) return id;
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}${m[4] ? " (1M)" : ""}`;
}

/** What a family is for, in the order the settings offer them: each one more careful, and heavier
 * on the plan's limit, than the one before. */
export type Role = "fast" | "balanced" | "careful";
const ROLES: [family: string, role: Role][] = [
  ["haiku", "fast"],
  ["sonnet", "balanced"],
  ["opus", "careful"],
];

const family = (id: string) => /^claude-([a-z]+)-/.exec(id)?.[1] ?? "";
/** The version as one number, to put the newest first: 5.6 → 5006. */
function version(id: string): number {
  const m = /^claude-[a-z]+-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id);
  return m ? Number(m[1]) * 1000 + Number(m[2] ?? 0) : 0;
}
export const newestFirst = (ids: string[]) => [...ids].sort((a, b) => version(b) - version(a) || a.localeCompare(b));

/** The few models worth choosing between: the newest of each family that has a role. */
export function picks(ids: string[]): { id: string; role: Role }[] {
  return ROLES.flatMap(([f, role]) => {
    const id = newestFirst(ids.filter((x) => family(x) === f))[0];
    return id ? [{ id, role }] : [];
  });
}
