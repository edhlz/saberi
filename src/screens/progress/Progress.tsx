// How studying is going, over time: whether the ideas are kept as well as spaced review predicts,
// whether stated confidence follows accuracy, how firmly each subject is held now, and the mock
// exams taken. Everything comes from what the app already records.
import { For, Show, createMemo, createResource, createSignal, type JSX } from "solid-js";
import { api, type Exam, type Progress } from "../../lib/ipc";
import { clock } from "../../lib/study/exam";
import { activity, dateLong, graph, navigate, newGoal } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { Mascot } from "../../components/Mascot";
import { Skeleton } from "../../components/Skeleton";
import { TopBar, homeCrumb } from "../../components/TopBar";
import { locale, t } from "../../lib/i18n";
import { Calibration, StudyDays } from "./Habits";
import { run } from "../../lib/study/examRun";

const DAY = 86_400_000;
const WEEKS = 12;
const MONTHS = 6;
/** Fewer answers than this in a week or month show no point: one or two say little. */
const FEW = 3;
/** The two series: what held, in the colour of what's firm, against what was expected, in plain
 * grey and dashed, so they're told apart without colour. */
const KEPT = "var(--green)";
const PREDICTED = "var(--fg-2)";

/** On a phone the chart shrinks to fit: fewer dates, in larger type (progress.css). */
const PHONE = matchMedia("(max-width: 760px)");

const pct = (x: number) => `${Math.round(x * 100)}%`;
const weekFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
const monthFmt = new Intl.DateTimeFormat(locale, { month: "short" });

interface Point {
  label: string;
  /** The bar (or first line): 0..1, null for no data. */
  a: number | null;
  /** The line: 0..1. */
  b: number | null;
  n: number;
}

function weekly(p: Progress): Point[] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay() - (WEEKS - 1) * 7);
  return Array.from({ length: WEEKS }, (_, w) => {
    const from = start.getTime() + w * 7 * DAY;
    const rows = p.reviews.filter(([at]) => at >= from && at < from + 7 * DAY);
    const predicted = rows.filter(([, , r]) => r !== null);
    return {
      label: weekFmt.format(new Date(from)),
      a: rows.length >= FEW ? rows.filter(([, rating]) => rating > 1).length / rows.length : null,
      b: predicted.length >= FEW ? predicted.reduce((s, [, , r]) => s + r!, 0) / predicted.length : null,
      n: rows.length,
    };
  });
}

function monthly(p: Progress): Point[] {
  const now = new Date();
  return Array.from({ length: MONTHS }, (_, i) => {
    const from = new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1 - i), 1).getTime();
    const to = new Date(now.getFullYear(), now.getMonth() - (MONTHS - 2 - i), 1).getTime();
    const rows = p.answers.filter(([at]) => at >= from && at < to);
    const enough = rows.length >= FEW;
    return {
      label: monthFmt.format(new Date(from)),
      a: enough ? rows.filter(([, , right]) => right).length / rows.length : null,
      b: enough ? rows.reduce((s, [, c]) => s + c, 0) / rows.length / 100 : null,
      n: rows.length,
    };
  });
}

