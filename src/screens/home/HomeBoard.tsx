// Under the home screen's prompt: the other lessons, and beside them today (what's due, exams
// ahead, the streak in a line) and the notebook of mistakes, when there is any.
import { For, Show } from "solid-js";
import { activity, ago, dateLong, deleteSession, graph, navigate, pickPdf, reviewStats, sessions, setDrawerOpen } from "../../lib/store";
import { MIN_IDEAS } from "../../lib/study/exam";
import { run } from "../../lib/study/examRun";
import { Icon } from "../../components/Icon";
import { PenMark } from "../../components/PenMark";
import { blocks } from "../../blocks";
import { phaseText } from "../../components/SessionsDrawer";
import { t } from "../../lib/i18n";
import { daysUntil, examDate, examIn, upcomingExams } from "../../lib/study/deadline";

/** As many as fit beside today's column. */
const SHOWN = 4;

/** The lessons other than the one the screen opens with; until there are a few, goals to start from. */
export function SessionList(props: { except?: string; starters: string[]; onStarter: (goal: string) => void }) {
  const rest = () => sessions().filter((s) => s.id !== props.except);
  return (
    <section class="board-col">
      <h2>
        {rest().length ? (props.except ? t("Outras sessões") : t("Suas sessões")) : t("Ideias para começar")}
        <Show when={rest().length > SHOWN}>
          <button class="link" onClick={() => setDrawerOpen(true)}>
            {t("Ver todas ({length})", { length: sessions().length })}
          </button>
        </Show>
      </h2>

      <For each={rest().slice(0, SHOWN)}>
        {(s) => (
          <div class="cont-row">
            <button class="cont-main" onClick={() => navigate({ name: "session", id: s.id })}>
              <span class="cont-title">
                {s.title}
                <Show when={s.phase === "done"}>
                  <PenMark kind="done" label={phaseText(s)} seed={s.id} />
                </Show>
              </span>
              <span class="cont-meta">{s.subject}</span>
              <span class="cont-meta cont-when">{ago(s.updated_at)}</span>
            </button>
            <button class="cont-del icon-btn" title={t("Apagar sessão")} aria-label={t("Apagar {title}", { title: s.title })} onClick={() => deleteSession(s)}>
              <Icon name="trash" size={13} />
            </button>
          </div>
        )}
      </For>

      <Show when={rest().length < 2}>
        <Show when={rest().length}>
          <h3 class="board-sub">{t("Ou comece algo novo")}</h3>
        </Show>
        <For each={props.starters}>
          {(goal) => (
            <button class="cont-row starter-row" onClick={() => props.onStarter(goal)}>
              <span class="cont-title">{goal}</span>
              <Icon name="arrowRight" size={13} class="go" />
            </button>
          )}
        </For>
        <button class="cont-row starter-row" onClick={pickPdf}>
          <span class="cont-title">{t("Estudar a partir de um PDF seu")}</span>
          <Icon name="arrowRight" size={13} class="go" />
        </button>
      </Show>
    </section>
  );
}

export function TodayPanel() {
  const a = () => activity();
  const streak = () => a()?.streak ?? 0;
  const due = () => reviewStats()?.due ?? 0;

  return (
    <section class="board-col today">
      <h2>{t("Hoje")}</h2>

      <button class="today-review" classList={{ due: due() > 0 }} onClick={() => navigate({ name: "review" })}>
        <Icon name="repeat" size={15} />
        <span>
          <b>{due() ? (due() === 1 ? t("1 ideia para revisar") : t("{due} ideias para revisar", { due: due() })) : t("Revisão em dia")}</b>
          <small>
            {due()
              ? t("Leva poucos minutos.")
              : reviewStats()?.next_due
                ? t("Próxima em {dateLong}.", { dateLong: dateLong(reviewStats()!.next_due!) })
                : t("O que você aprende nas sessões volta aqui.")}
          </small>
        </span>
        <Show when={due()}>
          <span class="today-go">
            {t("Revisar")}
            <Icon name="arrowRight" size={13} />
          </span>
        </Show>
      </button>

      <Show when={upcomingExams().length}>
        <div class="today-exams">
          <For each={upcomingExams().slice(0, 3)}>
            {(s) => (
              <button class="today-exam" classList={{ near: daysUntil(s.exam_at) <= 3 }} onClick={() => navigate({ name: "session", id: s.id })}>
                <Icon name="calendar" size={15} />
                <span>
                  <b>{examIn(s.exam_at)}</b>
                  <small>
                    {s.subject ? `${s.subject} · ` : ""}
                    {s.title} · {examDate(s.exam_at)}
                  </small>
                </span>
              </button>
            )}
          </For>
        </div>
      </Show>

      <Show when={graph().nodes.length >= MIN_IDEAS || run()}>
        <button class="today-exam-link" onClick={() => navigate({ name: "exam" })}>
          <Icon name="timer" size={14} />
          {run() ? t("Continuar o simulado") : t("Fazer um simulado")}
          <Show when={run()}>
            {(r) => <small class="mono">{t("{n} de {total}", { n: r().items.filter((i) => i.picked !== null).length, total: r().items.length })}</small>}
          </Show>
          <Icon name="arrowRight" size={13} class="go" />
        </button>
      </Show>

      <p class="today-streak">
        {a()?.today
          ? streak() === 1
            ? t("1 dia seguido. Hoje já conta.")
            : t("{streak} dias seguidos. Hoje já conta.", { streak: streak() })
          : streak()
            ? streak() === 1
              ? t("1 dia seguido até ontem. Estude hoje para continuar.")
              : t("{streak} dias seguidos até ontem. Estude hoje para continuar.", { streak: streak() })
            : t("Responda numa sessão ou revise uma ideia para começar.")}
      </p>
    </section>
  );
}

/** Feature blocks' home panels (blocks/, `panel`): the notebook of mistakes, and any added. Each
 * shows itself only when it has something. */
export function SidePanels() {
  return <For each={blocks().filter((b) => b.panel)}>{(b) => b.panel!()}</For>;
}
