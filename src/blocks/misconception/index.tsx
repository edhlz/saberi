// The notebook of mistakes (kx-misconception): the tutor names a misconception it sees in the
// learner's work, and closes it when a check aimed at it goes right. Stored on the Rust side
// (the mistakes table in db.rs); shown in the chat as a note in the margin and on the home screen (Notebook.tsx);
// the open ones reach the tutor every turn, so it works on them.
import { For, Show } from "solid-js";
import { defineBlock } from "../types";
import { api, type Mistake, type MistakeInput } from "../../lib/ipc";
import { attempts } from "../../lib/tutor/evidence";
import { slug, tokens } from "../../lib/tutor/protocol";
import { Icon } from "../../components/Icon";
import { PenMark } from "../../components/PenMark";
import { Notebook } from "./Notebook";
import { t } from "../../lib/i18n";
import { report } from "../../lib/store";

type Item = MistakeInput & { label: string };

/** The open misconceptions, those near the goal first, then the most often seen. */
function openOnes(mistakes: Mistake[], goal: string, limit = 8): string {
  const g = tokens(goal);
  return mistakes
    .filter((m) => !m.fixed_at)
    .map((m) => {
      let near = 0;
      for (const w of tokens(`${m.label} ${m.detail} ${m.node_id ?? ""}`)) if (g.has(w)) near++;
      return { m, near };
    })
    .sort((a, b) => Number(b.near > 0) - Number(a.near > 0) || b.m.seen - a.m.seen || b.m.last_seen - a.m.last_seen)
    .slice(0, limit)
    .map(({ m }) => `- ${m.id}: ${m.label}${m.detail ? ` (${m.detail})` : ""}${m.node_id ? ` [idea: ${m.node_id}]` : ""}; seen ${m.seen}x`)
    .join("\n");
}

export const misconception = defineBlock({
  tag: "kx-misconception",

  parse(json): Item[] | null {
    const v = json as { items?: unknown[] } | null;
    const list: any[] = Array.isArray(v?.items) ? v.items : [v];
    const items = list
      .filter((m) => typeof m?.id === "string" && slug(m.id))
      .slice(0, 10)
      .map((m) => ({
        id: slug(m.id),
        label: typeof m.label === "string" ? m.label.trim().slice(0, 200) : "",
        ...(typeof m.detail === "string" ? { detail: m.detail.trim().slice(0, 2000) } : {}),
        ...(typeof m.node === "string" && slug(m.node) ? { node_id: slug(m.node) } : {}),
        ...(m.status === "fixed" ? { fixed: true } : {}),
      }))
      .filter((m) => m.fixed || m.label);
    return items.length ? items : null;
  },

  render: (items) => (
    <For each={items}>
      {(it) => (
        <Show
          when={it.fixed}
          fallback={
            <div class="pen-note">
              <PenMark kind="brace" />
              <b>{it.label}</b>
              <Show when={it.detail}>
                <p>{it.detail}</p>
              </Show>
              <small>{t("Anotado no caderno de erros")}</small>
            </div>
          }
        >
          <div class="chip good" title={it.detail}>
            <Icon name="check" size={14} />{" "}
            {it.label ? t("Erro superado: {label}", { label: it.label }) : t("Erro superado")}
          </div>
        </Show>
      )}
    </For>
  ),

  // Overcome only on a right answer: when the learner's last answer was marked wrong, the
  // misconception stays open whatever the tutor says.
  async apply(items, { session, messages, reply }) {
    const last = attempts(messages, reply).at(-1);
    const kept = items.filter((m) => !m.fixed || last?.correct !== false);
    if (kept.length) await api.mistakesUpsert(session.id, kept).catch(report(t("Não consegui guardar no caderno de erros o que o tutor notou.")));
  },

  async context({ session }) {
    const open = openOnes(await api.mistakesList(), session.goal);
    return open ? `OPEN MISCONCEPTIONS (from the learner's notebook of mistakes, seen in earlier work)\n${open}` : "";
  },

  panel: () => <Notebook />,

  prompt: `\`\`\`kx-misconception
{"id":"divides-before-squaring","label":"Divides before squaring","detail":"Computes (a/b)^2 as a^2/b; the square applies to the whole fraction.","node":"power-of-a-fraction"}
\`\`\`
The learner's notebook of mistakes. Emit it when their work shows a specific misconception: a wrong idea they hold, a step they systematically skip, not a slip or a typo. Note it in the same reply that names it to them. "label": a few words naming what they do (in the learner's language); "detail": one sentence with what they do and the right idea; "node": the proposition it concerns. Reuse the id from OPEN MISCONCEPTIONS when it is the same mistake again.
OPEN MISCONCEPTIONS in the app context are mistakes they made before. When teaching reaches one, or in practice (where they come first of all), design a question where that mistake would show. When they get such a check right, close it: {"id":"divides-before-squaring","status":"fixed"}. The app keeps it open if their last answer was marked wrong. Several at once: {"items":[...]}. Never tell them "you used to get this wrong".`,
});
