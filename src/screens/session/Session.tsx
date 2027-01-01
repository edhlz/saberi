import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { Presence, glide } from "../../lib/motion";
import { createPopover } from "../../components/Popover";
import { Cancelled, readPages, runTurn, type Turn } from "../../lib/tutor/agent";
import { api, type AssistantBody, type Doc, type Message, type Session, type UsageSummary, type UserBody } from "../../lib/ipc";
import { inkAutoOpen, inkSide, reducedMotion } from "../../lib/prefs";
import { lastQuestion } from "../../lib/tutor/protocol";
import { PLAN, unpriced } from "../../lib/tutor/models";
import { MAX_SESSION_DOCS, formatSpent, formatTokens, openSettings, pref, refreshLibrary, setImportInto, setPhotosInto, settings } from "../../lib/store";
import { MAX_PHOTOS, imageFiles, photosFrom, pickPhotos } from "../../lib/tutor/vision";
import { PhotoStrip } from "../../components/PhotoStrip";
import { daysUntil, examDate, examIn } from "../../lib/study/deadline";
import { PdfViewer } from "../library/PdfViewer";
import { SessionDocs } from "./SessionDocs";
import { Icon } from "../../components/Icon";
import { InkPad, type InkApi } from "../../components/InkPad";
import { ordered } from "./LessonMap";
import { Mascot, type Mood } from "../../components/Mascot";
import { Mic } from "../../components/Mic";
import { ResumeCard, SessionMenu } from "./SessionTools";
import { TopBar, homeCrumb } from "../../components/TopBar";
import { Skeleton } from "../../components/Skeleton";
import { SessionNotes } from "./SessionNotes";
import { marksOf } from "../../lib/tutor/evidence";
import { ASKS, AssistantMessage, CONFIDENCE, CiteContext, MessageView, PHASE_LABEL, type Ask } from "../../components/Message";
import { original, t } from "../../lib/i18n";

/** Characters of a selected passage sent with a question about it. */
const QUOTE_MAX = 600;

