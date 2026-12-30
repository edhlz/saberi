// The lesson's right margin, as in a study book: what this session has made so far. The ideas
// that went into the graph, and how each question went. Each entry jumps to where it happened.
import { For, Show, createMemo } from "solid-js";
import type { AssistantBody, Message, UserBody } from "../../lib/ipc";
import { parseSegments, type LearnedNode } from "../../lib/tutor/protocol";
import { t } from "../../lib/i18n";

type Learned = { node: LearnedNode; msg: string; fresh: boolean };
type Answer = { msg: string; right: boolean; n: number };

export function SessionNotes(props: { messages: Message[]; onJump: (id: string) => void }) {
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
      const c = m.role === "user" ? (m.body as UserBody).choice : undefined;
      if (!c || c.correct === null || c.correct === undefined) continue;
      let a = kept.get(m.id);
      if (!a) kept.set(m.id, (a = { msg: m.id, right: c.correct, n: out.length + 1 }));
      out.push(a);
    }
    return out;
  });
  const rights = () => answers().filter((a) => a.right).length;

  return (
    <aside class="side-notes" aria-label={t("Anotações da sessão")}>
      <h4>{t("Anotações")}</h4>

      <section>
        <h5>
          {t("Aprendido nesta sessão")}
          <Show when={learned().length}>
            <span class="mono">{learned().length}</span>
          </Show>
        </h5>
        <Show when={learned().length} fallback={<p class="notes-empty">{t("Cada ideia que você firmar aqui entra no seu grafo e fica anotada nesta margem.")}</p>}>
          <ol class="notes-learned">
            <For each={learned()}>
              {(e) => (
                <li classList={{ fresh: e.fresh }}>
                  <button onClick={() => props.onJump(e.msg)} title={t("Ver onde foi")}>
                    <b>
                      <span class="hl-mint" data-word={e.node.label}>
                        {e.node.label}
                      </span>
                    </b>
                    <span>{e.node.statement}</span>
                  </button>
                </li>
              )}
            </For>
          </ol>
        </Show>
      </section>

      <Show when={answers().length}>
        <section>
          <h5>
            {t("Suas respostas")}
            <span class="mono">
              {rights()}/{answers().length}
            </span>
          </h5>
          <div class="notes-answers">
            <For each={answers()}>
              {(a) => (
                <button
                  class="ans-dot"
                  classList={{ right: a.right, wrong: !a.right }}
                  onClick={() => props.onJump(a.msg)}
                  title={a.right ? t("Resposta {n}: certa", { n: a.n }) : t("Resposta {n}: errada", { n: a.n })}
                  aria-label={a.right ? t("Resposta {n}: certa", { n: a.n }) : t("Resposta {n}: errada", { n: a.n })}
                />
              )}
            </For>
          </div>
        </section>
      </Show>
    </aside>
  );
}