export function ProgressView() {
  const [data] = createResource(() => api.progress(Date.now() - 200 * DAY));
  const [exams] = createResource(api.examsList);

  const month = createMemo(() => {
    const p = data();
    if (!p) return null;
    const rows = p.reviews.filter(([at]) => at >= Date.now() - 30 * DAY);
    const predicted = rows.filter(([, , r]) => r !== null);
    return {
      reviews: rows.length,
      kept: rows.length ? rows.filter(([, r]) => r > 1).length / rows.length : null,
      predicted: predicted.length ? predicted.reduce((s, [, , r]) => s + r!, 0) / predicted.length : null,
    };
  });
  /** The month in one sentence: how much was remembered, and whether that was expected. */
  const saying = () => {
    const m = month()!;
    if (m.kept === null) return t("Você não revisou nada nos últimos 30 dias.");
    const p = pct(m.kept);
    if (m.predicted === null) return t("Você lembrou {p} do que revisou nos últimos 30 dias.", { p });
    const off = m.kept - m.predicted;
    if (Math.abs(off) <= 0.05) return t("Você lembrou {p} do que revisou nos últimos 30 dias, como previsto.", { p });
    return off > 0
      ? t("Você lembrou {p} do que revisou nos últimos 30 dias, mais que os {q} previstos.", { p, q: pct(m.predicted) })
      : t("Você lembrou {p} do que revisou nos últimos 30 dias, menos que os {q} previstos.", { p, q: pct(m.predicted) });
  };
  const empty = () => data() && !data()!.reviews.length && !data()!.answers.length && !graph().nodes.length && !exams()?.length;

  return (
    <div class="screen progress">
      <TopBar crumbs={[homeCrumb, { label: t("Progresso") }]} />
      <div class="scroll">
        <div class="progress-inner">
          <header class="page-head">
            <div>
              <h1 class="page-title">
                {t("Progresso")}
              </h1>
              <Show when={data() && !empty()} fallback={<p>{t("O que você ainda lembra, semana a semana, e como foi nos simulados.")}</p>}>
                <p class="progress-say">{saying()}</p>
              </Show>
            </div>
            <Show when={data() && !empty()}>
              <button class="btn primary" onClick={() => navigate({ name: "exam" })}>
                <Icon name="timer" size={15} />
                {run() ? t("Continuar o simulado") : t("Fazer um simulado")}
              </button>
            </Show>
          </header>
          <Show when={data()} fallback={<Skeleton class="skel-card" label={t("Juntando o seu histórico…")} lines={[30, 100, 88, 64]} />}>
            <Show
              when={!empty()}
              fallback={
                <div class="empty-state">
                  <Mascot size={72} mood="idle" class="empty-mascot" />
                  <h3>{t("Ainda sem histórico")}</h3>
                  <p class="muted">{t("O progresso aparece aqui conforme você aprende nas sessões, revisa e faz simulados.")}</p>
                  <button class="btn" onClick={newGoal}>
                    {t("Aprender algo novo")}
                    <Icon name="arrowRight" size={14} />
                  </button>
                </div>
              }
            >
              <p class="progress-facts">
                {[
                  graph().nodes.length === 1 ? t("1 ideia no grafo") : t("{n} ideias no grafo", { n: graph().nodes.length }),
                  month()!.reviews === 1 ? t("1 revisão em 30 dias") : t("{n} revisões em 30 dias", { n: month()!.reviews }),
                  ...(exams()?.[0] ? [t("{p} no último simulado, em {date}", { p: pct(exams()![0].correct / Math.max(1, exams()![0].questions)), date: dateLong(exams()![0].created_at) })] : []),
                ].join(" · ")}
              </p>

              <Panel
                title={t("Retenção nas revisões")}
                lede={t("Quantas ideias você lembrou em cada semana, contra o que a revisão espaçada previa. Barras perto da linha: o agendamento está acertando.")}
              >
                <Chart points={weekly(data()!)} a={t("Lembradas")} b={t("Previsto")} bars />
              </Panel>

              <Panel
                title={t("Confiança e acertos")}
                lede={t("Nas questões de múltipla escolha das sessões, por mês: a confiança que você declarou e quanto acertou. Quando as linhas andam juntas, sua confiança é um bom guia.")}
              >
                <Chart points={monthly(data()!)} a={t("Acertos")} b={t("Confiança")} />
                <Calibration />
              </Panel>

              <Show when={activity()?.days.length}>
                <Panel
                  title={t("Dias de estudo")}
                  lede={[
                    activity()!.streak === 1 ? t("Sequência de 1 dia.") : activity()!.streak ? t("Sequência de {n} dias.", { n: activity()!.streak }) : t("Sem sequência agora."),
                    ...(activity()!.best > 1 ? [t("Seu recorde é de {n} dias.", { n: activity()!.best })] : []),
                  ].join(" ")}
                >
                  <StudyDays />
                </Panel>
              </Show>

              <Show when={data()!.subjects.length}>
                <Panel title={t("Matérias")} lede={t("Quanto das ideias de cada matéria você lembraria hoje.")}>
                  <ul class="subject-list">
                    <For each={data()!.subjects}>
                      {(s) => (
                        <li title={t("{p} em média hoje", { p: pct(s.recall) })}>
                          <span class="subject-name">{s.subject ?? t("Sem matéria")}</span>
                          <span class="subject-bar" aria-hidden="true">
                            <i style={{ width: pct(s.recall), background: KEPT }} />
                          </span>
                          <b>{pct(s.recall)}</b>
                          <small>
                            {s.ideas === 1 ? t("1 ideia") : t("{n} ideias", { n: s.ideas })}
                            <Show when={s.weak}>{" · "}{s.weak === 1 ? t("1 enfraquecendo") : t("{n} enfraquecendo", { n: s.weak })}</Show>
                          </small>
                        </li>
                      )}
                    </For>
                  </ul>
                </Panel>
              </Show>

              <Panel title={t("Simulados")} lede={exams()?.length ? t("Os mais recentes primeiro. Abra um para ver as questões e o que errou.") : undefined}>
                <Show
                  when={exams()?.length}
                  fallback={
                    <p class="muted panel-empty">
                      {t("Nenhum ainda. Um simulado mostra o que você consegue fazer sozinho, contra o relógio.")}{" "}
                      <button class="link" onClick={() => navigate({ name: "exam" })}>
                        {t("Fazer o primeiro")}
                      </button>
                    </p>
                  }
                >
                  <ul class="exam-list">
                    <For each={exams()}>{(e) => <ExamRow exam={e} />}</For>
                  </ul>
                </Show>
              </Panel>
            </Show>
          </Show>
        </div>
      </div>
    </div>
  );
}

