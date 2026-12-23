// The mock exam (simulado): pick what it covers, how long and how fast; answer against the clock
// with no help; then the report, which sends the ideas missed back to review. A past exam opens
// straight on its report.
import { For, Match, Show, Switch, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { api, type Exam, type ExamItem } from "../../lib/ipc";
import { MIN_IDEAS, PACES, SIZES, clock, ideasFor, pickIdeas, scored, writeExam } from "../../lib/study/exam";
import { reviewModel } from "../../lib/study/review";
import { dateLong, graph, navigate, newGoal, openSettings, refreshActivity, refreshLibrary, refreshReviews, report, route } from "../../lib/store";
import { glide } from "../../lib/motion";
import { subjects } from "../session/SessionTools";
import { Icon } from "../../components/Icon";
import { Mascot } from "../../components/Mascot";
import { Markdown, QuestionCard } from "../../components/Message";
import { Skeleton } from "../../components/Skeleton";
import { TopBar, homeCrumb } from "../../components/TopBar";
import { t } from "../../lib/i18n";

type Stage =
  | { kind: "setup" }
  | { kind: "writing"; ready: number; of: number }
  | { kind: "running" }
  | { kind: "report"; exam: Exam; missed: number };

export function ExamView() {
  const past = () => {
    const r = route();
    return r.name === "exam" ? r.id : undefined;
  };
  const [stage, setStage] = createSignal<Stage>({ kind: "setup" });
  const [error, setError] = createSignal<string | null>(null);

  // The setup.
  const [subject, setSubject] = createSignal<string | null>(null);
  const [size, setSize] = createSignal<number>(10);
  const [pace, setPace] = createSignal<number>(2);
  const pool = createMemo(() => ideasFor(subject()));
  const scopes = createMemo(() => subjects().filter((s) => ideasFor(s).length >= MIN_IDEAS));

  // The exam under way.
  const [items, setItems] = createSignal<ExamItem[]>([]);
  const [at, setAt] = createSignal(0);
  const [left, setLeft] = createSignal<number | null>(null);
  const [elapsed, setElapsed] = createSignal(0);
  let startedAt = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  onCleanup(() => clearInterval(timer));

  onMount(async () => {
    const id = past();
    if (!id) return;
    const exam = (await api.examsList()).find((e) => e.id === id);
    if (exam) setStage({ kind: "report", exam, missed: 0 });
  });

  async function start() {
    setError(null);
    const nodes = await pickIdeas(pool(), size());
    setStage({ kind: "writing", ready: 0, of: nodes.length });
    try {
      const written = await writeExam(nodes, (ready) => setStage({ kind: "writing", ready, of: nodes.length }));
      setItems(written);
      setAt(0);
      startedAt = Date.now();
      const limit = pace() ? pace() * 60 * written.length : null;
      setLeft(limit);
      setElapsed(0);
      timer = setInterval(() => {
        const secs = (Date.now() - startedAt) / 1000;
        setElapsed(secs);
        if (limit !== null) {
          setLeft(limit - secs);
          if (secs >= limit) finish();
        }
      }, 250);
      setStage({ kind: "running" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStage({ kind: "setup" });
    }
  }

  const answered = () => items().filter((i) => i.picked !== null).length;
  const [confirming, setConfirming] = createSignal(false);

  function pick(i: number) {
    setItems((all) => all.map((it, k) => (k === at() ? { ...it, picked: i } : it)));
  }

  async function finish() {
    if (stage().kind !== "running") return;
    clearInterval(timer);
    setConfirming(false);
    const done = items();
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    const correct = done.filter((i) => i.picked === i.answer).length;
    const exam = await api.examAdd({
      title: subject() ?? t("Todas as matérias"),
      subject: subject(),
      questions: done.length,
      correct,
      seconds,
      limit_s: pace() ? pace() * 60 * done.length : null,
      detail: done,
    });
    // An idea missed here is one being forgotten: it comes back for review tomorrow.
    const missed = [...new Set(done.filter((i) => i.picked !== i.answer && i.node).map((i) => i.node))];
    const failed = (await Promise.allSettled(missed.map((id) => api.reviewGrade(id, 1)))).find((r) => r.status === "rejected");
    if (failed) report(t("Não consegui trazer para a revisão de amanhã todas as ideias que você errou."))(failed.reason);
    refreshReviews();
    refreshActivity();
    refreshLibrary();
    setStage({ kind: "report", exam, missed: missed.length });
  }

  // A to E answer, the arrows move between questions.
  onMount(() => {
    const key = (e: KeyboardEvent) => {
      if (stage().kind !== "running" || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      const q = items()[at()];
      const k = e.key.toLowerCase();
      const i = k.length === 1 ? k.charCodeAt(0) - 97 : -1;
      if (q && i >= 0 && i < q.options.length) pick(i);
      else if (e.key === "ArrowRight") setAt(Math.min(items().length - 1, at() + 1));
      else if (e.key === "ArrowLeft") setAt(Math.max(0, at() - 1));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });

  return (
    <div class="screen exam">
      <TopBar crumbs={[homeCrumb, { label: t("Simulado") }]}>
        <Show when={stage().kind === "running"}>
          <div class="subbar">
            <span class="exam-count mono">{t("{n} de {total} respondidas", { n: answered(), total: items().length })}</span>
            <span class="grow" />
            <span class="status-pill exam-clock mono" classList={{ low: left() !== null && left()! < 60 }} role="timer">
              <Icon name="timer" size={13} />
              {left() !== null ? clock(left()!) : clock(elapsed())}
            </span>
          </div>
        </Show>
      </TopBar>
      <div class="scroll">
        <div class="exam-inner">
          <Switch>
            <Match when={stage().kind === "setup" && past()}>
              <Skeleton class="skel-card" label={t("Abrindo o simulado…")} lines={[30, 100, 88, 64]} />
            </Match>

            <Match when={stage().kind === "setup"}>
              <Show
                when={graph().nodes.length >= MIN_IDEAS}
                fallback={
                  <div class="empty-state">
                    <Mascot size={72} mood="idle" class="empty-mascot" />
                    <h3>{t("Ainda não há o que cobrar")}</h3>
                    <p class="muted">{t("O simulado faz perguntas sobre as ideias que você aprendeu nas sessões. Aprenda algumas e volte.")}</p>
                    <button class="btn" onClick={newGoal}>
                      {t("Aprender algo novo")}
                      <Icon name="arrowRight" size={14} />
                    </button>
                  </div>
                }
              >
                <header class="exam-head">
                  <h1>
                    <span class="hl" data-word={t("Simulado")}>
                      {t("Simulado")}
                    </span>
                  </h1>
                  <p class="lede">{t("Questões de múltipla escolha sobre o que você já aprendeu, contra o relógio e sem ajuda. No fim, o que você errar volta para revisão.")}</p>
                </header>

                <div class="exam-setup">
                  <label class="exam-row">
                    <span>{t("Matéria")}</span>
                    {/* Each option says if it's picked: a value on the select comes before its options exist. */}
                    <select class="graph-subject" onChange={(e) => setSubject(e.currentTarget.value || null)}>
                      <option value="" selected={subject() === null}>
                        {t("Todas ({n} ideias)", { n: graph().nodes.length })}
                      </option>
                      <For each={scopes()}>
                        {(s) => (
                          <option value={s} selected={subject() === s}>
                            {t("{subject} ({n} ideias)", { subject: s, n: ideasFor(s).length })}
                          </option>
                        )}
                      </For>
                    </select>
                  </label>
                  <div class="exam-row">
                    <span>{t("Questões")}</span>
                    <div class="seg" ref={glide}>
                      <For each={SIZES}>
                        {(n) => (
                          <button classList={{ on: size() === n }} onClick={() => setSize(n)}>
                            {n}
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                  <div class="exam-row">
                    <span>{t("Tempo")}</span>
                    <div class="seg" ref={glide}>
                      <For each={PACES}>
                        {(p) => (
                          <button classList={{ on: pace() === p }} onClick={() => setPace(p)}>
                            {p ? t("{p} min/questão", { p }) : t("Livre")}
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                  <p class="exam-sum">
                    {pace()
                      ? t("{n} questões em {min} minutos.", { n: size(), min: size() * pace() })
                      : t("{n} questões, sem limite de tempo. O relógio conta quanto você levou.", { n: size() })}
                    <Show when={pool().length < size()}>
                      {" "}
                      {t("Como há {k} ideias para cobrir, algumas voltam em outras perguntas.", { k: pool().length })}
                    </Show>
                  </p>
                  <Show when={error()}>
                    <p class="review-error">{error()}</p>
                  </Show>
                  <Show
                    when={reviewModel()}
                    fallback={
                      <button class="btn" onClick={() => openSettings("models")}>
                        {t("Escolha um modelo para o tutor escrever as questões")}
                        <Icon name="arrowRight" size={14} />
                      </button>
                    }
                  >
                    <button class="btn primary exam-start" onClick={start}>
                      {t("Começar o simulado")}
                      <Icon name="arrowRight" size={14} />
                    </button>
                  </Show>
                </div>
              </Show>
            </Match>

            <Match when={stage().kind === "writing" && (stage() as Extract<Stage, { kind: "writing" }>)}>
              {(w) => (
                <div class="exam-writing">
                  <Mascot size={96} mood="thinking" />
                  <p>{t("O tutor está escrevendo as questões: {ready} de {of}", { ready: w().ready, of: w().of })}</p>
                  <span class="doc-ocr-bar wide" aria-hidden="true">
                    <i style={{ width: `${(w().ready / Math.max(1, w().of)) * 100}%` }} />
                  </span>
                  <small class="faint">{t("O relógio só começa quando elas estiverem prontas.")}</small>
                </div>
              )}
            </Match>

            <Match when={stage().kind === "running" && items()[at()]}>
              {(q) => (
                <>
                  <nav class="exam-nav" aria-label={t("Questões")}>
                    <For each={items()}>
                      {(it, i) => (
                        <button
                          classList={{ on: i() === at(), done: it.picked !== null }}
                          onClick={() => setAt(i())}
                          aria-label={t("Questão {n}", { n: i() + 1 })}
                          aria-current={i() === at() ? "step" : undefined}
                        >
                          {i() + 1}
                        </button>
                      )}
                    </For>
                  </nav>
                  <Show when={q()} keyed>
                    {(item) => (
                      <div class="exam-q">
                        <QuestionCard
                          q={{ kind: "choice", prompt: item.prompt, options: item.options }}
                          number={at() + 1}
                          pending
                          selected={item.picked}
                          onSelect={pick}
                        />
                      </div>
                    )}
                  </Show>
                  <div class="exam-actions">
                    <button class="btn ghost" disabled={at() === 0} onClick={() => setAt(at() - 1)}>
                      <Icon name="chevronLeft" size={14} />
                      {t("Anterior")}
                    </button>
                    <span class="grow" />
                    <Show when={at() < items().length - 1}>
                      <button class="btn" onClick={() => setAt(at() + 1)}>
                        {t("Próxima")}
                        <Icon name="chevronRight" size={14} />
                      </button>
                    </Show>
                    <Show
                      when={confirming()}
                      fallback={
                        <button class="btn primary" onClick={() => (answered() < items().length ? setConfirming(true) : finish())}>
                          {t("Entregar")}
                        </button>
                      }
                    >
                      <span class="exam-confirm">
                        {t("{n} sem resposta. Entregar assim?", { n: items().length - answered() })}
                        <button class="btn small" onClick={() => setConfirming(false)}>
                          {t("Voltar")}
                        </button>
                        <button class="btn small primary" onClick={finish}>
                          {t("Entregar")}
                        </button>
                      </span>
                    </Show>
                  </div>
                  <p class="review-keys">{t("A a E escolhem · ← → mudam de questão")}</p>
                </>
              )}
            </Match>

            <Match when={stage().kind === "report" && (stage() as Extract<Stage, { kind: "report" }>)}>
              {(r) => <Report exam={r().exam} missed={r().missed} fresh={!past()} onAgain={() => (setStage({ kind: "setup" }), navigate({ name: "exam" }))} />}
            </Match>
          </Switch>
        </div>
      </div>
    </div>
  );
}

function Report(props: { exam: Exam; missed: number; fresh: boolean; onAgain: () => void }) {
  // Kept here: marking a question as wrongly written rescores it in place.
  const [e, setExam] = createSignal(props.exam);
  const pct = () => Math.round((e().correct / Math.max(1, e().questions)) * 100);
  const flagged = () => e().detail.filter((i) => i.flagged).length;
  async function flag(item: ExamItem) {
    const detail = e().detail.map((i) => (i === item ? { ...i, flagged: !i.flagged } : i));
    const score = scored(detail);
    setExam({ ...e(), ...score, detail });
    await api.examUpdate(e().id, score.questions, score.correct, detail).catch((err) => console.warn("exam flag", err));
  }
  const wrong = () => e().detail.filter((i) => i.picked !== i.answer);
  const [all, setAll] = createSignal(false);
  const shown = () => (all() ? e().detail : wrong());

  return (
    <div class="exam-report">
      <header class="exam-score">
        <Mascot size={88} mood={pct() >= 70 ? "happy" : pct() >= 40 ? "idle" : "worried"} />
        <div>
          <span class="exam-kicker">
            {e().title} · {dateLong(e().created_at)}
          </span>
          <h1>
            <span class="hl" data-word={`${pct()}%`}>
              {pct()}%
            </span>
          </h1>
          <p>
            {t("{c} de {n} certas em {time}", { c: e().correct, n: e().questions, time: clock(e().seconds) })}
            <Show when={e().limit_s}>{(l) => t(" (de {limit})", { limit: clock(l()) })}</Show>
          </p>
          <Show when={flagged()}>
            <p class="exam-back">
              <Icon name="flag" size={13} />
              {flagged() === 1
                ? t("1 questão marcada com erro ficou fora da nota.")
                : t("{n} questões marcadas com erro ficaram fora da nota.", { n: flagged() })}
            </p>
          </Show>
          <Show when={props.fresh && props.missed}>
            <p class="exam-back">
              <Icon name="repeat" size={13} />
              {props.missed === 1
                ? t("A ideia que você errou volta para revisão amanhã.")
                : t("As {n} ideias que você errou voltam para revisão amanhã.", { n: props.missed })}
            </p>
          </Show>
        </div>
      </header>

      <div class="exam-report-bar">
        <h2>{all() ? t("Todas as questões") : wrong().length ? t("O que você errou") : t("Nenhum erro")}</h2>
        <button class="link" onClick={() => setAll(!all())}>
          {all() ? t("Só os erros") : t("Ver todas")}
        </button>
      </div>

      <For each={shown()}>
        {(item) => {
          const n = e().detail.indexOf(item) + 1;
          return (
            <div class="exam-item">
              <QuestionCard
                q={{ kind: "choice", prompt: item.prompt, options: item.options, answer: item.answer }}
                number={n}
                pending={false}
                answered={{ index: item.picked ?? -1, correct: item.picked === item.answer, correctIndex: item.answer }}
              />
              <Show when={item.picked === null}>
                <p class="exam-blank">{t("Em branco")}</p>
              </Show>
              <Show when={item.why}>
                <Markdown class="review-feedback" text={item.why} />
              </Show>
              <div class="exam-item-foot">
                <Show when={item.node && item.label}>
                  <button class="link exam-idea" onClick={() => navigate({ name: "graph", focus: item.node })}>
                    <Icon name="graph" size={13} />
                    {item.label}
                  </button>
                </Show>
                <span class="grow" />
                <button
                  class="link exam-flag"
                  classList={{ on: !!item.flagged }}
                  aria-pressed={!!item.flagged}
                  title={t("Gabarito errado, nenhuma alternativa certa ou enunciado confuso: a questão sai da nota.")}
                  onClick={() => flag(item)}
                >
                  <Icon name="flag" size={13} />
                  {item.flagged ? t("Marcada com erro · desfazer") : t("A questão tem erro")}
                </button>
              </div>
            </div>
          );
        }}
      </For>

      <div class="exam-actions">
        <button class="btn ghost" onClick={() => navigate({ name: "progress" })}>
          <Icon name="chart" size={14} />
          {t("Ver o progresso")}
        </button>
        <span class="grow" />
        <button class="btn primary" onClick={props.onAgain}>
          {t("Novo simulado")}
          <Icon name="arrowRight" size={14} />
        </button>
      </div>
    </div>
  );
}
