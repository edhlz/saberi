// The mock exam (simulado): pick what it covers, how long and how fast; answer against the clock
// with no help; then the report, which sends the ideas missed back to review. A past exam opens
// straight on its report; one left half done waits here, paused (examRun).
import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { api, type Exam, type ExamItem } from "../../lib/ipc";
import { MIN_IDEAS, PACES, SIZES, clock, ideasFor, scored } from "../../lib/study/exam";
import { boards, drawn, endRun, prepareRun, run, setDrawn, setWriteError, updateRun, writeError, writing } from "../../lib/study/examRun";
import { reviewModel } from "../../lib/study/review";
import { dateLong, graph, navigate, newGoal, openSettings, refreshActivity, refreshLibrary, refreshReviews, report, route, sessions } from "../../lib/store";
import { glide } from "../../lib/motion";
import { fileable, sortSessions, subjects } from "../../lib/study/subjects";
import { Icon } from "../../components/Icon";
import { InkPad } from "../../components/InkPad";
import { Mascot } from "../../components/Mascot";
import { Markdown, QuestionCard } from "../../components/Message";
import { Skeleton } from "../../components/Skeleton";
import { TopBar, homeCrumb } from "../../components/TopBar";
import { t } from "../../lib/i18n";

type Stage =
  | { kind: "setup" }
  | { kind: "running" }
  | { kind: "report"; exam: Exam; missed: number };

