import { For, Match, Show, Switch, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { Presence, glide } from "../../lib/motion";
import { PLAN, teacherReady } from "../../lib/tutor/models";
import { api, tutorPrefs, type Mode } from "../../lib/ipc";
import { AREAS, areaOf } from "../../lib/study/onboarding";
import {
  docs,
  MAX_SESSION_DOCS,
  addGoalDocs,
  claude,
  goalDocs,
  goalDraft as goal,
  goalPhotos,
  setGoalPhotos,
  libraryLoaded,
  navigate,
  openSettings,
  pickPdf,
  refreshLibrary,
  sessions,
  setGoalDocs,
  setGoalDraft as setGoal,
  settings,
} from "../../lib/store";
import { Icon } from "../../components/Icon";
import { createPopover } from "../../components/Popover";
import { Mascot, type Mood } from "../../components/Mascot";
import { Mic } from "../../components/Mic";
import { TopBar } from "../../components/TopBar";
import { SessionList, SidePanels, TodayPanel } from "./HomeBoard";
import { Mend, Question, Resume } from "./Opening";
import { Welcome } from "./Welcome";
import { Connect } from "./Connect";
import { PhotoStrip } from "../../components/PhotoStrip";
import { MAX_PHOTOS, imageFiles, photosFrom, pickPhotos } from "../../lib/tutor/vision";
import { t } from "../../lib/i18n";

export function Home() {
  const [mode, setMode] = createSignal<Mode>("teach");
  const [starting, setStarting] = createSignal(false);
  const material = createPopover();
  let input: HTMLTextAreaElement | undefined;

  /** What to pick up again, under the prompt: the lesson left open; with none, a mistake still to
   * mend. */
  const resume = () => sessions().find((s) => s.phase !== "done");
  const [mistakes] = createResource(
    () => libraryLoaded() && !resume(),
    () => api.mistakesList().catch(() => []),
  );
  const mistake = () => (resume() ? undefined : mistakes()?.find((m) => !m.fixed_at));

  const needsSetup = () => {
    const s = settings();
    return !!s && !teacherReady(s);
  };
  /** The tutor answers through Claude Code, which isn't installed or signed in: connecting it
   * comes first, here. */
  const connect = () => {
    const c = claude();
    return settings()?.teacher.provider_id === PLAN && !!c && !(c.found && c.logged_in);
  };
  /** First visit: nothing studied yet and the study area not asked. */
  const welcome = () => !!settings() && libraryLoaded() && !sessions().length && !tutorPrefs(settings()).area && !needsSetup() && !connect();
  /** Goals to start from, for their area; a mix of all without one. */
  const starters = () => areaOf(tutorPrefs(settings()).area)?.suggestions.slice(0, 4) ?? AREAS.map((a) => a.suggestions[0]).slice(0, 4);

  const addPhotos = (more: string[]) => setGoalPhotos((have) => [...have, ...more].slice(0, MAX_PHOTOS));

  async function start() {
    const attached = goalDocs();
    const photos = goalPhotos();
    const names = attached.map((d) => `"${d.title}"`).join(", ");
    // With documents or photos attached, an empty goal means "the whole thing".
    const g =
      goal().trim() ||
      (attached.length ? t("o conteúdo de {titles}", { titles: names }) : photos.length ? t("o material das fotos") : "");
    if (!g || starting()) return;
    setStarting(true);
    try {
      const raw = goal().trim() ? g : attached.length ? attached.map((d) => d.title).join(" + ") : t("Material das fotos");
      const title = raw.length > 64 ? raw.slice(0, 61) + "…" : raw;
      const s = await api.sessionCreate(title, g, mode(), attached.map((d) => d.id));
      await api.messageAdd(s.id, "user", {
        // Only what they wrote: the mode and the documents reach the tutor with the session.
        text: g,
        ...(photos.length ? { photos } : {}),
      });
      setGoal("");
      setGoalDocs([]);
      setGoalPhotos([]);
      refreshLibrary();
      navigate({ name: "session", id: s.id });
    } finally {
      setStarting(false);
    }
  }

  return (
    <div class="screen home-screen">
      <TopBar crumbs={[{ label: t("Início") }]} />

      <div class="scroll">
        <div class="hero">
          <HeroMascot busy={starting()} worried={needsSetup() || connect()} />
          <Show when={!welcome() && !connect()} fallback={connect() ? <Connect /> : <Welcome />}>
            <Question practice={mode() === "practice"} />

            <Show when={needsSetup()}>
              <button class="setup" onClick={() => openSettings("models")}>
                {t("Instale o Claude Code, ou adicione uma chave de API ou um modelo local, para o tutor responder")}
                <Icon name="arrowRight" size={14} />
              </button>
            </Show>

            <div class="prompt">
              <For each={goalDocs()}>
                {(d) => (
                  <div class="goal-doc">
                    <span class="goal-doc-icon">{t("PDF")}</span>
                    <span class="goal-doc-text">
                      <b>{d.title}</b>
                      <span>
                        {goalDocs().length > 1
                          ? t("{pages} páginas", { pages: d.pages })
                          : t("{pages} páginas · o tutor ensina a partir deste material", { pages: d.pages })}
                      </span>
                    </span>
                    <button
                      class="icon-btn"
                      title={t("Tirar o material")}
                      aria-label={t("Tirar o material")}
                      onClick={() => setGoalDocs((all) => all.filter((x) => x.id !== d.id))}
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                )}
              </For>
              <Show when={goalPhotos().length}>
                <PhotoStrip photos={goalPhotos()} onRemove={(i) => setGoalPhotos((all) => all.filter((_, j) => j !== i))} />
              </Show>
              <Show when={goalDocs().length > 1}>
                <p class="goal-docs-note">{t("O tutor ensina a partir destes {n} materiais juntos.", { n: goalDocs().length })}</p>
              </Show>
              <textarea
                ref={input}
                id="goal-input"
                aria-labelledby="ask"
                rows="2"
                placeholder={
                  goalPhotos().length && !goalDocs().length
                    ? t("O que estudar nas fotos? Ex.: os exercícios 3 a 6. Deixe vazio para tudo")
                    : goalDocs().length > 1
                    ? t("O que estudar neles? Deixe vazio para os materiais inteiros")
                    : goalDocs().length
                    ? t("O que estudar nele? Ex.: capítulo 3. Deixe vazio para o material inteiro")
                    : mode() === "practice"
                      ? t("Ex.: integrais por substituição")
                      : t("Ex.: por que a regra da cadeia funciona")
                }
                value={goal()}
                onInput={(e) => setGoal(e.currentTarget.value)}
                onPaste={async (e) => {
                  const files = imageFiles([...(e.clipboardData?.files ?? [])]);
                  if (!files.length) return;
                  e.preventDefault();
                  addPhotos(await photosFrom(files));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                    e.preventDefault();
                    start();
                  }
                }}
              />
              <div class="prompt-bar">
                <div class="seg" ref={glide}>
                  <button classList={{ on: mode() === "teach" }} aria-pressed={mode() === "teach"} onClick={() => setMode("teach")}>
                    {t("Aprender")}
                  </button>
                  <button classList={{ on: mode() === "practice" }} aria-pressed={mode() === "practice"} onClick={() => setMode("practice")}>
                    {t("Praticar")}
                  </button>
                </div>
                <div class="material" ref={material.ref}>
                  <button
                    class="chip-btn"
                    classList={{ on: goalDocs().length > 0 || goalPhotos().length > 0 }}
                    onClick={material.toggle}
                    aria-expanded={material.open()}
                    title={t("Estudar a partir de um PDF")}
                  >
                    <Icon name="book" size={14} />
                    {t("Material")}
                    <Show when={goalDocs().length > 1}>
                      <b class="chip-count">{goalDocs().length}</b>
                    </Show>
                  </button>
                  <Presence when={material.open()}>
                    <div class="menu up">
                      <button
                        onClick={() => {
                          material.setOpen(false);
                          pickPdf();
                        }}
                      >
                        <span>
                          <Icon name="plus" size={14} />{" "}{t("Importar PDF…")}
                        </span>
                        <span class="mono">{t("ou solte na janela")}</span>
                      </button>
                      <button
                        disabled={goalPhotos().length >= MAX_PHOTOS}
                        onClick={() => {
                          material.setOpen(false);
                          pickPhotos(addPhotos);
                        }}
                      >
                        <span>
                          <Icon name="image" size={14} />{" "}{t("Fotos do material…")}
                        </span>
                        <span class="mono">{t("ou cole aqui")}</span>
                      </button>
                      <Show when={docs().length}>
                        <h6>{t("Da biblioteca")}</h6>
                        <For each={docs().slice(0, 8)}>
                          {(d) => (
                            <button
                              classList={{ on: goalDocs().some((x) => x.id === d.id) }}
                              aria-pressed={goalDocs().some((x) => x.id === d.id)}
                              disabled={!goalDocs().some((x) => x.id === d.id) && goalDocs().length >= MAX_SESSION_DOCS}
                              onClick={() => {
                                // Several can study together: each pick adds or takes away one.
                                if (goalDocs().some((x) => x.id === d.id)) setGoalDocs((all) => all.filter((x) => x.id !== d.id));
                                else addGoalDocs([d]);
                                input?.focus();
                              }}
                            >
                              <span class="menu-title">{d.title}</span>
                              <span class="mono">{t("{pages} p.", { pages: d.pages })}</span>
                            </button>
                          )}
                        </For>
                      </Show>
                    </div>
                  </Presence>
                </div>
                <span class="grow" />
                <span class="hint">{t("Enter para começar")}</span>
                <Mic target={() => input} size={16} />
                <button class="send" disabled={(!goal().trim() && !goalDocs().length && !goalPhotos().length) || starting()} onClick={start} aria-label={t("Começar")}>
                  <Icon name="send" size={16} />
                </button>
              </div>
            </div>

            <Switch>
              <Match when={resume()}>{(s) => <Resume session={s()} />}</Match>
              <Match when={mistake()}>{(m) => <Mend mistake={m()} />}</Match>
            </Switch>
          </Show>
        </div>

        <Show when={!welcome() && !connect()}>
          <div class="board">
            <SessionList
              except={resume()?.id}
              starters={starters()}
              onStarter={(t) => {
                setGoal(t);
                input?.focus();
              }}
            />
            <div class="board-side">
              <TodayPanel />
              {/* When a mistake is under the prompt, it isn't repeated under it. */}
              <Show when={!mistake()}>
                <SidePanels />
              </Show>
            </div>
          </div>
        </Show>
      </div>
    </div>
  );
}

