// Under the home screen's prompt, side by side so it fits without scrolling: what to
// continue, today (the streak, the weeks behind it, what's due), and what to look after
// (the notebook of mistakes, confidence against right answers), when there is any.
import { For, Show, createMemo, onMount } from "solid-js";
import { ENOUGH, calibration, loadCalibration, type Level } from "../../lib/tutor/calibration";
import type { Session } from "../../lib/ipc";
import { ACTIVITY_WEEKS, activity, ago, dateLong, deleteSession, graph, isoDay, navigate, note, pickPdf, reviewStats, sessions, setDrawerOpen } from "../../lib/store";
import { MIN_IDEAS } from "../../lib/study/exam";
import { Icon } from "../../components/Icon";
import { blocks } from "../../blocks";
import { phaseOf, phaseText } from "../../components/SessionsDrawer";
import { locale, t } from "../../lib/i18n";
import { daysUntil, examDate, examIn, upcomingExams } from "../../lib/study/deadline";

/** As many as fit beside today's column. */
const SHOWN = 5;

/** Steps done out of the plan's steps, leaving out what the learner already knew. */
function progress(s: Session) {
  const steps = s.plan?.nodes.filter((n) => n.status !== "known") ?? [];
  return steps.length ? { done: steps.filter((n) => n.status === "done").length, of: steps.length } : null;
}

export function ContinueColumn(props: { starters: string[]; onStarter: (goal: string) => void }) {
  const shown = () => sessions().slice(0, SHOWN);
  return (
    <section class="board-col continue">
      <header>
        <h2>{sessions().length ? t("Continuar") : t("Ideias para começar")}</h2>
        <Show when={sessions().length > SHOWN}>
          <button class="link" onClick={() => setDrawerOpen(true)}>
            {t("Ver todas ({length})", { length: sessions().length })}
          </button>
        </Show>
      </header>

      <For each={shown()}>
        {(s) => {
          const p = () => progress(s);
          return (
            <div class="cont-row">
              <button class="cont-main" onClick={() => navigate({ name: "session", id: s.id })}>
                <i class={`dot ${phaseOf(s)}`} />
                <span class="cont-text">
                  <span class="cont-title">{s.title}</span>
                  <span class="cont-meta">
                    <Show when={s.subject}>
                      <span class="cont-subject">{s.subject}</span>
                    </Show>
                    {phaseText(s)}
                    <Show when={p()}>{(x) => t(" · {done} de {of} passos", { done: x().done, of: x().of })}</Show> · {ago(s.updated_at)}
                  </span>
                </span>
                <Show when={p()}>
                  {(x) => (
                    <span class="cont-bar" aria-hidden="true">
                      <i style={{ width: `${(x().done / x().of) * 100}%` }} />
                    </span>
                  )}
                </Show>
              </button>
              <button class="cont-del icon-btn" title={t("Apagar sessão")} aria-label={t("Apagar {title}", { title: s.title })} onClick={() => deleteSession(s)}>
                <Icon name="trash" size={13} />
              </button>
            </div>
          );
        }}
      </For>

      {/* Until there are a few sessions, goals to start from fill the column. */}
      <Show when={sessions().length < 3}>
        <Show when={sessions().length}>
          <h3 class="board-sub">{t("Ou comece algo novo")}</h3>
        </Show>
        <For each={props.starters.slice(0, SHOWN - Math.min(sessions().length, 2))}>
          {(t) => (
            <button class="cont-row starter-row" onClick={() => props.onStarter(t)}>
              <Icon name="sparkle" size={14} />
              <span class="cont-title">{t}</span>
              <Icon name="arrowRight" size={13} class="go" />
            </button>
          )}
        </For>
        <button class="cont-row starter-row" onClick={pickPdf}>
          <Icon name="attach" size={14} />
          <span class="cont-title">{t("Estudar a partir de um PDF seu")}</span>
          <Icon name="arrowRight" size={13} class="go" />
        </button>
      </Show>
    </section>
  );
}

const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
/** 0 to 4: none, a little, some, a lot, a big day. */
const level = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 6 ? 2 : n <= 14 ? 3 : 4);