export function ExamView() {
  const past = () => {
    const r = route();
    return r.name === "exam" ? r.id : undefined;
  };
  const [stage, setStage] = createSignal<Stage>({ kind: "setup" });

  // The setup.
  const [subject, setSubject] = createSignal<string | null>(null);
  const [size, setSize] = createSignal<number>(10);
  const [pace, setPace] = createSignal<number>(2);
  const pool = createMemo(() => ideasFor(subject()));
  /** The subjects with something learned; those with too little for an exam show, but can't be picked. */
  const scopes = createMemo(() =>
    subjects()
      .map((name) => ({ name, ideas: ideasFor(name).length }))
      .filter((s) => s.ideas),
  );
  /** Ideas from sessions the app could still file under a subject. */
  const loose = createMemo(() => {
    const ids = new Set(sessions().filter(fileable).map((s) => s.id));
    return graph().nodes.filter((n) => n.session_id && ids.has(n.session_id)).length;
  });
  const [sorting, setSorting] = createSignal(false);
  const [unsorted, setUnsorted] = createSignal(false);
  async function sort() {
    setWriteError(null);
    setSorting(true);
    try {
      await sortSessions();
      setUnsorted(loose() > 0);
    } catch (e) {
      setWriteError(e instanceof Error ? e.message : String(e));
    } finally {
      setSorting(false);
    }
  }

  // The exam under way.
  const items = createMemo(() => run()?.items ?? []);
  const at = createMemo(() => run()?.at ?? 0);
  const [elapsed, setElapsed] = createSignal(0);
  const left = () => (run()?.limit != null ? run()!.limit! - elapsed() : null);
  let startedAt = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  /** Stops the clock and notes where it stopped. */
  function pause() {
    clearInterval(timer);
    if (stage().kind === "running") updateRun({ used: (Date.now() - startedAt) / 1000 });
  }
  onCleanup(pause);

  onMount(async () => {
    const id = past();
    if (!id) return;
    const exam = (await api.examsList()).find((e) => e.id === id);
    if (exam) setStage({ kind: "report", exam, missed: 0 });
  });

  const start = () => prepareRun(pool(), size(), pace(), subject());
  /** Starts the clock, from where it stopped. */
  function resume() {
    const r = run();
    if (!r) return;
    clearInterval(timer);
    setConfirming(false);
    setElapsed(r.used);
    startedAt = Date.now() - r.used * 1000;
    setStage({ kind: "running" });
    timer = setInterval(() => {
      const secs = (Date.now() - startedAt) / 1000;
      setElapsed(secs);
      // In case the app closes without leaving this screen first.
      if (secs - (run()?.used ?? secs) >= 5) updateRun({ used: secs });
      if (r.limit !== null && secs >= r.limit) finish();
    }, 250);
  }
  // The questions are ready and someone is waiting for them here; otherwise they wait, paused.
  createEffect(on(writing, (now, before) => before && !now && run() && !past() && resume()));
  const [dropping, setDropping] = createSignal(false);

  const answered = () => items().filter((i) => i.picked !== null).length;
  /** The questions left blank, by position. */
  const blank = createMemo(() => items().flatMap((it, i) => (it.picked === null ? [i] : [])));
  const [confirming, setConfirming] = createSignal(false);
  /** The board, for working things out: a page per question, not sent or graded. */
  const [boardOpen, setBoardOpen] = createSignal(false);
  const last = () => at() === items().length - 1;

  /** Moving to a question takes back a hand-in that was waiting to be confirmed. */
  function go(i: number) {
    setConfirming(false);
    updateRun({ at: Math.max(0, Math.min(items().length - 1, i)) });
  }
  /** Hands in, asking first when something is blank. */
  function handIn() {
    if (!blank().length) return finish();
    askedAt = Date.now();
    setConfirming(true);
  }
  let askedAt = 0;
  /** The second half of a double click on "Entregar": the warning may have put something else under it. */
  const echo = () => Date.now() - askedAt < 500;

  function pick(i: number) {
    updateRun({ items: items().map((it, k) => (k === at() ? { ...it, picked: i } : it)) });
  }

  let handing = false;
  async function finish() {
    const r = run();
    if (stage().kind !== "running" || !r || handing) return;
    handing = true;
    clearInterval(timer);
    setConfirming(false);
    const done = r.items;
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    const correct = done.filter((i) => i.picked === i.answer).length;
    let exam: Exam;
    try {
      exam = await api.examAdd({
        title: r.subject ?? t("Todas as matérias"),
        subject: r.subject,
        questions: done.length,
        correct,
        seconds,
        limit_s: r.limit,
        detail: done,
      });
    } catch (e) {
      report(t("Não consegui salvar o simulado. Suas respostas continuam aqui: tente entregar de novo."))(e);
      return;
    } finally {
      handing = false;
    }
    setStage({ kind: "setup" });
    endRun();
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
      if (q && !boardOpen() && i >= 0 && i < q.options.length) pick(i);
      else if (e.key === "ArrowRight") go(at() + 1);
      else if (e.key === "ArrowLeft") go(at() - 1);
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
          {/* On a phone the board opens from here, as in a session; elsewhere, from its handle. */}
          <div class="subbar exam-tools">
            <button class="status-pill board-pill" classList={{ drawn: !!drawn()[at()] }} onClick={() => setBoardOpen(true)}>
              <Icon name="pen" size={13} />
              {t("Quadro")}
            </button>
          </div>
        </Show>
      </TopBar>
      {/* Laid out as a session: a margin on the left, the page, and the board on the right. */}
      <Show when={stage().kind === "running" && items()[at()]}>
        {(q) => (
          <div class="session-body exam-body" classList={{ "with-board": boardOpen() }}>
            {/* The answer sheet, as on paper: a line per question, its bubbles filled as they're answered. */}
            <aside class="side-map exam-sheet" aria-label={t("Cartão-resposta")}>
              <h2>{t("Cartão-resposta")}</h2>
              <header class="exam-sheet-head">
                <span class="exam-clock" classList={{ low: left() !== null && left()! < 60 }} role="timer" aria-label={left() !== null ? t("Tempo restante") : t("Tempo")}>
                  {left() !== null ? clock(left()!) : clock(elapsed())}
                </span>
                <span class="exam-count">{t("{n} de {total} respondidas", { n: answered(), total: items().length })}</span>
              </header>
              <nav class="exam-rows" classList={{ two: items().length > 15 }} style={{ "--rows": Math.ceil(items().length / 2) }} aria-label={t("Questões")}>
                <For each={items()}>
                  {(it, i) => (
                    <button
                      classList={{ on: i() === at(), done: it.picked !== null }}
                      onClick={() => go(i())}
                      aria-label={
                        it.picked !== null
                          ? t("Questão {n}: {letter}", { n: i() + 1, letter: String.fromCharCode(65 + it.picked) })
                          : t("Questão {n}: sem resposta", { n: i() + 1 })
                      }
                      aria-current={i() === at() ? "step" : undefined}
                    >
                      <b classList={{ drawn: !!drawn()[i()] }}>{i() + 1}</b>
                      <span class="exam-bubbles" aria-hidden="true">
                        <For each={it.options}>{(_, k) => <i classList={{ filled: it.picked === k() }}>{String.fromCharCode(65 + k())}</i>}</For>
                      </span>
                    </button>
                  )}
                </For>
              </nav>
              {/* Before the last question; there, the main button hands in. */}
              <button class="btn exam-early" classList={{ gone: last() }} disabled={last()} onClick={handIn}>
                {t("Entregar agora")}
              </button>
            </aside>

            <div class="exam-page">
              <section class="exam-main">
                <header class="lesson-head">
                  <span class="lh-kicker">
                    <i class="practice" />
                    {t("Simulado")} · {run()?.subject ?? t("Todas as matérias")}
                  </span>
                  <h1>{t("Questão {n}", { n: at() + 1 })}</h1>
                </header>
                <Show when={q()} keyed>
                  {(item) => (
                    <div class="exam-q" style={{ "--n": item.options.length }}>
                      <QuestionCard
                        q={{ kind: "choice", prompt: item.prompt, options: item.options }}
                        exam
                        pending
                        selected={item.picked}
                        onSelect={(i) => !echo() && pick(i)}
                      />
                    </div>
                  )}
                </Show>
                {/* One way forward, always in the same place: the next question, and on the last one, handing in. */}
                <div class="exam-actions">
                  <button class="btn ghost" disabled={at() === 0} onClick={() => go(at() - 1)}>
                    <Icon name="chevronLeft" size={14} />
                    {t("Anterior")}
                  </button>
                  {/* With the board open, the letters are its tools. */}
                  <p class="exam-keys">{boardOpen() ? t("← → mudam de questão") : t("A a E escolhem · ← → mudam de questão")}</p>
                  <Show
                    when={last()}
                    fallback={
                      <button class="btn primary" onClick={() => go(at() + 1)}>
                        {t("Próxima")}
                        <Icon name="chevronRight" size={14} />
                      </button>
                    }
                  >
                    <button class="btn primary" disabled={confirming() && !!blank().length} onClick={handIn}>
                      {t("Entregar")}
                    </button>
                  </Show>
                </div>
                {/* Placed where the buttons don't move (exam.css): a second click on "Entregar" lands on nothing. */}
                <Show when={confirming() && blank().length}>
                  <div class="exam-confirm" role="alert" ref={(el) => requestAnimationFrame(() => el.scrollIntoView({ block: "nearest" }))}>
                    <p>{blank().length === 1 ? t("1 questão sem resposta") : t("{n} questões sem resposta", { n: blank().length })}</p>
                    <div class="exam-blank">
                      <For each={blank()}>
                        {(i) => (
                          <button onClick={() => go(i)} aria-label={t("Ir para a questão {n}", { n: i + 1 })}>
                            {i + 1}
                          </button>
                        )}
                      </For>
                    </div>
                    <button class="btn small" onClick={() => !echo() && finish()}>
                      {t("Entregar assim mesmo")}
                    </button>
                  </div>
                </Show>
              </section>
            </div>

            <InkPad open={boardOpen()} onToggle={() => setBoardOpen(!boardOpen())} page={at()} pages={boards} onChange={(n) => setDrawn((all) => ({ ...all, [at()]: n }))} />
          </div>
        )}
      </Show>
      <Show when={stage().kind !== "running"}>
        <div class="scroll">
          <div class="exam-inner">
            <Switch>
              <Match when={stage().kind === "setup" && past()}>
                <Skeleton class="skel-card" label={t("Abrindo o simulado…")} lines={[30, 100, 88, 64]} />
              </Match>

              <Match when={stage().kind === "setup" && writing()}>
                {(w) => (
                  <div class="exam-writing">
                    <Mascot size={96} mood="thinking" />
                    <p>{t("O tutor está escrevendo as questões: {ready} de {of}", { ready: w().ready, of: w().of })}</p>
                    <span class="doc-ocr-bar wide" aria-hidden="true">
                      <i style={{ width: `${(w().ready / Math.max(1, w().of)) * 100}%` }} />
                    </span>
                    <small class="faint">{t("O relógio só começa quando elas estiverem prontas. Você pode sair e voltar depois.")}</small>
                  </div>
                )}
              </Match>

              <Match when={stage().kind === "setup" && run()}>
                {(r) => (
                  <>
                    <header class="exam-head">
                      <h1 class="page-title">
                        {t("Simulado")}{" "}
                        {r().used ? t("pausado") : t("pronto")}
                      </h1>
                      <p class="lede">{r().used ? t("O relógio parou quando você saiu. Suas respostas estão guardadas.") : t("As questões estão escritas. O relógio começa quando você entrar.")}</p>
                    </header>
                    <div class="exam-setup exam-paused">
                      <dl>
                        <div>
                          <dt>{t("Matéria")}</dt>
                          <dd>{r().subject ?? t("Todas as matérias")}</dd>
                        </div>
                        <div>
                          <dt>{t("Respondidas")}</dt>
                          <dd class="mono">{t("{n} de {total}", { n: answered(), total: items().length })}</dd>
                        </div>
                        <div>
                          <dt>{r().limit !== null ? t("Tempo restante") : t("Tempo")}</dt>
                          <dd class="mono">{clock(r().limit !== null ? r().limit! - r().used : r().used)}</dd>
                        </div>
                      </dl>
                      <button class="btn primary exam-start" onClick={resume}>
                        {r().used ? t("Continuar o simulado") : t("Começar o simulado")}
                        <Icon name="arrowRight" size={14} />
                      </button>
                      {/* Two clicks: the answers go with it, and nothing goes to review. */}
                      <button class="btn" classList={{ ghost: !dropping(), danger: dropping() }} onBlur={() => setDropping(false)} onClick={() => (dropping() ? (setDropping(false), endRun()) : setDropping(true))}>
                        {dropping() ? t("Descartar mesmo? As respostas se perdem") : t("Descartar e montar outro")}
                      </button>
                    </div>
                  </>
                )}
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
                    <h1 class="page-title">
                      {t("Simulado")}
                    </h1>
                    <p class="lede">{t("Questões de múltipla escolha sobre o que você já aprendeu, contra o relógio e sem ajuda. No fim, o que você errar volta para revisão.")}</p>
                  </header>

                  <div class="exam-setup">
                    <div class="exam-row">
                      <span id="exam-subject">{t("Matéria")}</span>
                      <div class="exam-subjects" role="radiogroup" aria-labelledby="exam-subject">
                        <button role="radio" aria-checked={subject() === null} classList={{ on: subject() === null }} onClick={() => setSubject(null)}>
                          {t("Todas")}
                          <small>{graph().nodes.length}</small>
                        </button>
                        <For each={scopes()}>
                          {(s) => (
                            <button
                              role="radio"
                              aria-checked={subject() === s.name}
                              classList={{ on: subject() === s.name }}
                              disabled={s.ideas < MIN_IDEAS}
                              title={s.ideas < MIN_IDEAS ? t("Aprenda pelo menos {n} ideias desta matéria para fazer um simulado só dela.", { n: MIN_IDEAS }) : undefined}
                              onClick={() => setSubject(s.name)}
                            >
                              {s.name}
                              <small>{s.ideas}</small>
                            </button>
                          )}
                        </For>
                      </div>
                      {/* From before the tutor filed sessions, or that it couldn't tell. */}
                      <Show when={loose() && reviewModel()}>
                        <p class="exam-loose">
                          {unsorted()
                            ? t("Não deu para saber a matéria do que sobrou. Escolha no menu de cada sessão.")
                            : loose() === 1
                              ? t("1 ideia ainda sem matéria.")
                              : t("{n} ideias ainda sem matéria.", { n: loose() })}
                          <Show when={!unsorted()}>
                            <button class="link" disabled={sorting()} onClick={sort}>
                              {sorting() ? t("Separando…") : t("Separar por matéria")}
                            </button>
                          </Show>
                        </p>
                      </Show>
                    </div>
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
                      <span>{t("Tempo por questão")}</span>
                      <div class="seg" ref={glide}>
                        <For each={PACES}>
                          {(p) => (
                            <button classList={{ on: pace() === p }} onClick={() => setPace(p)}>
                              {p ? t("{p} min", { p }) : t("Livre")}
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
                    <Show when={writeError()}>
                      <p class="review-error">{writeError()}</p>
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

              <Match when={stage().kind === "report" && (stage() as Extract<Stage, { kind: "report" }>)}>
                {(r) => <Report exam={r().exam} missed={r().missed} fresh={!past()} onAgain={() => (setStage({ kind: "setup" }), navigate({ name: "exam" }))} />}
              </Match>
            </Switch>
          </div>
        </div>
      </Show>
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
        <h2 class="section-title">{all() ? t("Todas as questões") : wrong().length ? t("O que você errou") : t("Nenhum erro")}</h2>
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
                pen={!item.flagged}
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