export function SessionView(props: { id: string; focus?: string }) {
  const [session, setSession] = createSignal<Session | null>(null);
  let answerBox: HTMLTextAreaElement | undefined;
  const [messages, setMessages] = createSignal<Message[]>([]);
  const [streamText, setStreamText] = createSignal<string | null>(null);
  const [status, setStatus] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [usage, setUsage] = createSignal<UsageSummary | null>(null);
  /** A model in use is paid by the token and has no price: the cost isn't known. */
  const noPrice = () => !!settings() && unpriced(settings()!).length > 0;
  /** About how many messages today's free allowance has left; undefined without one. */

  const [text, setText] = createSignal("");
  const [thinking, setThinking] = createSignal("");
  /** How sure the learner is of this answer; null when they didn't say, and then none is sent. */
  const [confidence, setConfidence] = createSignal<number | null>(null);
  const [choice, setChoice] = createSignal<number | null>(null);
  const help = createPopover();
  const add = createPopover();
  const [attachInk, setAttachInk] = createSignal(false);
  /** Photos of their material going with the next message. */
  const [photos, setPhotos] = createSignal<string[]>([]);
  const addPhotos = (more: string[]) => setPhotos((have) => [...have, ...more].slice(0, MAX_PHOTOS));

  // Every session opens with the board closed; it opens when asked for, or for an ink question.
  const [inkOpen, setInkOpen] = createSignal(false);
  /** Set once the conversation is in: a question already waiting when it loads doesn't open the board. */
  let loaded = false;
  const [mapOpen, setMapOpen] = pref("map.open", true);
  // On a phone the map has no room beside the conversation: it opens as a sheet from the bottom.
  const [mapSheet, setMapSheet] = createSignal(false);
  /** Where the lesson is, for its heading: the step being taught, or before there's a plan, the phase. */
  const head = createMemo(() => {
    const s = session();
    if (!s) return null;
    const nodes = s.plan?.nodes.length ? ordered(s.plan) : [];
    const i = nodes.findIndex((n) => n.status === "current");
    const dot = s.mode === "practice" ? "practice" : s.phase;
    if (s.phase === "done") return { dot, kicker: t("Lição concluída"), title: s.title, mark: true };
    if (s.mode !== "practice" && i >= 0)
      return { dot, kicker: t("Passo {n} de {total}", { n: i + 1, total: nodes.length }), title: nodes[i].label, mark: true };
    return { dot, kicker: s.mode === "practice" ? t("Prática") : PHASE_LABEL[s.phase], title: s.title, mark: false };
  });
  // A step of the plan done: the mascot is glad of it, for a moment.
  const stepsDone = () => (session()?.plan?.nodes ?? []).filter((n) => n.status === "done").length;
  createEffect(on(stepsDone, (n, prev) => prev !== undefined && n > prev && react("happy"), { defer: true }));
  createEffect(() => {
    if (!mapSheet()) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMapSheet(false);
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });
  // Closed until asked for: the answer box is the one place to type; this joins it on demand.
  const [thinkOpen, setThinkOpen] = pref("thinking.open", false);
  const [inkCount, setInkCount] = createSignal(0);
  /** The session's documents still in the library, in its order; `missing` counts the others. */
  const [docs, setDocs] = createSignal<Doc[]>([]);
  const [missing, setMissing] = createSignal(0);
  /** The page open in the viewer, and its document. */
  const [viewing, setViewing] = createSignal<{ doc: Doc; page: number } | null>(null);

  let ink: InkApi | undefined;
  /** The board was opened from the attach menu: what's drawn there goes with the answer. */
  let attachOnDraw = false;
  let turn: Turn | null = null;
  let scroller!: HTMLDivElement;
  let stick = true;

  const busy = () => streamText() !== null || status() !== null;
  /** A reply came in this visit: there is something to announce. */
  const [answeredHere, setAnsweredHere] = createSignal(false);
  createEffect(on(busy, (now, before) => before && !now && setAnsweredHere(true), { defer: true }));

  // Selecting part of the tutor's answer offers to ask about it; the passage goes with the message.
  const [quote, setQuote] = createSignal<string | null>(null);
  const [picked, setPicked] = createSignal<{ text: string; x: number; y: number } | null>(null);
  function pickPassage() {
    // Read after the browser settles the selection (a click inside it clears it only then).
    requestAnimationFrame(() => {
      const sel = getSelection();
      const text = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
      const node = sel?.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null;
      const el = node instanceof Element ? node : node?.parentElement;
      if (!sel || sel.isCollapsed || text.length < 2 || !el?.closest(".msg.assistant")) return setPicked(null);
      const r = sel.getRangeAt(0).getBoundingClientRect();
      const main = scroller.parentElement!.getBoundingClientRect();
      setPicked({
        text: text.slice(0, QUOTE_MAX),
        x: Math.min(Math.max(r.left + r.width / 2 - main.left, 90), main.width - 90),
        y: Math.max(r.top - main.top - 40, 4),
      });
    });
  }
  const last = () => messages()[messages().length - 1];
  const pendingQ = createMemo(() => {
    const m = last();
    return m?.role === "assistant" ? lastQuestion((m.body as AssistantBody).text) : null;
  });

  // An ink question opens the pad and pre-selects attaching it.
  createEffect(
    on(pendingQ, (q) => {
      setChoice(null);
      if (q?.kind === "ink") {
        if (loaded && inkAutoOpen()) setInkOpen(true);
        setAttachInk(true);
      }
    }),
  );

  // The mascot's reaction to the last thing that happened, shown for a moment.
  const [reaction, setReaction] = createSignal<Mood | null>(null);
  let reactionTimer: ReturnType<typeof setTimeout> | undefined;
  function react(m: Mood, ms = 2600) {
    setReaction(m);
    clearTimeout(reactionTimer);
    reactionTimer = setTimeout(() => setReaction(null), ms);
  }
  onCleanup(() => clearTimeout(reactionTimer));
  createEffect(on(() => session()?.phase, (p, prev) => prev && p === "done" && react("love", 4200), { defer: true }));

  const mood = (): Mood => {
    const r = reaction();
    if (r) return r;
    if (error()) return "dizzy";
    if (busy()) return streamText() ? "talk" : "thinking";
    if (session()?.phase === "done") return "happy";
    return "idle";
  };
  /** Glances at the board when the answer goes there, and down at the box while you type. */
  const look = (): [number, number] => {
    if (busy()) return [0, 0.25];
    if (pendingQ()?.kind === "ink") return [inkSide() === "left" ? -1 : 1, -0.2];
    if (text().trim()) return [0, -0.7];
    return [0, 0];
  };

  /** Follows the end of the thread. `smooth` glides there (a message you sent); without it, it
   * keeps pace with the tutor's text as it streams, where a glide would lag behind. */
  function scrollDown(force = false, smooth = false) {
    if (!force && !stick) return;
    requestAnimationFrame(() =>
      scroller?.scrollTo({ top: scroller.scrollHeight, behavior: smooth && !reducedMotion() ? "smooth" : "auto" }),
    );
  }

  /** Messages that arrived during this visit: only these play their entrance. The history
   * that loads with the session, and the reply that just streamed in, are already there. */
  const fresh = new Set<string>();

  // Opened from search on one message: bring it into view and mark it for a moment.
  let shown: string | undefined;
  createEffect(
    on([() => props.focus, () => messages().length], ([focus, n]) => {
      if (!focus || !n || focus === shown) return;
      shown = focus;
      requestAnimationFrame(() => {
        const el = scroller?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(focus)}"]`);
        if (!el) return;
        stick = false;
        el.scrollIntoView({ block: "center" });
        // The messages around it are drawn now, at their real heights (older ones off the screen
        // wait for that, styles/session.css): centred again on where it ended up.
        requestAnimationFrame(() => el.scrollIntoView({ block: "center" }));
        el.classList.add("found");
        setTimeout(() => el.classList.remove("found"), 2000);
      });
    }),
  );

  /** Brings one message into view and marks it for a moment (from the margin's notes). */
  function jump(id: string) {
    const el = scroller?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`);
    if (!el) return;
    stick = false;
    el.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    // Messages drawn on the way in may have moved it: once there, centred again if it's off.
    setTimeout(() => {
      const r = el.getBoundingClientRect();
      const box = scroller!.getBoundingClientRect();
      if (Math.abs(r.top + r.height / 2 - (box.top + box.height / 2)) > 48) el.scrollIntoView({ block: "center" });
    }, 600);
    el.classList.remove("found");
    void el.offsetWidth;
    el.classList.add("found");
    setTimeout(() => el.classList.remove("found"), 2000);
  }

  /** Shows why something failed. */
  function failed(e: unknown) {
    setError(String((e as Error)?.message ?? e));
  }

  /** A message on its way to be saved: a second Enter meanwhile doesn't send it twice. */
  let sending = false;

  async function load() {
    const { session, messages } = await api.sessionGet(props.id);
    setSession(session);
    await loadDocs(session.doc_ids);
    setMessages(messages);
    loaded = true;
    setUsage(await api.usageSummary(props.id));
    // Opened from search on a message: the effect below scrolls to it instead.
    if (!props.focus) scrollDown(true);
    // A trailing user message means the tutor still owes a reply. Just sent, the reply was lost
    // on the way and comes now; older, it waits to be asked, since another tab or computer may be
    // answering it already and each answer is paid.
    const owed = last();
    if (owed?.role === "user") {
      if (Date.now() - owed.created_at < 2 * 60_000) respond();
      else setError(t("O tutor ainda não respondeu à sua última mensagem."));
    }
  }

  /** The streamed text not yet drawn (onDelta). */
  let latest: string | null = null;

  function respond() {
    const s = session();
    if (!s || busy()) return;
    setError(null);
    latest = null;
    setStreamText("");
    turn = runTurn(s, messages(), {
      onStatus: setStatus,
      // Deltas come faster than the screen draws: the latest is shown once per frame.
      onDelta: (t) => {
        const first = latest === null;
        latest = t;
        if (first)
          requestAnimationFrame(() => {
            if (latest !== null && streamText() !== null) setStreamText(latest);
            latest = null;
            scrollDown();
          });
      },
      onUsage: setUsage,
    });
    let more = false;
    turn.done
      .then(({ message, session, followUp, error, learned }) => {
        if (followUp) fresh.add(followUp.id);
        if (learned > 0) react("excited", 2200);
        setMessages([...messages(), message, ...(followUp ? [followUp] : [])]);
        setSession(session);
        more = !!followUp;
        if (error) failed(error);
        refreshLibrary({ ideas: learned > 0 });
      })
      .catch((e) => failed(e instanceof Cancelled ? t("Você parou antes da resposta.") : e))
      .finally(() => {
        turn = null;
        latest = null;
        setStreamText(null);
        setStatus(null);
        scrollDown();
        // The tutor asked to read pages; they are in, so it continues.
        if (more) respond();
      });
  }

  async function send() {
    const s = session();
    if (!s || busy()) return;
    const q = pendingQ();
    const body: UserBody = { text: text().trim() };
    // A question about a passage isn't an answer: the pick and the confidence wait for the reply.
    const quoted = quote();
    if (quoted) {
      body.quote = quoted;
      if (attachInk() && ink && !ink.isEmpty()) body.ink = ink.exportPng() ?? undefined;
      if (photos().length) body.photos = photos();
      return post(s, body);
    }
    if (q?.kind === "choice" && choice() !== null) {
      const idx = choice()!;
      body.choice = {
        index: idx,
        correct: q.answer === undefined ? null : idx === q.answer,
        correctIndex: q.answer,
        survey: q.survey,
        order: q.order,
        text: q.options?.[idx],
      };
      if (body.choice.correct !== null) react(body.choice.correct ? "happy" : "worried");
    }
    if (q && !q.survey && confidence() !== null) body.confidence = confidence()!;
    if (thinking().trim()) body.thinking = thinking().trim();
    if (attachInk() && ink && !ink.isEmpty()) body.ink = ink.exportPng() ?? undefined;
    if (photos().length) body.photos = photos();
    if (!body.text && !body.choice && !body.ink && !body.photos) return;
    return post(s, body);
  }

  /** An option picked. A survey has no right answer to be sure of, so picking it sends. */
  function pick(i: number) {
    setChoice(i);
    if (pendingQ()?.survey) send();
  }

  /** How sure, chosen under the picked option: the answer goes with it. */
  function sure(v: number) {
    setConfidence(v);
    send();
  }

  // On a multiple choice, the keys answer: A, B, C… pick; 1 to 3 say how sure, and send.
  onMount(() => {
    const key = (e: KeyboardEvent) => {
      const q = pendingQ();
      if (q?.kind !== "choice" || !q.options || busy() || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
      const k = e.key.toLowerCase();
      const i = k.length === 1 ? k.charCodeAt(0) - 97 : -1;
      if (i >= 0 && i < q.options.length) pick(i);
      else if (/^[1-3]$/.test(k) && choice() !== null && !q.survey) sure(CONFIDENCE[+k - 1].value);
      else if (k === "escape" && choice() !== null) setChoice(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });

  /** A quick request about the tutor's latest message. What's in the box stays there. */
  function ask(kind: Ask) {
    const s = session();
    if (!s || busy()) return;
    post(s, { text: "", ask: kind }, true);
  }

  async function post(s: Session, body: UserBody, keepDraft = false) {
    // What was written stays in the box when the message can't be saved, with the reason.
    if (sending) return;
    sending = true;
    setError(null);
    let m: Message;
    try {
      m = await api.messageAdd(s.id, "user", body);
    } catch (e) {
      failed(e);
      return;
    } finally {
      sending = false;
    }
    fresh.add(m.id);
    setMessages([...messages(), m]);
    setQuote(null);
    if (!keepDraft) {
      setText("");
      setThinking("");
      setConfidence(null);
      setChoice(null);
    }
    if (body.ink) {
      ink!.clear();
      setAttachInk(false);
    }
    if (body.photos) setPhotos([]);
    stick = true;
    scrollDown(true, true);
    respond();
  }

  async function loadDocs(ids: string[]) {
    const found = (await Promise.all(ids.map((id) => api.docGet(id).catch(() => null)))).filter((d): d is Doc => !!d);
    setDocs(found);
    setMissing(ids.length - found.length);
  }

  /** The session studies these documents from now on; the tutor reads them from its next turn. */
  async function setSessionDocs(ids: string[]) {
    const s = session();
    if (!s) return;
    const next = [...new Set(ids)].slice(0, MAX_SESSION_DOCS);
    await api.sessionSetDocs(s.id, next);
    setSession({ ...s, doc_ids: next });
    await loadDocs(next);
    refreshLibrary();
  }

  // PDFs imported while the session is open (its menu, or dropped on the window) join it.
  onMount(() => setImportInto(() => (added: Doc[]) => setSessionDocs([...(session()?.doc_ids ?? []), ...added.map((d) => d.id)])));
  onCleanup(() => setImportInto(null));
  // Photos dropped on the window while the session is open go with the next message.
  onMount(() => setPhotosInto(() => addPhotos));
  onCleanup(() => setPhotosInto(null));

  /** A picture pasted in the answer box (a screenshot of an exercise) goes with the message. */
  async function onPaste(e: ClipboardEvent) {
    const files = imageFiles([...(e.clipboardData?.files ?? [])]);
    if (!files.length) return;
    e.preventDefault();
    addPhotos(await photosFrom(files));
  }

  /** Opens a cited page: the document a citation names, or the session's first. */
  function openCite(b: HTMLElement) {
    const d = docs().find((d) => d.id === b.dataset.docId) ?? docs()[Number(b.dataset.doc) || 0] ?? docs()[0];
    if (d) setViewing({ doc: d, page: +b.dataset.page! || 1 });
  }

  /** Enter sends, Shift+Enter breaks the line (ignored mid-composition, e.g. IME input). */
  /** A question typed in the PDF viewer: sent with the text of that page. */
  async function askAboutPage(page: number, question: string) {
    const s = session();
    const doc = viewing()?.doc;
    if (!s || !doc || busy() || sending) return;
    sending = true;
    setError(null);
    let m: Message;
    try {
      m = await api.messageAdd(s.id, "user", { text: question, page, doc: doc.id });
    } catch (e) {
      failed(e);
      return;
    } finally {
      sending = false;
    }
    setMessages([...messages(), m]);
    setViewing(null);
    stick = true;
    scrollDown(true);
    const read = await readPages(s, messages(), [page], { onStatus: setStatus }, doc.id).catch(() => null);
    setStatus(null);
    if (read) setMessages([...messages(), read]);
    respond();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  }

  onMount(() => load().catch(failed));
  // The offer goes away with the selection.
  const unpick = () => getSelection()?.isCollapsed && setPicked(null);
  document.addEventListener("selectionchange", unpick);
  onCleanup(() => document.removeEventListener("selectionchange", unpick));
  onCleanup(() => turn?.cancel());

  const visible = () => messages().filter((m) => !(m.role === "user" && (m.body as UserBody).hidden));
  const marks = createMemo(() => marksOf(messages()));
  /** Each question's number in the lesson, counting those with an answer to find (not the surveys). */
  const qNumbers = createMemo(() => {
    const out = new Map<string, number>();
    for (const m of visible()) {
      if (m.role !== "assistant") continue;
      const q = lastQuestion((m.body as AssistantBody).text);
      if (q && !q.survey) out.set(m.id, out.size + 1);
    }
    return out;
  });
  const canSend = () =>
    !busy() && (text().trim().length > 0 || choice() !== null || !!quote() || photos().length > 0 || (attachInk() && inkCount() > 0));

  return (
    <div class="screen session">
      {/* The session's tools sit in the top bar's row; on a phone they wrap to a row of their own. */}
      <TopBar crumbs={[homeCrumb, { label: session()?.title ?? "…" }]}>
        <div class="subbar">
          <div class="seg" ref={glide}>
            <button classList={{ on: mapOpen() }} onClick={() => setMapOpen(true)}>
              {t("Com mapa")}
            </button>
            <button classList={{ on: !mapOpen() }} onClick={() => setMapOpen(false)}>
              {t("Foco")}
            </button>
          </div>
          <button class="status-pill map-pill" onClick={() => setMapSheet(true)} aria-haspopup="dialog">
            <Icon name="map" size={13} />
            {t("Mapa")}
          </button>
          {/* On a phone the board opens from here, not from a tab over the conversation. */}
          <button
            class="status-pill board-pill"
            classList={{ attention: pendingQ()?.kind === "ink" && !inkOpen(), drawn: inkCount() > 0 }}
            onClick={() => setInkOpen(true)}
          >
            <Icon name="pen" size={13} />
            {t("Quadro")}
          </button>
          <span class="grow" />
          <Show when={session()?.exam_at != null && examIn(session()!.exam_at!)}>
            {(label) => (
              <span class="status-pill exam-pill" classList={{ near: daysUntil(session()!.exam_at!) <= 3 }} title={examDate(session()!.exam_at!)}>
                <Icon name="calendar" size={13} />
                {label()}
              </span>
            )}
          </Show>
          <Show when={session()}>
            <SessionDocs
              docs={docs()}
              missing={missing()}
              onOpen={(doc) => setViewing({ doc, page: viewing()?.doc.id === doc.id ? viewing()!.page : 1 })}
              onChange={setSessionDocs}
            />
          </Show>
          <Show when={session()}>
            {(s) => (
              <SessionMenu
                session={s()}
                messages={messages()}
                // On an API key, what the session cost; Claude Code's plan isn't paid by the token.
                spent={
                  settings()?.teacher.provider_id !== PLAN && usage()
                    ? t("{cost} · {tokens} tokens", { cost: formatSpent(usage()!.session_cost, noPrice()), tokens: formatTokens(usage()!.session_tokens) })
                    : undefined
                }
                onSubject={(subject) => setSession({ ...s(), subject })}
                onExam={(exam_at) => setSession({ ...s(), exam_at })}
              />
            )}
          </Show>
        </div>
      </TopBar>

      <div class="session-body">
        <Show when={mapOpen()}>
          <aside class="side-map" aria-label={t("Mapa da lição")}>
            <h2>{t("Mapa da lição")}</h2>
            <SessionNotes plan={session()?.plan ?? null} messages={visible()} marks={marks()} onJump={jump} />
          </aside>
        </Show>

        <section class="chat" aria-label={t("Conversa com o tutor")}>
          <Show when={head()} fallback={<h1 class="sr-only">{session()?.title ?? t("Abrindo a sessão…")}</h1>}>
            {(h) => (
              <header class="lesson-head">
                <span class="lh-kicker">
                  <i class={h().dot} classList={{ live: busy() }} />
                  {h().kicker}
                </span>
                {/* Keyed by the title, so the highlighter swipes again when the step changes. */}
                <Show when={h().title} keyed>
                  {(title) => (
                    <h1>
                      <Show when={h().mark} fallback={title}>
                        <span class="hl" data-word={title}>
                          {title}
                        </span>
                      </Show>
                    </h1>
                  )}
                </Show>
              </header>
            )}
          </Show>
          <div
            class="scroller"
            ref={scroller}
            onScroll={() => {
              stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
              setPicked(null);
            }}
          >
            <div
              class="thread"
              onMouseUp={pickPassage}
              onKeyUp={pickPassage}
              onClick={(e) => {
                const b = (e.target as HTMLElement).closest<HTMLElement>(".cite");
                if (b) openCite(b);
              }}
            >
              {/* Says the reply started and ended; the words themselves are read from the thread. */}
              <p class="sr-only" role="status">
                {busy() ? t("O tutor está respondendo…") : answeredHere() ? t("O tutor respondeu.") : ""}
              </p>
              <CiteContext.Provider value={docs}>
              <Show when={!session()}>
                <Skeleton class="skel-thread" label={t("Abrindo a sessão…")} lines={[38, 100, 94, 72]} />
              </Show>
              <For each={visible()}>
                {(m, i) => (
                  <MessageView
                    m={m}
                    prev={visible()[i() - 1]}
                    next={visible()[i() + 1]}
                    pending={m === last() && !busy()}
                    number={qNumbers().get(m.id)}
                    mark={marks().get(m.id)}
                    goal={i() === 0 ? session()?.goal : undefined}
                    selected={choice()}
                    onSelect={pick}
                    onSure={sure}
                    onAttach={() => pickPhotos(addPhotos)}
                    enter={fresh.has(m.id)}
                  />
                )}
              </For>
              <Show when={session() && streamText() === null && !busy()}>
                <ResumeCard session={session()!} messages={visible()} waiting={!!pendingQ()} onContinue={() => answerBox?.focus()} />
              </Show>
              <Show when={streamText() !== null}>
                <AssistantMessage
                  text={streamText()!}
                  streaming
                  enter
                  number={qNumbers().size + 1}
                  sawInk={visible().at(-1)?.role === "user" && !!(visible().at(-1)!.body as UserBody).ink}
                />
              </Show>
              </CiteContext.Provider>
              <Show when={error()}>
                <div class="error-box">
                  {error()}
                  <span class="error-actions">
                    <Show when={/Configura/.test(original(error()!))}>
                      <button class="btn small" onClick={() => openSettings("models")}>
                        {t("Abrir Configurações")}
                      </button>
                    </Show>
                    {/* Only while a message waits for its answer: otherwise there's nothing to retry. */}
                    <Show when={last()?.role === "user"}>
                      <button class="btn small" onClick={respond}>
                        {t("Tentar de novo")}
                      </button>
                    </Show>
                  </span>
                </div>
              </Show>
            </div>
          </div>

          <Show when={picked()}>
            {(p) => (
              <button
                class="ask-passage"
                style={{ left: `${p().x}px`, top: `${p().y}px` }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuote(p().text);
                  setPicked(null);
                  getSelection()?.removeAllRanges();
                  answerBox?.focus();
                }}
              >
                <Icon name="search" size={13} />
                {t("Perguntar sobre isso")}
              </button>
            )}
          </Show>
          <div class="tutor-stand">
            <span>
              <Mascot size={72} mood={mood()} look={look()} />
            </span>
          </div>
          <div class="composer">
            <Show when={quote()}>
              {(q) => (
                <div class="quote-draft">
                  <span>
                    <b>{t("Sobre o trecho")}</b> “{q().length > 160 ? `${q().slice(0, 160)}…` : q()}”
                  </span>
                  <button class="icon-btn" onClick={() => setQuote(null)} title={t("Tirar o trecho")} aria-label={t("Tirar o trecho")}>
                    <Icon name="x" size={14} />
                  </button>
                </div>
              )}
            </Show>
            {/* What goes with the message. A drawing on the board offers itself; one click attaches it. */}
            <Show when={photos().length || inkCount() > 0}>
              <div class="attached">
                <Show when={photos().length}>
                  <PhotoStrip photos={photos()} onRemove={(i) => setPhotos((all) => all.filter((_, j) => j !== i))} />
                </Show>
                <Show when={inkCount() > 0}>
                  <Show
                    when={attachInk()}
                    fallback={
                      <button class="att-chip offer" onClick={() => setAttachInk(true)}>
                        <Icon name="plus" size={13} />
                        {t("Anexar o desenho do quadro")}
                      </button>
                    }
                  >
                    <span class="att-chip">
                      <button class="att-open" onClick={() => setInkOpen(true)} title={t("Abrir o quadro")}>
                        <span class="att-thumb">
                          <Icon name="pen" size={12} />
                        </span>
                        {t("Desenho do quadro")}
                      </button>
                      <button class="att-x" onClick={() => setAttachInk(false)} title={t("Não enviar o desenho")} aria-label={t("Não enviar o desenho")}>
                        <Icon name="x" size={12} />
                      </button>
                    </span>
                  </Show>
                </Show>
              </div>
            </Show>
            <Show when={busy()}>
              <span class="presence-status">{status() ?? t("Escrevendo…")}</span>
            </Show>
            {/* A multiple choice asks this under the option picked; the other questions, here. */}
            <Show when={pendingQ() && !pendingQ()!.survey && pendingQ()!.kind !== "choice"}>
              <div class="confidence" role="group" aria-label={t("Confiança")}>
                <span>{t("Confiança")}</span>
                <For each={CONFIDENCE}>
                  {(c) => (
                    <button
                      type="button"
                      classList={{ on: confidence() === c.value }}
                      aria-pressed={confidence() === c.value}
                      onClick={() => setConfidence(confidence() === c.value ? null : c.value)}
                    >
                      <i class="sure" style={{ "--v": `${c.value}%` }} aria-hidden="true" />
                      {c.label}
                    </button>
                  )}
                </For>
              </div>
            </Show>
            <Show when={thinkOpen()}>
              <textarea
                class="thinking"
                rows="2"
                placeholder={t("Pensando alto: como você está raciocinando, o que te deixa em dúvida…")}
                value={thinking()}
                onInput={(e) => setThinking(e.currentTarget.value)}
                onKeyDown={onKey}
              />
            </Show>
            <div class="row">
              <textarea
                ref={answerBox}
                class="answer"
                aria-label={t("Sua resposta ou pergunta…")}
                rows="2"
                placeholder={
                  quote()
                    ? t("Sua dúvida sobre o trecho (ou envie assim, para o tutor explicar)")
                    : pendingQ()?.kind === "choice"
                    ? t("Comentário opcional; escolha uma opção acima")
                    : pendingQ()?.kind === "ink"
                      ? t("Resolva no quadro → (comentário opcional)")
                      : pendingQ()?.kind === "photo"
                        ? t("Anexe a foto ou o print (comentário opcional)")
                        : t("Sua resposta ou pergunta…")
                }
                value={text()}
                onInput={(e) => setText(e.currentTarget.value)}
                onKeyDown={onKey}
                onPaste={onPaste}
              />
              <div class="bar">
                {/* Everything that goes with the answer, behind one button. */}
                <div class="add" ref={add.ref}>
                  <button
                    class="icon-btn"
                    classList={{ on: add.open() || thinkOpen() }}
                    onClick={add.toggle}
                    title={t("Anexar ou escrever o raciocínio")}
                    aria-label={t("Anexar ou escrever o raciocínio")}
                    aria-haspopup="menu"
                    aria-expanded={add.open()}
                  >
                    <Icon name="plus" />
                  </button>
                  <Presence when={add.open()}>
                    <div class="menu up add-menu" role="menu">
                      <button
                        role="menuitem"
                        disabled={photos().length >= MAX_PHOTOS}
                        onClick={() => {
                          add.setOpen(false);
                          pickPhotos(addPhotos);
                        }}
                      >
                        <Icon name="image" />
                        <span class="add-label">{t("Foto ou print")}</span>
                        <span class="muted">
                          {photos().length >= MAX_PHOTOS
                            ? t("Já são {n} fotos, o máximo", { n: MAX_PHOTOS })
                            : t("Do caderno ou da lista de exercícios; também dá para colar")}
                        </span>
                      </button>
                      <button
                        role="menuitem"
                        disabled={attachInk() && inkCount() > 0}
                        onClick={() => {
                          add.setOpen(false);
                          if (inkCount() > 0) setAttachInk(true);
                          else {
                            attachOnDraw = true;
                            setInkOpen(true);
                          }
                        }}
                      >
                        <Icon name="pen" />
                        <span class="add-label">{t("Desenho do quadro")}</span>
                        <span class="muted">
                          {inkCount() === 0
                            ? t("Abre o quadro: desenhe e ele vai junto")
                            : attachInk()
                              ? t("Já vai junto")
                              : t("O que está no quadro agora")}
                        </span>
                      </button>
                      <div class="menu-rule" />
                      <button
                        role="menuitemcheckbox"
                        aria-checked={thinkOpen()}
                        onClick={() => {
                          add.setOpen(false);
                          setThinkOpen(!thinkOpen());
                        }}
                      >
                        <Icon name="thought" />
                        <span class="add-label">
                          {t("Escrever o raciocínio")}
                          <Show when={thinkOpen()}>
                            <span class="add-on">{t("ligado")}</span>
                          </Show>
                        </span>
                        <span class="muted">{t("Como você está pensando, para o tutor ver onde travou")}</span>
                      </button>
                    </div>
                  </Presence>
                </div>
                {/* The quick requests about the tutor's last message, behind one button. */}
                <div class="ask-help" ref={help.ref}>
                  <button
                    class="help-chip"
                    classList={{ on: help.open() }}
                    disabled={busy() || last()?.role !== "assistant"}
                    onClick={help.toggle}
                    title={t("Pedir ajuda ao tutor")}
                    aria-haspopup="menu"
                    aria-expanded={help.open()}
                  >
                    <Icon name="help" size={16} />
                    {t("Ajuda")}
                  </button>
                  <Presence when={help.open()}>
                    <div class="menu up ask-menu" role="menu">
                      <For each={ASKS}>
                        {(a) => (
                          <button
                            role="menuitem"
                            onClick={() => {
                              help.setOpen(false);
                              ask(a.kind);
                            }}
                          >
                            <span>{a.label}</span>
                            <span class="muted">{a.hint}</span>
                          </button>
                        )}
                      </For>
                    </div>
                  </Presence>
                </div>
                <span class="grow" />
                <Mic target={() => answerBox} hint={session()?.title} />
                <Show
                  when={!busy()}
                  fallback={
                    <button class="btn raised send" onClick={() => turn?.cancel()} title={t("Parar")}>
                      <Icon name="stop" />
                    </button>
                  }
                >
                  <button class="btn raised send" disabled={!canSend()} onClick={send} title={t("Enviar (Enter; Shift+Enter quebra a linha)")}>
                    <Icon name="send" />
                  </button>
                </Show>
              </div>
            </div>
          </div>
        </section>

        {/* Another page of the same document moves the open viewer; another document opens anew. */}
        <Show when={viewing()?.doc} keyed>
          {(doc) => <PdfViewer doc={doc} page={viewing()?.page ?? 1} onClose={() => setViewing(null)} onAsk={askAboutPage} askBusy={busy()} />}
        </Show>
        <InkPad
          open={inkOpen()}
          onToggle={() => setInkOpen(!inkOpen())}
          attention={pendingQ()?.kind === "ink"}
          onChange={(n) => {
            setInkCount(n);
            if (n > 0 && (attachOnDraw || pendingQ()?.kind === "ink")) setAttachInk(true);
            if (n > 0) attachOnDraw = false;
          }}
          ref={(a) => (ink = a)}
        />
      </div>
      <Show when={mapSheet()}>
        <div class="map-scrim" onClick={() => setMapSheet(false)} />
        <aside class="map-sheet" role="dialog" aria-label={t("Mapa da lição")}>
          <header>
            <h2>{t("Mapa da lição")}</h2>
            <button class="icon-btn" onClick={() => setMapSheet(false)} aria-label={t("Fechar o mapa")}>
              <Icon name="x" size={16} />
            </button>
          </header>
          <SessionNotes
            plan={session()?.plan ?? null}
            messages={visible()}
            marks={marks()}
            onJump={(id) => {
              setMapSheet(false);
              jump(id);
            }}
          />
        </aside>
      </Show>
    </div>
  );
}
