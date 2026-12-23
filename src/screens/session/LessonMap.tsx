// The plan as a path: one rail from the first prerequisite down to the goal, each idea a stop
// on it. What the learner already knew is struck through (the tutor skips it), what's been
// learned gets a solid check, the current idea glows, and the rest waits. Prerequisites
// always come before what depends on them.
import { For, Show, createEffect, createMemo, on } from "solid-js";
import type { Plan, PlanNode } from "../../lib/ipc";
import { Icon } from "../../components/Icon";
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

export function LessonMap(props: { plan: Plan | null }) {
  const nodes = createMemo(() => (props.plan?.nodes.length ? ordered(props.plan) : []));
  const labels = createMemo(() => new Map(nodes().map((n) => [n.id, n.label])));
  const progress = createMemo(() => {
    const ns = nodes();
    return ns.length ? Math.round((ns.filter((n) => passed(n.status)).length / ns.length) * 100) : 0;
  });
  let list!: HTMLOListElement;

  // Keep the current idea in sight as the lesson moves along.
  createEffect(
    on(
      () => nodes().find((n) => n.status === "current")?.id,
      (id) => {
        if (!id || !list) return;
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        list.querySelector(".lm-stop.current")?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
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
        <div class="lm-progress">
          <div class="bar">
            <i style={{ width: `${progress()}%` }} />
          </div>
          <span>{progress()}%</span>
        </div>
        <ol class="lm-path" ref={list} aria-label={t("Mapa da lição")}>
          <For each={nodes()}>
            {(n, i) => {
              const next = () => nodes()[i() + 1];
              const deps = () => (n.deps ?? []).map((id) => labels().get(id)).filter(Boolean);
              return (
                <li
                  class={`lm-stop ${n.status}`}
                  classList={{ "lead-on": passed(n.status) && !!next() }}
                  title={deps().length ? `${t("Depois de")}: ${deps().join(", ")}` : undefined}
                >
                  <span class="lm-dot" aria-hidden="true">
                    <Show when={passed(n.status)}>
                      <Icon name="check" size={12} />
                    </Show>
                  </span>
                  <span class="lm-label">
                    <span>{n.label}</span>
                  </span>
                  <span class="lm-tag">{STATUS_LABEL[n.status] ?? n.status}</span>
                </li>
              );
            }}
          </For>
        </ol>
      </Show>
    </div>
  );
}
