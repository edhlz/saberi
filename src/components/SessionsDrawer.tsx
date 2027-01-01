// Retractable sessions list, like the chat history in Claude or ChatGPT.
// It sits flush against the rail on the same canvas and slides closed to zero width.
import { For, Show, createEffect, createMemo, createSignal, on } from "solid-js";
import { glide } from "../lib/motion";
import type { Session } from "../lib/ipc";
import { PLAN, unpriced } from "../lib/tutor/models";
import { bucket, deleteSession, drawerOpen, formatSpent, navigate, newGoal, pref, route, sessions, setDrawerOpen, settings, stamp, usage } from "../lib/store";
import { Icon } from "./Icon";
import { PHASE_LABEL } from "./Message";
import { locale, t } from "../lib/i18n";

const ORDER = [t("Hoje"), t("Ontem"), t("Últimos 7 dias"), t("Últimos 30 dias"), t("Mais antigas")];
const NO_SUBJECT = t("Sem matéria");

/** The list in date buckets, or by the subject each session is filed under. */
const [groupBy, setGroupBy] = pref<"date" | "subject">("drawer.group", "date");

/** Up to the width where the list opens over the screen instead of beside it (drawer.css). */
export const narrow = matchMedia("(max-width: 1100px)");

export const phaseOf = (s: Session) => (s.mode === "practice" ? "practice" : s.phase);
export const phaseText = (s: Session) => (s.mode === "practice" ? t("Prática") : PHASE_LABEL[s.phase]);
export const msgCount = (n: number) => (n === 1 ? "1 mensagem" : `${n} mensagens`);

export function SessionsDrawer() {
  /** A model in use is paid by the token and has no price: the cost isn't known. */
  const noPrice = () => !!settings() && unpriced(settings()!).length > 0;
  const [q, setQ] = createSignal("");

  const groups = createMemo(() => {
    const n = q().trim().toLowerCase();
    const list = n
      ? sessions().filter((s) => `${s.title} ${s.goal} ${s.subject ?? ""}`.toLowerCase().includes(n))
      : sessions();
    const bySubject = groupBy() === "subject";
    const by = new Map<string, Session[]>();
    for (const s of list) {
      const b = bySubject ? (s.subject ?? NO_SUBJECT) : bucket(s.updated_at);
      if (!by.has(b)) by.set(b, []);
      by.get(b)!.push(s);
    }
    const keys = bySubject
      ? [...by.keys()].filter((k) => k !== NO_SUBJECT).sort((a, b) => a.localeCompare(b, locale)).concat(by.has(NO_SUBJECT) ? [NO_SUBJECT] : [])
      : ORDER.filter((k) => by.has(k));
    return keys.map((k) => ({ label: k, items: by.get(k)! }));
  });

  const current = () => {
    const r = route();
    return r.name === "session" ? r.id : null;
  };

  function remove(s: Session, e: MouseEvent) {
    e.stopPropagation();
    deleteSession(s);
  }

  // Opening a session gives it the whole screen: the list folds away.
  const open = (id: string) => {
    setDrawerOpen(false);
    navigate({ name: "session", id });
  };

  // Folded away with the keyboard inside it, the focus goes back to the button that opens it.
  let aside!: HTMLElement;
  createEffect(
    on(drawerOpen, (open) => {
      if (!open && aside.contains(document.activeElement)) document.getElementById("sessions-toggle")?.focus();
    }),
  );

  return (
    <aside
      ref={aside}
      class="drawer"
      id="sessions"
      aria-label={t("Sessões")}
      classList={{ open: drawerOpen() }}
      // Closed it's only folded to no width: inert keeps the keyboard and screen readers out.
      inert={!drawerOpen()}
      // In a narrow window the list lies over the screen: the dimmed part closes it, and so does Esc.
      onClick={(e) => e.target === e.currentTarget && setDrawerOpen(false)}
      onKeyDown={(e) => e.key === "Escape" && narrow.matches && setDrawerOpen(false)}
    >
      <div class="drawer-inner">
        <header class="drawer-head" data-tauri-drag-region>
          <span>{t("Sessões")}</span>
          <button class="icon-btn" onClick={() => setDrawerOpen(false)} title={t("Recolher (Ctrl+B)")} aria-label={t("Recolher sessões")}>
            <Icon name="sidebar" size={17} />
          </button>
        </header>

        <button class="new-goal" onClick={newGoal}>
          <Icon name="plus" size={16} />
          {t("Novo objetivo")}
          <kbd>Ctrl N</kbd>
        </button>

        <label class="drawer-search">
          <Icon name="search" size={14} />
          <input placeholder={t("Filtrar sessões")} value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
        </label>
        <div class="seg drawer-group" ref={glide} role="radiogroup" aria-label={t("Agrupar sessões")}>
          <button role="radio" aria-checked={groupBy() === "date"} classList={{ on: groupBy() === "date" }} onClick={() => setGroupBy("date")}>
            {t("Por data")}
          </button>
          <button role="radio" aria-checked={groupBy() === "subject"} classList={{ on: groupBy() === "subject" }} onClick={() => setGroupBy("subject")}>
            {t("Por matéria")}
          </button>
        </div>

        <div class="drawer-list">
          <Show
            when={groups().length}
            fallback={
              <p class="drawer-empty">
                {sessions().length ? t("Nenhuma sessão com esse texto.") : t("Suas sessões aparecem aqui. Comece escrevendo um objetivo.")}
              </p>
            }
          >
            <For each={groups()}>
              {(g) => (
                <section>
                  <h2>{g.label}</h2>
                  <For each={g.items}>
                    {(s) => (
                      <div
                        class="drawer-item"
                        classList={{ active: current() === s.id }}
                        role="button"
                        tabIndex={0}
                        title={s.goal}
                        onClick={() => open(s.id)}
                        onKeyDown={(e) => e.key === "Enter" && open(s.id)}
                      >
                        <span class="di-title">{s.title}</span>
                        <span class="di-meta">
                          <i class={`dot ${phaseOf(s)}`} />
                          {phaseText(s)} · {msgCount(s.message_count)}
                          <span class="di-time">{stamp(s.updated_at)}</span>
                        </span>
                        <button class="di-del" title={t("Apagar sessão")} aria-label={t("Apagar {title}", { title: s.title })} onClick={(e) => remove(s, e)}>
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    )}
                  </For>
                </section>
              )}
            </For>
          </Show>
        </div>

        <footer class="drawer-foot">
          {sessions().length} {sessions().length === 1 ? t("sessão") : t("sessões")}
          {/* Dollars only mean something on one's own key, in development. */}
          <Show when={settings()?.teacher.provider_id !== PLAN && (usage()?.total_cost || !noPrice())}>{" "}{t("· {cost} gastos", { cost: formatSpent(usage()?.total_cost ?? 0, noPrice()) })}</Show>
        </footer>
      </div>
    </aside>
  );
}