function Panel(props: { title: string; lede?: string; children: JSX.Element }) {
  return (
    <section class="panel">
      <h2 class="section-title">{props.title}</h2>
      <Show when={props.lede}>
        <p class="panel-lede">{props.lede}</p>
      </Show>
      {props.children}
    </section>
  );
}

function ExamRow(props: { exam: Exam }) {
  const p = () => props.exam.correct / Math.max(1, props.exam.questions);
  return (
    <li>
      <button onClick={() => navigate({ name: "exam", id: props.exam.id })}>
        <span class="exam-list-bar" aria-hidden="true">
          <i style={{ height: pct(p()), background: KEPT }} />
        </span>
        <span class="exam-list-text">
          <b>{props.exam.title}</b>
          <small>
            {dateLong(props.exam.created_at)} · {t("{c} de {n}", { c: props.exam.correct, n: props.exam.questions })} · {clock(props.exam.seconds)}
          </small>
        </span>
        <b class="exam-list-pct">{pct(p())}</b>
        <Icon name="chevronRight" size={14} />
      </button>
    </li>
  );
}

/** 0 to 100% on one axis: series `a` as bars (or a line), series `b` as a line with dots. Hover a
 * column for its numbers; the same numbers are in the table under it. */
function Chart(props: { points: Point[]; a: string; b: string; bars?: boolean }) {
  const W = 640;
  const H = 200;
  const pad = { l: 34, r: 8, t: 10, b: 24 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const col = () => iw / props.points.length;
  const x = (i: number) => pad.l + col() * (i + 0.5);
  const y = (v: number) => pad.t + ih * (1 - v);
  const [hover, setHover] = createSignal<number | null>(null);
  const line = (key: "a" | "b") => {
    const out: string[] = [];
    let pen = false;
    props.points.forEach((p, i) => {
      const v = p[key];
      if (v === null) return (pen = false);
      out.push(`${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`);
      pen = true;
    });
    return out.join(" ");
  };
  const hasData = () => props.points.some((p) => p.a !== null || p.b !== null);

  return (
    <Show when={hasData()} fallback={<p class="muted panel-empty">{t("Ainda há poucas respostas para mostrar. Volte depois de mais algumas semanas de estudo.")}</p>}>
      <div class="chart">
        <div class="chart-legend">
          <span>
            <i class={props.bars ? "key-bar" : "key-line"} style={{ background: KEPT }} />
            {props.a}
          </span>
          <span>
            <i class="key-line expected" style={{ color: PREDICTED }} />
            {props.b}
          </span>
        </div>
        <div class="chart-plot">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${props.a} / ${props.b}`} onPointerLeave={() => setHover(null)}>
            <For each={[0, 0.5, 1]}>
              {(v) => (
                <>
                  <line class="grid" x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} />
                  <text class="tick" x={pad.l - 6} y={y(v) + 3.5} text-anchor="end">
                    {pct(v)}
                  </text>
                </>
              )}
            </For>
            <For each={props.points}>
              {(p, i) => (
                <>
                  <Show when={hover() === i()}>
                    <rect class="hover-col" x={x(i()) - col() / 2} y={pad.t} width={col()} height={ih} />
                  </Show>
                  <Show when={props.bars && p.a !== null}>
                    <path
                      d={(() => {
                        const w = Math.min(22, col() - 6);
                        const x0 = x(i()) - w / 2;
                        const top = y(p.a!);
                        const r = Math.min(4, (y(0) - top) / 2);
                        return `M${x0},${y(0)} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + w - r} Q${x0 + w},${top} ${x0 + w},${top + r} V${y(0)} Z`;
                      })()}
                      fill={KEPT}
                    />
                  </Show>
                  <Show when={i() % (props.points.length > 8 ? (PHONE.matches ? 3 : 2) : 1) === 0}>
                    <text class="tick date" x={x(i())} y={H - 6} text-anchor="middle">
                      {p.label}
                    </text>
                  </Show>
                </>
              )}
            </For>
            <Show when={!props.bars}>
              <path class="series" d={line("a")} stroke={KEPT} />
            </Show>
            <path class="series expected" d={line("b")} stroke={PREDICTED} />
            <For each={props.points}>
              {(p, i) => (
                <>
                  <Show when={!props.bars && p.a !== null}>
                    <circle class="dot" cx={x(i())} cy={y(p.a!)} r="4.5" fill={KEPT} />
                  </Show>
                  <Show when={p.b !== null}>
                    <circle class="dot" cx={x(i())} cy={y(p.b!)} r="4.5" fill={PREDICTED} />
                  </Show>
                  <rect class="hit" x={x(i()) - col() / 2} y={0} width={col()} height={H} onPointerEnter={() => setHover(i())} />
                </>
              )}
            </For>
          </svg>
          <Show when={hover() !== null && props.points[hover()!]}>
            {(p) => (
              <div class="chart-tip" style={{ left: `${(x(hover()!) / W) * 100}%` }}>
                <b>{p().label}</b>
                <span>
                  <i style={{ background: KEPT }} />
                  {props.a}: {p().a !== null ? pct(p().a!) : "—"}
                </span>
                <span>
                  <i style={{ background: PREDICTED }} />
                  {props.b}: {p().b !== null ? pct(p().b!) : "—"}
                </span>
                <small>{p().n === 1 ? t("1 resposta") : t("{messages} respostas", { messages: p().n })}</small>
              </div>
            )}
          </Show>
        </div>
        <details class="chart-table">
          <summary>{t("Ver os números")}</summary>
          <table>
            <thead>
              <tr>
                <th />
                <th>{props.a}</th>
                <th>{props.b}</th>
                <th>{t("Respostas")}</th>
              </tr>
            </thead>
            <tbody>
              <For each={props.points}>
                {(p) => (
                  <tr>
                    <th>{p.label}</th>
                    <td>{p.a !== null ? pct(p.a) : "—"}</td>
                    <td>{p.b !== null ? pct(p.b) : "—"}</td>
                    <td>{p.n}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
        </details>
      </div>
    </Show>
  );
}
