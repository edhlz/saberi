// The notebook of mistakes on the home screen: the misconceptions the tutor named, open until a
// check on them goes right. Practising them starts a practice session aimed at them.
import { For, Show, createEffect, createSignal, on } from "solid-js";
import { api, type Mistake } from "../../lib/ipc";
import { ago, navigate, refreshLibrary, report, sessions } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { PenMark } from "../../components/PenMark";
import { t } from "../../lib/i18n";

/** Open misconceptions shown; the rest wait behind "see all". */
const SHOWN = 2;

/** A practice session aimed at these mistakes. */
export async function practiseMistakes(picked: Mistake[]) {
  const goal = t("Corrigir meus erros: {list}", { list: picked.map((m) => m.label).join("; ") });
  const s = await api.sessionCreate(t("Caderno de erros"), goal, "practice", []);
  await api.messageAdd(s.id, "user", { text: goal });
  refreshLibrary();
  navigate({ name: "session", id: s.id });
}

export function Notebook() {
  const [list, setList] = createSignal<Mistake[]>([]);
  const [all, setAll] = createSignal(false);
  const [starting, setStarting] = createSignal(false);
  // With the sessions: a mistake goes with the last one it was seen in, and comes back with it.
  createEffect(
    on(sessions, () => {
      api.mistakesList().then(setList).catch(report(t("Não consegui abrir o caderno de erros.")));
    }),
  );
  const open = () => list().filter((m) => !m.fixed_at);
  const fixed = () => list().length - open().length;

  async function practise() {
    if (!open().length || starting()) return;
    setStarting(true);
    try {
      await practiseMistakes(open().slice(0, 4));
    } finally {
      setStarting(false);
    }
  }

  /** "Já entendi": the learner closes it themself. */
  async function close(m: Mistake) {
    // Shown closed only once it is.
    try {
      await api.mistakesUpsert(null, [{ id: m.id, fixed: true }]);
    } catch (e) {
      return report(t("Não consegui marcar o erro como entendido. Tente de novo."))(e);
    }
    setList(list().map((x) => (x.id === m.id ? { ...x, fixed_at: Date.now() } : x)));
  }

  return (
    <Show when={list().length}>
      <section class="board-col mistakes">
        <h2>
          {t("Caderno de erros")}
          <Show when={fixed()}>
            <span class="mistakes-fixed">{fixed() === 1 ? t("1 superado") : t("{n} superados", { n: fixed() })}</span>
          </Show>
        </h2>
        <Show when={open().length} fallback={<p class="mistakes-empty">{t("Nenhum erro em aberto. Os que o tutor notar aparecem aqui.")}</p>}>
          <div class="mistake-list" classList={{ all: all() }}>
            <For each={all() ? open() : open().slice(0, SHOWN)}>
              {(m) => (
                <div class="mistake-row" title={m.detail ? `${m.label}\n${m.detail}` : m.label}>
                  <PenMark kind="brace" />
                  <span>
                    <b>{m.label}</b>
                    <small>
                      {m.seen === 1 ? t("visto 1 vez") : t("visto {n} vezes", { n: m.seen })} · {ago(m.last_seen)}
                    </small>
                  </span>
                  <button class="icon-btn" onClick={() => close(m)} title={t("Já entendi")} aria-label={t("Já entendi: {label}", { label: m.label })}>
                    <Icon name="check" size={13} />
                  </button>
                </div>
              )}
            </For>
          </div>
          <div class="mistakes-actions">
            <Show when={open().length > SHOWN}>
              <button class="link" onClick={() => setAll(!all())}>
                {all() ? t("Mostrar menos") : t("Ver todos ({n})", { n: open().length })}
              </button>
            </Show>
            <button class="btn small" disabled={starting()} onClick={practise}>
              <Icon name="dumbbell" size={13} />
              {t("Praticar esses erros")}
            </button>
          </div>
        </Show>
      </section>
    </Show>
  );
}
