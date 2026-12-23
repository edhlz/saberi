// A session's own tools: one menu with the subject it's filed under and its export, and the
// line that says where things stood when the learner comes back to it.
import { For, Show, createSignal } from "solid-js";
import { Presence } from "../../lib/motion";
import { api, type Message, type Session } from "../../lib/ipc";
import { sessionMarkdown } from "../../lib/study/export";
import { ago, graph, refreshLibrary, refreshReviews, sessions } from "../../lib/store";
import { daysUntil, examDate, examIn, fromInput, toInput } from "../../lib/study/deadline";
import { Icon } from "../../components/Icon";
import { createPopover } from "../../components/Popover";
import { locale, t } from "../../lib/i18n";

/** Every subject in use, most used first. */
export const subjects = () => {
  const count = new Map<string, number>();
  for (const s of sessions()) if (s.subject) count.set(s.subject, (count.get(s.subject) ?? 0) + 1);
  return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || a.localeCompare(b, locale));
};

/** The session's less frequent tools, behind one button in its bar: the subject it's filed
 * under, and the export. The subject opens its own list in the same menu. */
export function SessionMenu(props: {
  session: Session;
  messages: Message[];
  onSubject: (subject: string | null) => void;
  onExam: (at: number | null) => void;
}) {
  const pop = createPopover();
  const [view, setView] = createSignal<"main" | "subject" | "exam">("main");
  const [day, setDay] = createSignal("");
  const [q, setQ] = createSignal("");
  const [saved, setSaved] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  let input: HTMLInputElement | undefined;

  const close = () => {
    pop.setOpen(false);
    setView("main");
    setQ("");
  };
  const matches = () => {
    const n = q().trim().toLowerCase();
    return subjects().filter((s) => s !== props.session.subject && (!n || s.toLowerCase().includes(n)));
  };
  const fresh = () => {
    const n = q().trim();
    return n && !subjects().some((s) => s.toLowerCase() === n.toLowerCase()) ? n : null;
  };

  async function setSubject(subject: string | null) {
    close();
    await api.sessionSetSubject(props.session.id, subject);
    props.onSubject(subject);
    refreshLibrary();
  }

  async function setExam(at: number | null) {
    close();
    await api.sessionSetExam(props.session.id, at);
    props.onExam(at);
    refreshLibrary();
    refreshReviews();
  }
  /** Tomorrow, for the date input's lower bound: an exam is set ahead. */
  const tomorrow = () => toInput(Date.now() + 86_400_000);
  const upcoming = () => props.session.exam_at !== null && daysUntil(props.session.exam_at) >= 0;

  async function markdown() {
    close();
    setError(null);
    const ideas = graph().nodes.filter((n) => n.session_id === props.session.id);
    try {
      setSaved(await api.exportSave(`${props.session.title}.md`, sessionMarkdown(props.session, props.messages, ideas)));
      setTimeout(() => setSaved(null), 6000);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div class="export" ref={pop.ref}>
      <button
        class="status-pill more-pill"
        onClick={() => (pop.open() ? close() : pop.setOpen(true))}
        title={t("Matéria, data da prova e exportar")}
        aria-label={t("Mais opções da sessão")}
        aria-expanded={pop.open()}
        aria-haspopup="menu"
      >
        <Icon name="more" size={15} />
      </button>
      <Presence when={pop.open()}>
        <Show
          when={view() !== "exam"}
          fallback={
            <div class="menu subject-menu exam-menu">
              <label class="exam-field">
                <span>{t("Quando é a prova?")}</span>
                <input
                  ref={input}
                  type="date"
                  min={tomorrow()}
                  value={day()}
                  // WebKitGTK's date field fires change, not input, as the date is picked.
                  onInput={(e) => setDay(e.currentTarget.value)}
                  onChange={(e) => setDay(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && fromInput(e.currentTarget.value)) {
                      e.preventDefault();
                      setExam(fromInput(e.currentTarget.value));
                    }
                  }}
                />
              </label>
              <p class="exam-note">{t("As ideias desta sessão voltam para revisão até a véspera, e o tutor dimensiona o plano para caber no tempo.")}</p>
              <div class="exam-actions">
                <Show when={props.session.exam_at !== null}>
                  <button class="btn ghost small" onClick={() => setExam(null)}>
                    {t("Tirar a data")}
                  </button>
                </Show>
                <button class="btn small primary" disabled={!fromInput(day())} onClick={() => setExam(fromInput(day()))}>
                  {t("Salvar")}
                </button>
              </div>
            </div>
          }
        >
        <Show
          when={view() === "subject"}
          fallback={
            <div class="menu export-menu" role="menu">
              <button
                role="menuitem"
                onClick={() => {
                  setView("subject");
                  requestAnimationFrame(() => input?.focus());
                }}
              >
                <span class="export-icon">
                  <Icon name="folder" size={16} />
                </span>
                <span class="export-text">
                  <b>{t("Matéria")}</b>
                  <small>{props.session.subject ?? t("Sem matéria: escolha uma para agrupar as sessões")}</small>
                </span>
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  setDay(props.session.exam_at !== null ? toInput(props.session.exam_at) : "");
                  setView("exam");
                  requestAnimationFrame(() => input?.focus());
                }}
              >
                <span class="export-icon">
                  <Icon name="calendar" size={16} />
                </span>
                <span class="export-text">
                  <b>{t("Data da prova")}</b>
                  <small>
                    {upcoming()
                      ? `${examDate(props.session.exam_at!)} · ${examIn(props.session.exam_at!)}`
                      : t("O tutor ajusta o ritmo e as revisões voltam antes dela")}
                  </small>
                </span>
              </button>
              <hr />
              <button role="menuitem" onClick={markdown}>
                <span class="export-icon">
                  <Icon name="fileText" size={16} />
                </span>
                <span class="export-text">
                  <b>{t("Exportar em Markdown")}</b>
                  <small>{t("A conversa, o plano e as ideias em texto. Abre no Obsidian, Notion e afins.")}</small>
                </span>
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  close();
                  window.print();
                }}
              >
                <span class="export-icon">
                  <Icon name="printer" size={16} />
                </span>
                <span class="export-text">
                  <b>{t("Imprimir ou PDF")}</b>
                  <small>{t("A conversa como na tela, com as fórmulas. Para um PDF, escolha \"Salvar como PDF\" na impressão.")}</small>
                </span>
              </button>
            </div>
          }
        >
          <div class="menu subject-menu">
            <input
              ref={input}
              placeholder={t("Matéria, ex.: Cálculo I")}
              value={q()}
              onInput={(e) => setQ(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const pick = fresh() ?? matches()[0];
                  if (pick) setSubject(pick);
                }
              }}
            />
            <Show when={fresh()}>
              {(n) => (
                <button onClick={() => setSubject(n())}>
                  <span>
                    {t("Criar")}{" "}<b>{n()}</b>
                  </span>
                  <Icon name="plus" size={14} />
                </button>
              )}
            </Show>
            <For each={matches()}>
              {(s) => (
                <button onClick={() => setSubject(s)}>
                  <span>{s}</span>
                </button>
              )}
            </For>
            <Show when={props.session.subject}>
              <button class="subject-clear" onClick={() => setSubject(null)}>
                <span>{t("Tirar da matéria")}</span>
                <Icon name="x" size={14} />
              </button>
            </Show>
          </div>
        </Show>
        </Show>
      </Presence>
      <Show when={saved() || error()}>
        <span class="export-done" classList={{ bad: !!error() }} role="status">
          {error() ?? t("Salvo em {replace}", { replace: saved()!.replace(/^.*[\\/](?=[^\\/]+[\\/][^\\/]+$)/, "") })}
        </span>
      </Show>
    </div>
  );
}