export function TodayPanel() {
  // Weeks run Sunday to Saturday, one column each, the current one last.
  const weeks = createMemo(() => {
    const by = new Map(activity()?.days.map((d) => [d.day, d]) ?? []);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - today.getDay() - (ACTIVITY_WEEKS - 1) * 7);
    return Array.from({ length: ACTIVITY_WEEKS }, (_, w) =>
      Array.from({ length: 7 }, (_, d) => {
        const date = new Date(start);
        date.setDate(start.getDate() + w * 7 + d);
        const day = by.get(isoDay(date));
        const parts = [];
        if (day?.messages) parts.push(day.messages === 1 ? t("1 resposta") : t("{messages} respostas", { messages: day.messages }));
        if (day?.reviews) parts.push(day.reviews === 1 ? t("1 revisão") : t("{reviews} revisões", { reviews: day.reviews }));
        return {
          future: date > today,
          today: date.getTime() === today.getTime(),
          level: level((day?.reviews ?? 0) + (day?.messages ?? 0)),
          title: `${fmt.format(date)}: ${parts.join(", ") || t("sem estudo")}`,
        };
      }),
    );
  });

  const a = () => activity();
  const streak = () => a()?.streak ?? 0;
  const due = () => reviewStats()?.due ?? 0;

  return (
    <section class="board-col today">
      <header>
        <h2>{t("Hoje")}</h2>
        <Show when={(a()?.best ?? 0) > 1}>
          <span class="board-aside">{t("Recorde: {best} dias", { best: a()!.best })}</span>
        </Show>
      </header>

      <div class="today-streak">
        <span class="streak-flame" classList={{ lit: !!a()?.today }}>
          <Icon name="flame" size={18} />
        </span>
        <div>
          <b>{streak() === 1 ? t("1 dia seguido") : t("{streak} dias seguidos", { streak: streak() })}</b>
          <p>
            {a()?.today
              ? t("Hoje já conta. Volte amanhã para continuar.")
              : streak()
                ? t("Estude hoje para não perder a sequência.")
                : t("Responda numa sessão ou revise uma ideia para começar.")}
          </p>
        </div>
      </div>

      <div class="today-map" role="img" aria-label={t("Dias de estudo nas últimas {weeks} semanas", { weeks: ACTIVITY_WEEKS })}>
        <For each={weeks()}>
          {(week) => (
            <div>
              <For each={week}>{(c) => <i class={`l${c.level}`} classList={{ future: c.future, now: c.today }} title={c.future ? undefined : c.title} />}</For>
            </div>
          )}
        </For>
      </div>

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

      <Show when={graph().nodes.length >= MIN_IDEAS}>
        <button class="today-exam-link" onClick={() => navigate({ name: "exam" })}>
          <Icon name="timer" size={14} />
          {t("Fazer um simulado")}
          <Icon name="arrowRight" size={13} class="go" />
        </button>
      </Show>
    </section>
  );
}

/** Feature blocks' home panels (blocks/, `panel`): the notebook of mistakes, and any added; then
 * the calibration. Each shows itself only when it has something, and with none the column goes. */
export function SidePanels() {
  return (
    <div class="board-side">
      <For each={blocks().filter((b) => b.panel)}>{(b) => b.panel!()}</For>
      <Calibration />
    </div>
  );
}

const pct = (l: Level) => Math.round((l.right / l.answers) * 100);

/** What one sentence can say about how sure they were against how often they were right. */
function reading(levels: Level[]): string | null {
  const [low, , high] = levels;
  if (high.answers >= 3 && pct(high) < 70) return t("Quando tem certeza, você ainda erra {wrong} em cada 10. Vale conferir a conta antes de responder.", { wrong: Math.round(10 - pct(high) / 10) });
  if (low.answers >= 3 && pct(low) >= 60) return t("Quando diz que não sabe bem, você acerta {pct}%: sabe mais do que pensa.", { pct: pct(low) });
  if (high.answers >= 3 && pct(high) >= 85) return t("Quando você tem certeza, costuma estar certo.");
  return null;
}

/** How sure the learner says they are against how often they are right, once there's enough of it. */
function Calibration() {
  onMount(() => setTimeout(() => loadCalibration().catch(note("calibration")), 1500));
  const levels = () => calibration();
  const enough = () => (levels()?.reduce((n, l) => n + l.answers, 0) ?? 0) >= ENOUGH;
  return (
    <Show when={enough() && levels()}>
      {(ls) => (
        <div class="calib">
          <h3>{t("Sua confiança e seus acertos")}</h3>
          <For each={ls().filter((l) => l.answers > 0)}>
            {(l) => (
              <div class="calib-row" title={t("{right} de {answers} certas", { right: l.right, answers: l.answers })}>
                <span>{l.label}</span>
                <span class="calib-bar">
                  <i style={{ width: `${pct(l)}%` }} />
                </span>
                <b>{pct(l)}%</b>
              </div>
            )}
          </For>
          <Show when={reading(ls())}>{(r) => <p>{r()}</p>}</Show>
          <small>{t("Das questões de múltipla escolha das suas sessões.")}</small>
        </div>
      )}
    </Show>
  );
}
