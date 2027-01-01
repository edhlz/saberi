// Two more readings on the progress screen: the days studied, week by week, and how sure the
// learner says they are against how often they're right.
import { For, Show, createMemo, onMount } from "solid-js";
import { ENOUGH, calibration, loadCalibration, type Level } from "../../lib/tutor/calibration";
import { ACTIVITY_WEEKS, activity, isoDay, note } from "../../lib/store";
import { locale, t } from "../../lib/i18n";

const fmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
/** 0 to 4: none, a little, some, a lot, a big day. */
const level = (n: number) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 6 ? 2 : n <= 14 ? 3 : 4);

/** The days studied in the last weeks: the darker the day, the less was done. */
export function StudyDays() {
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

  return (
    <div class="study-days" role="img" aria-label={t("Dias de estudo nas últimas {weeks} semanas", { weeks: ACTIVITY_WEEKS })}>
      <For each={weeks()}>
        {(week) => (
          <div>
            <For each={week}>{(c) => <i class={`l${c.level}`} classList={{ future: c.future, now: c.today }} title={c.future ? undefined : c.title} />}</For>
          </div>
        )}
      </For>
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
export function Calibration() {
  onMount(() => loadCalibration().catch(note("calibration")));
  const levels = () => calibration();
  const enough = () => (levels()?.reduce((n, l) => n + l.answers, 0) ?? 0) >= ENOUGH;
  return (
    <Show when={enough() && levels()}>
      {(ls) => (
        <div class="calib">
          <h3>{t("Quanto você acerta quando diz que…")}</h3>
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
        </div>
      )}
    </Show>
  );
}