/** Back after a while: this long since the last message. */
const AWAY_MS = 2 * 3_600_000;

/** Where the session stood, for a learner coming back to it: one line, the step it's on and
 * a way back in. The map beside it already has the rest. */
export function ResumeCard(props: { session: Session; messages: Message[]; waiting: boolean; onContinue: () => void }) {
  const [dismissed, setDismissed] = createSignal(false);
  const last = () => props.messages[props.messages.length - 1];
  const show = () =>
    !dismissed() && props.session.phase !== "done" && props.messages.length >= 3 && !!last() && Date.now() - last()!.created_at > AWAY_MS;
  const current = () => props.session.plan?.nodes.find((n) => n.status === "current");

  return (
    <Show when={show()}>
      <section class="resume" aria-label={t("Onde você parou")}>
        <Icon name="clock" size={15} />
        <p>
          <Show when={current()} fallback={<b>{t("Onde você parou")}</b>}>
            {(c) => (
              <>
                {t("Você parou em")}{" "}<b>{c().label}</b>
              </>
            )}
          </Show>
          <span>{t("última mensagem {ago}", { ago: ago(last()!.created_at) })}</span>
        </p>
        <button
          class="btn small primary"
          onClick={() => {
            setDismissed(true);
            props.onContinue();
          }}
        >
          {props.waiting ? t("Responder") : t("Continuar")}
          <Icon name="arrowRight" size={14} />
        </button>
      </section>
    </Show>
  );
}
