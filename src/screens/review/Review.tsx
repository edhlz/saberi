// Spaced review of the knowledge graph: one due proposition at a time, asked
// back as a question, graded by the tutor, rescheduled with FSRS.
import { For, Match, Show, Switch, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { api, type Card } from "../../lib/ipc";
import { RATINGS, askQuestion, gradeAnswer, gradeChoice, inDays, reviewModel, savedQuestion, type Rating, type ReviewQuestion } from "../../lib/study/review";
import { dateLong, navigate, newGoal, refreshActivity, refreshReviews, note, reloadSettings, reviewStats, route, settings, today } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { PenMark } from "../../components/PenMark";
import { Mascot, type Mood } from "../../components/Mascot";
import { Mic } from "../../components/Mic";
import { Markdown, QuestionCard } from "../../components/Message";
import { InkPad, type InkApi } from "../../components/InkPad";
import { TopBar, homeCrumb } from "../../components/TopBar";
import { t } from "../../lib/i18n";
import { reducedMotion } from "../../lib/prefs";
import { EASE_EXIT } from "../../lib/motion";
import { Skeleton } from "../../components/Skeleton";
import { ReviewMemory } from "./ReviewMemory";

// A question is written, multiple choice or on the pen canvas (lib/study/review.ts); null for a flashcard.
type Step =
  | { kind: "asking" }
  | { kind: "answering"; question: ReviewQuestion | null }
  | { kind: "grading"; question: ReviewQuestion | null; answer: string; ink?: string }
  | { kind: "graded"; question: ReviewQuestion | null; answer: string; ink?: string; picked?: number; rating: Rating | null; feedback: string };

/** What they wrote or drew, and the tutor's mark beside it once it's graded. */
function Mine(props: { answer: string; ink?: string; rating?: Rating | null }) {
  const mark = (): "right" | "half" | "wrong" | null => (props.rating ? (props.rating === 1 ? "wrong" : props.rating === 2 ? "half" : "right") : null);
  const said = { wrong: t("Errada"), half: t("Meio certa"), right: t("Certa") };
  return (
    <Show when={props.answer || props.ink}>
      <div class="review-sent">
        <Show when={mark()}>{(m) => <PenMark kind={m()} label={said[m()]} seed={props.answer} draw />}</Show>
        <Show when={props.answer}>
          <p class="review-mine">{props.answer}</p>
        </Show>
        <Show when={props.ink}>{(src) => <img class="review-ink" src={src()} alt={t("Resolução à mão")} />}</Show>
      </div>
    </Show>
  );
}

export function ReviewView() {
  const [cards, setCards] = createSignal<Card[] | null>(null);
  const [index, setIndex] = createSignal(0);
  const [step, setStep] = createSignal<Step>({ kind: "asking" });
  const [answer, setAnswer] = createSignal("");
  const [error, setError] = createSignal<string | null>(null);
  const [done, setDone] = createSignal(0);
  /** The rating just pressed, lit while its card leaves. */
  const [chosen, setChosen] = createSignal<Rating | null>(null);
  const [inkOpen, setInkOpen] = createSignal(false);
  const [inkCount, setInkCount] = createSignal(0);
  let input: HTMLTextAreaElement | undefined;
  let ink: InkApi | undefined;

  const card = () => cards()?.[index()];
  /** Reviewing one idea picked in the graph, rather than the day's due ones. */
  const single = () => {
    const r = route();
    return r.name === "review" ? r.node : undefined;
  };
  const total = () => cards()?.length ?? 0;
  const finished = () => cards() !== null && index() >= total();

  // Questions are fetched one card ahead, so the next one is ready on arrival.
  const questions = new Map<string, Promise<ReviewQuestion>>();
  const question = (c: Card) => {
    let q = questions.get(c.node.id);
    if (!q) {
      q = askQuestion(c);
      q.catch(() => questions.delete(c.node.id));
      questions.set(c.node.id, q);
    }
    return q;
  };

  async function show(i: number) {
    setIndex(i);
    setAnswer("");
    setError(null);
    ink?.clear();
    setInkCount(0);
    setInkOpen(false);
    const c = cards()?.[i];
    if (!c) return;
    if (!reviewModel()) return setStep({ kind: "answering", question: null });
    setStep({ kind: "asking" });
    try {
      const q = await question(c);
      if (index() !== i) return;
      setStep({ kind: "answering", question: q });
      // Worked out by hand: the board opens beside the question (over the screen on a phone).
      if (q.kind === "ink") setInkOpen(true);
      else if (q.kind === "open") requestAnimationFrame(() => input?.focus());
    } catch (e) {
      if (index() !== i) return;
      // Without a question the card still works as a flashcard.
      const m = e instanceof Error ? e.message : String(e);
      setError(m);
      setStep({ kind: "answering", question: null });
    }
    const next = cards()?.[i + 1];
    if (next && reviewModel()) question(next).catch(note("next review question"));
  }

  onMount(async () => {
    // Opened at startup, settings may not be loaded yet: they decide tutor or flashcard.
    if (!settings()) await reloadSettings();
    // From the graph: just that idea, due or not.
    const one = single();
    if (one) {
      const c = await api.reviewCard(one);
      setCards(c ? [c] : []);
    } else {
      const [, end] = today();
      setCards(await api.reviewsDue(end, 50));
    }
    show(0);
  });

  async function submit(giveUp = false) {
    const s = step();
    const c = card();
    if (s.kind !== "answering" || !c) return;
    const a = giveUp ? "" : answer().trim();
    if (!s.question) {
      // Flashcard: reveal and let the learner rate themself.
      return setStep({ kind: "graded", question: null, answer: a, rating: null, feedback: "" });
    }
    if (giveUp) return setStep({ kind: "graded", question: s.question, answer: "", rating: 1, feedback: "" });
    const drawn = s.question.kind === "ink" && ink && !ink.isEmpty() ? (ink.exportPng() ?? undefined) : undefined;
    if (!a && !drawn) return;
    setInkOpen(false);
    setStep({ kind: "grading", question: s.question, answer: a, ink: drawn });
    try {
      const g = await gradeAnswer(c, s.question.prompt, a, drawn);
      setStep({ kind: "graded", question: s.question, answer: a, ink: drawn, rating: g.rating, feedback: g.feedback });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep({ kind: "graded", question: s.question, answer: a, ink: drawn, rating: null, feedback: "" });
    }
  }

  /** Multiple choice is graded here, at the pick: no call to the tutor. */
  function pick(i: number) {
    const s = step();
    if (s.kind !== "answering" || s.question?.kind !== "choice") return;
    setStep({ kind: "graded", question: s.question, answer: "", picked: i, rating: gradeChoice(s.question, i).rating, feedback: "" });
  }

  async function rate(r: Rating) {
    const c = card();
    if (!c || step().kind !== "graded" || chosen()) return;
    // The pick lights up, then the card slides away while the grade is saved.
    setChosen(r);
    const el = document.querySelector<HTMLElement>(".review-card");
    const out =
      el && !reducedMotion()
        ? el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-14px)" }], {
            duration: 160,
            delay: 140,
            easing: EASE_EXIT,
            fill: "forwards",
          })
        : null;
    try {
      await Promise.all([api.reviewGrade(c.node.id, r), out?.finished.catch(() => {})]);
    } catch (e) {
      // Not saved: the card comes back as it was.
      out?.cancel();
      throw e;
    } finally {
      setChosen(null);
    }
    setDone(done() + 1);
    refreshReviews();
    refreshActivity();
    show(index() + 1);
  }

  // 1 to 4 rate, Enter takes the tutor's suggestion.
  onMount(() => {
    const key = (e: KeyboardEvent) => {
      const s = step();
      if (s.kind !== "graded" || (e.target as HTMLElement).closest("input, textarea")) return;
      if (/^[1-4]$/.test(e.key)) rate(+e.key as Rating);
      else if (e.key === "Enter" && s.rating) rate(s.rating);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });

  const mood = createMemo((): Mood => {
    if (finished()) return done() ? "love" : "idle";
    const s = step();
    if (s.kind === "asking" || s.kind === "grading") return "thinking";
    if (s.kind === "graded" && s.rating) return s.rating >= 3 ? "happy" : s.rating === 1 ? "worried" : "idle";
    return "idle";
  });
  const look = (): [number, number] => (step().kind === "answering" && answer() ? [0, -0.7] : [0, 0]);

  return (
    <div class="screen review">
      <TopBar crumbs={[homeCrumb, { label: t("Revisão") }]} />
      <div class="review-body">
      <div class="scroll">
        <div class="review-inner">
          {/* At the end the screen has its own title. */}
          <Show when={!finished()}>
            <h1 class="sr-only">{t("Revisão")}</h1>
          </Show>
          <Show when={cards() && total() && !finished()}>
            <div class="review-progress" aria-label={t("Cartão {x} de {total}", { x: index() + 1, total: total() })}>
              <div class="bar">
                <i style={{ width: `${(index() / total()) * 100}%` }} />
              </div>
              <span>
                {t("{x} de {total}", { x: index() + 1, total: total() })}
              </span>
            </div>
          </Show>

          <Mascot size={104} mood={mood()} look={look()} class={`review-mascot${finished() && done() ? " cheer" : ""}`} />

          <Switch>
            <Match when={cards() === null}>
              <Skeleton class="skel-card" label={t("Buscando o que revisar…")} lines={[30, 100, 88, 64]} />
            </Match>

            <Match when={finished()}>
              <div class="review-end" classList={{ cheer: !!done() }}>
                <Show
                  when={done()}
                  fallback={
                    <>
                      <h1 class="page-title">{t("Nada para revisar agora")}</h1>
                      <p>
                        <Show
                          when={reviewStats()?.next_due}
                          fallback={t("As ideias que você aprende nas lições entram aqui, e voltam para revisão quando estiverem perto de ser esquecidas.")}
                        >
                          {(due) => t("A próxima revisão é em {dateLong}. Elas aparecem quando uma ideia está perto de ser esquecida.", { dateLong: dateLong(due()) })}
                        </Show>
                      </p>
                    </>
                  }
                >
                  {/* The day's reviews done: the rare moment, marked as the home's question is. */}
                  <h1 class="page-title">
                    {((title) => (
                      <span class="hl" data-word={title}>
                        {title}
                      </span>
                    ))(single() ? t("Ideia revisada") : t("Revisão de hoje concluída"))}
                  </h1>
                  <p>
                    {done() === 1 ? t("1 ideia revisada.") : t("{n} ideias revisadas.", { n: done() })}
                    <Show when={reviewStats()?.next_due}>{(due) => t(" A próxima revisão é em {dateLong}.", { dateLong: dateLong(due()) })}</Show>
                  </p>
                </Show>
                <Show
                  when={single()}
                  fallback={
                    <button class="btn" onClick={newGoal}>
                      {t("Aprender algo novo")}
                      <Icon name="arrowRight" size={14} />
                    </button>
                  }
                >
                  {(id) => (
                    <button class="btn" onClick={() => navigate({ name: "graph", focus: id() })}>
                      <Icon name="chevronLeft" size={14} />
                      {t("Voltar ao grafo")}
                    </button>
                  )}
                </Show>
                <Show when={!single()}>
                  <ReviewMemory />
                </Show>
              </div>
            </Match>

            <Match when={card()}>
              {(c) => (
                // Keyed by the card: each one arrives on its own.
                <Show when={c()} keyed>
                {(_card) => (
                <div class="review-card">
                  <span class="review-topic">{c().node.label}</span>

                  <Switch>
                    <Match when={step().kind === "asking"}>
                      <Skeleton label={t("Preparando a pergunta…")} lines={[100, 92, 58]} />
                    </Match>
                    <Match when={step()}>
                      {(s) => {
                        const q = () => (s().kind === "asking" ? null : (s() as { question: ReviewQuestion | null }).question);
                        const graded = () => (s().kind === "graded" ? (s() as Extract<Step, { kind: "graded" }>) : null);
                        return (
                          <>
                            <Show
                              when={q()?.kind === "choice" && q()}
                              fallback={
                                <Show when={q()?.prompt ?? savedQuestion(c().node.id)} fallback={<h2 class="review-q">{t("O que você lembra sobre isso?")}</h2>}>
                                  {(text) => <Markdown class="review-q" text={text()} />}
                                </Show>
                              }
                            >
                              {(cq) => (
                                <div class="review-choice">
                                  <QuestionCard
                                    q={cq()}
                                    pen
                                    pending={s().kind === "answering"}
                                    onSelect={pick}
                                    // Once graded, the right option shows; after "Não lembro" too (no pick: index -1).
                                    answered={
                                      graded()
                                        ? { index: graded()!.picked ?? -1, correct: graded()!.picked === cq().answer, correctIndex: cq().answer }
                                        : undefined
                                    }
                                  />
                                </div>
                              )}
                            </Show>

                            <Show when={s().kind === "answering"}>
                              <Show
                                when={q()?.kind !== "choice" && q()}
                                fallback={q()?.kind === "choice" ? (
                                  <div class="review-actions">
                                    <button class="btn ghost" onClick={() => submit(true)}>
                                      {t("Não lembro")}
                                    </button>
                                  </div>
                                ) : (
                                  <div class="review-actions">
                                    <span class="faint">{t("Tente lembrar antes de ver.")}</span>
                                    <button class="btn primary" onClick={() => submit()}>
                                      {t("Mostrar a ideia")}
                                    </button>
                                  </div>
                                )}
                              >
                                <div class="review-answer">
                                  <Show when={q()?.kind === "ink"}>
                                    <button class="review-board" classList={{ drawn: inkCount() > 0 }} onClick={() => setInkOpen(true)}>
                                      <Icon name="pen" size={16} />
                                      {inkCount() > 0 ? t("Continuar no quadro") : t("Resolver no quadro")}
                                    </button>
                                  </Show>
                                  <textarea
                                    ref={input}
                                    rows={q()?.kind === "ink" ? 2 : 3}
                                    placeholder={q()?.kind === "ink" ? t("Comentário (opcional)") : t("Sua resposta, com suas palavras")}
                                    value={answer()}
                                    onInput={(e) => setAnswer(e.currentTarget.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                                        e.preventDefault();
                                        submit();
                                      }
                                    }}
                                  />
                                  <div class="review-actions">
                                    <Mic target={() => input} hint={c().node.label} class="push" />
                                    <button class="btn ghost" onClick={() => submit(true)}>
                                      {t("Não lembro")}
                                    </button>
                                    <button class="btn primary" disabled={!answer().trim() && !(q()?.kind === "ink" && inkCount() > 0)} onClick={() => submit()}>
                                      {t("Responder")}
                                      <Icon name="arrowRight" size={14} />
                                    </button>
                                  </div>
                                </div>
                              </Show>
                            </Show>

                            <Show when={s().kind === "grading"}>
                              <Mine answer={(s() as { answer: string }).answer} ink={(s() as { ink?: string }).ink} />
                              <p class="review-note">{t("Corrigindo…")}</p>
                            </Show>

                            <Show when={s().kind === "graded" && (s() as Extract<Step, { kind: "graded" }>)}>
                              {(g) => (
                                <>
                                  <Mine answer={g().answer} ink={g().ink} rating={g().rating} />
                                  <Show when={g().feedback}>
                                    <Markdown class="review-feedback" text={g().feedback} />
                                  </Show>
                                  <div class="review-idea">
                                    <span>{t("A ideia")}</span>
                                    <Markdown text={c().node.statement} />
                                  </div>
                                  <p class="rate-ask" id="rate-ask">
                                    {t("Como foi lembrar?")}
                                  </p>
                                  <div class="rate" role="group" aria-labelledby="rate-ask">
                                    <For each={RATINGS}>
                                      {(r) => (
                                        <button
                                          class={`tone-${r.tone}`}
                                          classList={{ suggested: g().rating === r.r, chosen: chosen() === r.r }}
                                          title={`${r.hint} (${r.r})`}
                                          onClick={() => rate(r.r)}
                                        >
                                          <i class="rate-bub" aria-hidden="true">
                                            {r.r}
                                          </i>
                                          <b>{r.label}</b>
                                          <span>{inDays(c().intervals[r.r - 1])}</span>
                                          <Show when={g().rating === r.r}>
                                            <em>{t("sugestão")}</em>
                                          </Show>
                                        </button>
                                      )}
                                    </For>
                                  </div>
                                  <p class="review-keys">
                                    {g().rating ? t("Enter aceita a sugestão do tutor · ") : ""}{t("1 a 4 escolhem · a data é quando ela volta")}
                                  </p>
                                </>
                              )}
                            </Show>
                          </>
                        );
                      }}
                    </Match>
                  </Switch>

                  <Show when={error()}>
                    <p class="review-error">{t("{error} A revisão segue sem o tutor.", { error: error() })}</p>
                  </Show>
                </div>
                )}
                </Show>
              )}
            </Match>
          </Switch>
        </div>
      </div>
      <Show when={step().kind !== "asking" && (step() as { question: ReviewQuestion | null }).question?.kind === "ink"}>
        <InkPad open={inkOpen()} onToggle={() => setInkOpen(!inkOpen())} onChange={setInkCount} ref={(a) => (ink = a)} />
      </Show>
      </div>
    </div>
  );
}
