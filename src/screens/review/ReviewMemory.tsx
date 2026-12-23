// With nothing due, the review screen shows what's coming instead: how many ideas come back
// on each of the next two weeks, and the first few, by name. Everything here is already in the
// review schedule (reviews_due further ahead); nothing new is stored.
import { For, Show, createMemo, createResource } from "solid-js";
import { api } from "../../lib/ipc";
import { isoDay, navigate } from "../../lib/store";
import { locale, t } from "../../lib/i18n";

const DAYS = 14;
const DAY = 86_400_000;
const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
const dayMonth = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
const full = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" });

export function ReviewMemory() {
  const [ahead] = createResource(async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return { start: start.getTime(), cards: await api.reviewsDue(start.getTime() + DAYS * DAY, 500) };
  });

  const days = createMemo(() => {
    const a = ahead();
    if (!a) return [];
    const count = new Map<string, number>();
    for (const c of a.cards) {
      const k = isoDay(new Date(Math.max(c.due, a.start)));
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    return Array.from({ length: DAYS }, (_, i) => {
      const d = new Date(a.start + i * DAY);
      return { date: d, n: count.get(isoDay(d)) ?? 0, weekStart: d.getDay() === 1 };
    });
  });
  const most = () => Math.max(1, ...days().map((d) => d.n));
  const next = () => (ahead()?.cards ?? []).slice().sort((a, b) => a.due - b.due).slice(0, 4);

  return (
    <Show when={ahead()?.cards.length}>
      <section class="memory" aria-label={t("O que volta nas próximas duas semanas")}>
        <header>
          <h2>{t("Próximas duas semanas")}</h2>
          <span class="mono">{ahead()!.cards.length === 1 ? t("1 ideia volta") : t("{n} ideias voltam", { n: ahead()!.cards.length })}</span>
        </header>
        <div class="memory-days" role="list">
          <For each={days()}>
            {(d, i) => (
              <div
                class="memory-day"
                classList={{ empty: !d.n, week: d.weekStart && i() > 0 }}
                role="listitem"
                title={`${full.format(d.date)}: ${d.n === 1 ? t("1 ideia") : t("{n} ideias", { n: d.n })}`}
                style={{ "--h": `${(d.n / most()) * 100}%`, "--i": i() }}
              >
                <span class="memory-n mono">{d.n || ""}</span>
                <i />
                <span class="memory-w">{weekday.format(d.date)}</span>
              </div>
            )}
          </For>
        </div>

        <h3>{t("As primeiras a voltar")}</h3>
        <ul class="memory-next">
          <For each={next()}>
            {(c) => (
              <li>
                <button onClick={() => navigate({ name: "graph", focus: c.node.id })} title={t("Ver no grafo")}>
                  <b>{c.node.label}</b>
                  <span class="mono">{dayMonth.format(new Date(c.due))}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </section>
    </Show>
  );
}