/** The mascot on the home screen follows the pointer and reacts to being pointed at. */
function HeroMascot(props: { busy: boolean; worried: boolean }) {
  const [look, setLook] = createSignal<[number, number]>([0, 0]);
  const [hover, setHover] = createSignal(false);
  const [poked, setPoked] = createSignal(false);
  // A short window gets the smaller head, so the board under it fits (home.css, the same height).
  const low = matchMedia("(min-width: 761px) and (max-height: 1040px)");
  const [short, setShort] = createSignal(low.matches);
  const resize = () => setShort(low.matches);
  low.addEventListener("change", resize);
  onCleanup(() => low.removeEventListener("change", resize));
  let el!: HTMLButtonElement;
  let timer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      setLook([clamp((e.clientX - r.left - r.width / 2) / 420), clamp(-(e.clientY - r.top - r.height / 2) / 320)]);
    };
    const away = () => setLook([0, 0]);
    window.addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", away);
    onCleanup(() => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", away);
      clearTimeout(timer);
    });
  });

  const mood = (): Mood => (props.busy ? "thinking" : poked() ? "excited" : hover() ? "happy" : props.worried ? "worried" : "idle");

  return (
    <button
      ref={el}
      class="hero-mascot"
      tabindex="-1"
      aria-hidden="true"
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onClick={() => {
        setPoked(true);
        clearTimeout(timer);
        timer = setTimeout(() => setPoked(false), 1400);
      }}
    >
      {/* Keyed: drawn anew for its size, so its pixels stay whole. */}
      <Show when={short() ? 88 : 112} keyed>
        {(size) => <Mascot size={size} mood={mood()} look={look()} />}
      </Show>
    </button>
  );
}
