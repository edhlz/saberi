// The lesson's margin, as in a study book: the map, with each idea learned written under the step
// it came from, and how each question went. Each entry jumps to where it happened.
import { For, Show, createMemo } from "solid-js";
import type { AssistantBody, Message, Plan } from "../../lib/ipc";
import { parseSegments, type LearnedNode } from "../../lib/tutor/protocol";
import { LessonMap } from "./LessonMap";
import { PenMark } from "../../components/PenMark";
import { t } from "../../lib/i18n";

type Learned = { node: LearnedNode; msg: string; fresh: boolean };
type Answer = { msg: string; right: boolean; n: number };

export function SessionNotes(props: { plan: Plan | null; messages: Message[]; marks: Map<string, boolean>; onJump: (id: string) => void }) {
  // The ids there when the session opened: those are history, the rest arrive while you watch.
  let initial: Set<string> | null = null;
  // One object per idea, kept across updates, so <For> doesn't rebuild (and replay) the list.
  const cache = new Map<string, Learned>();

  const learned = createMemo(() => {
    // The tutor may record an idea again later on: it is listed once, where it was first learned.
    const out = new Set<Learned>();
    for (const m of props.messages) {
      if (m.role !== "assistant") continue;
      for (const s of parseSegments((m.body as AssistantBody).text)) {
        if (s.type !== "learned") continue;
        for (const node of s.nodes) {
          let e = cache.get(node.id);
          if (!e) cache.set(node.id, (e = { node, msg: m.id, fresh: !!initial }));
          out.add(e);
        }
      }
    }
    if (!initial && props.messages.length) initial = new Set([...out].map((e) => e.node.id));
    return [...out];
  });

  const kept = new Map<string, Answer>();
  const answers = createMemo(() => {
    const out: Answer[] = [];
    for (const m of props.messages) {
      const right = props.marks.get(m.id);
      if (right === undefined) continue;
      let a = kept.get(m.id);
      if (!a) kept.set(m.id, (a = { msg: m.id, right, n: out.length + 1 }));
      out.push(a);
    }
    return out;
  });
  const rights = () => answers().filter((a) => a.right).length;

  /** Each idea under the step it came from: the tutor records a step by its plan id. */
  const byStep = createMemo(() => {
    const out = new Map<string, Learned>();
    for (const e of learned()) {
      const step = props.plan?.nodes.find((n) => n.id === e.node.id) ?? props.plan?.nodes.find((n) => n.label === e.node.label);
      if (step && !out.has(step.id)) out.set(step.id, e);
    }
    return out;
  });
  const loose = createMemo(() => {
    const placed = new Set(byStep().values());
    return learned().filter((e) => !placed.has(e));
  });

  return (
    <>
      <LessonMap
        plan={props.plan}
        note={(id) => (
          <Show when={byStep().get(id)}>
            {(e) => (
              <button class="lm-note" classList={{ fresh: e().fresh }} onClick={() => props.onJump(e().msg)} title={t("Ver onde foi")}>
                {e().node.statement}
              </button>
            )}
          </Show>
        )}
      />

      <Show when={loose().length}>
        <section class="notes">
          <h3>{t("Também aprendido aqui")}</h3>
          <ol class="notes-learned">
            <For each={loose()}>
              {(e) => (
                <li classList={{ fresh: e.fresh }}>
                  <button onClick={() => props.onJump(e.msg)} title={t("Ver onde foi")}>
                    <b>
                      <span class="hl-green" data-word={e.node.label}>
                        {e.node.label}
                      </span>
                    </b>
                    <span>{e.node.statement}</span>
                  </button>
                </li>
              )}
            </For>
          </ol>
        </section>
      </Show>

      <Show when={answers().length}>
        <section class="notes">
          <h3>
            {t("Suas respostas")}
            <span class="mono">
              {rights()}/{answers().length}
            </span>
          </h3>
          <div class="notes-answers">
            <For each={answers()}>
              {(a) => (
                <button
                  class="ans-dot"
                  classList={{ right: a.right, wrong: !a.right }}
                  onClick={() => props.onJump(a.msg)}
                  title={a.right ? t("Resposta {n}: certa", { n: a.n }) : t("Resposta {n}: errada", { n: a.n })}
                  aria-label={a.right ? t("Resposta {n}: certa", { n: a.n }) : t("Resposta {n}: errada", { n: a.n })}
                >
                  <PenMark kind={a.right ? "right" : "wrong"} seed={a.msg} />
                </button>
              )}
            </For>
          </div>
        </section>
      </Show>
    </>
  );
}
