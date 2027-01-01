// The plan as a path: one rail from the first prerequisite down to the goal, each idea a stop
// on it. What the learner already knew is struck through (the tutor skips it), what's been
// learned gets the teacher's visto, the current idea is ringed, and the rest waits. Prerequisites
// always come before what depends on them.
import { For, Show, createEffect, createMemo, on, untrack, type JSX } from "solid-js";
import type { Plan, PlanNode } from "../../lib/ipc";
import { Icon } from "../../components/Icon";
import { PenMark } from "../../components/PenMark";
import { reducedMotion } from "../../lib/prefs";
import { t } from "../../lib/i18n";

const STATUS_LABEL: Record<PlanNode["status"], string> = {
  known: t("já sabe"),
  done: t("aprendido"),
  current: t("agora"),
  todo: t("a fazer"),
};

/** Nodes in study order: by depth in the prerequisite graph, then as the plan lists them. */
export function ordered(plan: Plan): PlanNode[] {
  const byId = new Map(plan.nodes.map((n) => [n.id, n]));
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const d = (id: string): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (visiting.has(id)) return 0; // cycle guard
    visiting.add(id);
    const deps = (byId.get(id)?.deps ?? []).filter((x) => byId.has(x));
    const v = deps.length ? 1 + Math.max(...deps.map(d)) : 0;
    visiting.delete(id);
    depth.set(id, v);
    return v;
  };
  return plan.nodes.map((n, i) => ({ n, i, d: d(n.id) })).sort((a, b) => a.d - b.d || a.i - b.i).map((x) => x.n);
}

const passed = (s: PlanNode["status"]) => s === "known" || s === "done";

export function LessonMap(props: { plan: Plan | null; /** What goes under a step, by its id. */ note?: (id: string) => JSX.Element }) {
  const nodes = createMemo(() => (props.plan?.nodes.length ? ordered(props.plan) : []));
  const labels = createMemo(() => new Map(nodes().map((n) => [n.id, n.label])));
  let list!: HTMLOListElement;
  // Finished when the plan first showed: their vistos are already there, the next ones get drawn.
  let before: Set<string> | null = null;
  const old = (id: string) => (before ??= new Set(untrack(nodes).filter((n) => n.status === "done").map((n) => n.id))).has(id);

  // Keep the current idea in sight as the lesson moves along.
  createEffect(
    on(
      () => nodes().find((n) => n.status === "current")?.id,
      (id) => {
        if (!id || !list) return;
        list.querySelector(".lm-stop.current")?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
      },
      { defer: true },
    ),
  );

  return (
    <div class="lesson-map">
      <Show
        when={nodes().length}
        fallback={<p class="muted small">{t("O plano aparece aqui depois que o tutor entender de onde você está partindo.")}</p>}
      >
        <ol class="lm-path" ref={list} aria-label={t("Mapa da lição")}>
          <For each={nodes()}>
            {(n, i) => {
              old(n.id);
              const next = () => nodes()[i() + 1];
              const deps = () => (n.deps ?? []).map((id) => labels().get(id)).filter(Boolean);
              return (
                <li
                  class={`lm-stop ${n.status}`}
                  classList={{ "lead-on": passed(n.status) && !!next() }}
                  title={deps().length ? `${t("Depois de")}: ${deps().join(", ")}` : undefined}
                >
                  <span class="lm-dot" aria-hidden="true">
                    <Show when={n.status === "known"}>
                      <Icon name="check" size={12} />
                    </Show>
                    <Show when={n.status === "done"}>
                      <PenMark kind="done" seed={n.id} draw={!old(n.id)} />
                    </Show>
                  </span>
                  <span class="lm-label">
                    <span>{n.label}</span>
                    {props.note?.(n.id)}
                  </span>
                  <span class={n.status === "current" ? "lm-tag" : "sr-only"}>{STATUS_LABEL[n.status] ?? n.status}</span>
                </li>
              );
            }}
          </For>
        </ol>
      </Show>
    </div>
  );
}
