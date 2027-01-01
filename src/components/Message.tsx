import { For, Index, Match, Show, Switch, createContext, createMemo, createSignal, useContext } from "solid-js";
import type { AssistantBody, Message, UserBody } from "../lib/ipc";
import { renderMarkdown, sanitize } from "../lib/markdown";
import { citedDoc, keepSegments, openingText, parseSegments, type Question, type Segment } from "../lib/tutor/protocol";
import { Icon } from "./Icon";
import { PenMark } from "./PenMark";
import { parseBlock } from "../blocks";
import { t, tx } from "../lib/i18n";
import { PhotoStrip } from "./PhotoStrip";

/** Inside a session that studies documents, their titles in order: page citations become links. */
export const CiteContext = createContext<() => { title: string }[]>(() => []);

// "p. 42", "pp. 41-43", "pág. 7", "página 12". Only digits are captured, so the
// markup added below can never carry anything from the model's text.
const PAGE = String.raw`(pp?\.|p[áa]g(?:s|inas?)?\.?)(\s?)(\d{1,4})((?:\s?[-–]\s?\d{1,4})?)`;
const CITE = new RegExp(String.raw`\b${PAGE}`, "gi");
// With several documents: "(Name, p. 42)".
const NAMED = new RegExp(String.raw`(\()([^()<>]{1,60}?),\s*${PAGE}(\))`, "gi");

const button = (doc: number, page: string, m: string) => `<button type="button" class="cite" data-doc="${doc}" data-page="${page}">${m}</button>`;

/** Turns page citations in rendered HTML into buttons, touching text only, never tags. A citation
 * that names no document, or none of these, opens the first. */
function linkCites(html: string, docs: { title: string }[]) {
  return html.replace(/(^|>)([^<]+)/g, (_, gt: string, text: string) => {
    const named: string[] = [];
    // Named ones first, set aside so the plain pass doesn't link their page twice.
    const rest =
      docs.length > 1
        ? text.replace(NAMED, (m, _o, name: string, _w, _s, page: string) => {
            const i = citedDoc(name.replace(/&[a-z]+;|&#\d+;/g, " "), docs);
            named.push(button(Math.max(0, i), page, m));
            return `\u0000${named.length - 1}\u0000`;
          })
        : text;
    return gt + rest.replace(CITE, (m, _w, _s, page: string) => button(0, page, m)).replace(/\u0000(\d+)\u0000/g, (_m, i: string) => named[+i]);
  });
}

export function Markdown(props: { text: string; class?: string }) {
  const cites = useContext(CiteContext);
  const html = createMemo(() => (cites().length ? sanitize(linkCites(renderMarkdown(props.text), cites())) : renderMarkdown(props.text)));
  return <div class={`md ${props.class ?? ""}`} innerHTML={html()} onClick={copyCode} />;
}

/** The copy button over a code block, which comes as HTML (lib/markdown.ts). */
async function copyCode(e: MouseEvent) {
  const b = (e.target as Element).closest?.(".code-copy");
  const code = b?.closest(".code-box")?.querySelector("code")?.textContent;
  if (!b || code == null) return;
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    return;
  }
  b.textContent = t("Copiado");
  setTimeout(() => (b.textContent = t("Copiar")), 1500);
}

export function QuestionCard(props: {
  q: Question;
  /** Its place among the lesson's questions; surveys have none. */
  number?: number;
  /** In a mock exam, which holds the key back until the end. */
  exam?: boolean;
  /** Interactive when this is the question awaiting an answer. */
  pending: boolean;
  selected?: number | null;
  onSelect?: (i: number) => void;
  answered?: UserBody["choice"];
  /** Given, a picked option offers how sure you are right under it, and choosing that sends. */
  onSure?: (value: number) => void;
  /** For a question answered with a photo: opens the picker for it. */
  onAttach?: () => void;
  /** Answers are marked with the teacher's pen; not where the key is in doubt. */
  pen?: boolean;
}) {
  const graded = () => props.q.answer !== undefined;
  // Answered while you were here (it was the open question): the right and wrong marks play.
  // Answers already in the history just show their colours.
  let live = false;
  const isLive = () => (props.pending ? (live = true) : live);
  const numbered = () => !!props.number && !props.q.survey;
  // Options on show already say it's multiple choice: only what they don't say is written.
  const kind = () =>
    ({
      // A subject question that arrived without its answer key is graded by the tutor in its reply.
      choice: graded() || props.exam ? "" : props.q.survey ? t("Sem certo ou errado") : t("O tutor corrige na resposta"),
      open: t("Resposta aberta"),
      ink: t("Resolva no quadro"),
      photo: t("Responda com uma foto ou print"),
    })[props.q.kind];
  return (
    <div class="question" classList={{ pending: props.pending, [props.q.kind]: true }}>
      {/* The number alone, out in the margin, as on a printed exam. */}
      <Show when={numbered()}>
        <b class="q-num">
          <span class="sr-only">{t("Questão {n}", { n: props.number! })}</span>
          <span aria-hidden="true">{props.number}</span>
        </b>
      </Show>
      <Show when={kind()}>
        <div class="q-kind">
          <Show when={props.q.kind === "ink" || props.q.kind === "photo"}>
            <Icon name={props.q.kind === "ink" ? "pen" : "image"} size={14} />
          </Show>
          {kind()}
        </div>
      </Show>
      <Markdown text={props.q.prompt} class="q-prompt" />
      <Show when={props.q.kind === "photo" && props.pending && props.onAttach}>
        <div class="q-photo">
          <button class="btn primary" onClick={() => props.onAttach!()}>
            <Icon name="attach" size={15} />
            {t("Anexar foto ou print")}
          </button>
          <span class="faint">{t("ou cole com Ctrl+V, ou arraste a imagem para cá")}</span>
        </div>
      </Show>
      <Show when={props.q.kind === "choice" && props.q.options}>
        <div class="q-options" classList={{ live: isLive(), penned: !!props.pen }}>
          <For each={props.q.options}>
            {(opt, i) => {
              const state = () => {
                const a = props.answered;
                if (!a || !graded()) return (a ? a.index : props.selected) === i() ? "selected" : "";
                if (i() === a.index) return a.correct === false ? "wrong" : a.correct ? "right" : "selected";
                if (a.correct === false && i() === a.correctIndex) return "right";
                return "";
              };
              const asking = () => !!props.onSure && props.pending && !props.q.survey && props.selected === i();
              return (
                <>
                  <button class={`q-opt ${state()}`} disabled={!props.pending} onClick={() => props.onSelect?.(i())} aria-expanded={props.onSure && !props.q.survey ? asking() : undefined}>
                    <span class="letter">{String.fromCharCode(65 + i())}</span>
                    <Markdown text={opt} />
                    {/* On what they picked only: the right one they missed just shows its colour. */}
                    <Show when={props.pen && props.answered?.index === i() && (state() === "right" || state() === "wrong") && state()}>
                      {(s) => <PenMark kind={s() as "right" | "wrong"} label={s() === "right" ? t("Certa") : t("Errada")} seed={props.q.prompt + i()} draw={isLive()} />}
                    </Show>
                  </button>
                  {/* The second half of the answer, where the eye already is: how sure, and that sends it. */}
                  <Show when={asking()}>
                    <div class="q-sure" ref={(el) => requestAnimationFrame(() => el.scrollIntoView({ block: "nearest" }))} role="group" aria-label={t("Quão certo você está? Escolher envia a resposta.")}>
                      <span>{t("Quão certo?")}</span>
                      <For each={CONFIDENCE}>
                        {(c, k) => (
                          <button type="button" onClick={() => props.onSure!(c.value)}>
                            <i class="sure" style={{ "--v": `${c.value}%` }} aria-hidden="true" />
                            {c.label}
                            <kbd>{k() + 1}</kbd>
                          </button>
                        )}
                      </For>
                    </div>
                  </Show>
                </>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}

/** The segment when it is of this type, typed as such; false otherwise (for <Match when>). */
const of = <K extends Segment["type"]>(s: Segment, type: K) => s.type === type && (s as Extract<Segment, { type: K }>);

/** A feature block the tutor wrote (blocks/), drawn by its own `render`; nothing when unknown. */
function BlockView(props: { tag: string; json: unknown }) {
  const b = createMemo(() => parseBlock(props.tag, props.json));
  return <>{b()?.block.render?.(b()!.data)}</>;
}

export function AssistantMessage(props: {
  text: string;
  streaming?: boolean;
  pending?: boolean;
  selected?: number | null;
  onSelect?: (i: number) => void;
  answered?: UserBody["choice"];
  error?: string;
  /** The message's id, for search to scroll to it. */
  id?: string;
  /** It answers a turn that sent the board: the tutor had it, as an image or read into text. */
  sawInk?: boolean;
  /** The number of the question it asks, if it asks one. */
  number?: number;
  /** Just arrived in this visit: it plays its entrance. */
  enter?: boolean;
  /** For the question awaiting an answer: how sure, which sends it (QuestionCard). */
  onSure?: (value: number) => void;
  onAttach?: () => void;
}) {
  // While streaming each delta parses anew; a part that hasn't changed keeps the object it had, so
  // only the part still arriving renders again (a board or a model above it isn't rebuilt).
  const segs = createMemo<Segment[]>((prev) => keepSegments(prev, parseSegments(props.text, props.streaming)));
  return (
    <div class="msg assistant" classList={{ streaming: !!props.streaming, enter: !!props.enter }} data-msg={props.id}>
      <Show when={props.sawInk}>
        <div class="chip">
          <Icon name="pen" size={14} />{" "}{t("Viu o seu quadro")}
        </div>
      </Show>
      {/* By position, not by object: the parts already shown keep their nodes. */}
      <Index each={segs()}>
        {(s) => (
          <Switch>
            <Match when={of(s(), "md")}>{(m) => <Markdown text={m().text} />}</Match>
            <Match when={of(s(), "question")}>
              {(q) => (
                <QuestionCard
                  q={q().question}
                  number={props.number}
                  pending={!!props.pending}
                  selected={props.selected}
                  onSelect={props.onSelect}
                  answered={props.answered}
                  onSure={props.onSure}
                  onAttach={props.onAttach}
                  pen
                />
              )}
            </Match>
            <Match when={of(s(), "block")}>{(b) => <BlockView tag={b().tag} json={b().json} />}</Match>
            <Match when={s().type === "plan"}>
              <div class="chip">
                <Icon name="map" size={14} />{" "}{t("Plano atualizado")}
              </div>
            </Match>
            <Match when={of(s(), "learned")}>
              {(l) => (
                <div class="chip good" title={l().nodes.map((n) => n.statement).join("\n")}>
                  <Icon name="graph" size={14} />{" "}{t("+{length} no grafo", { length: l().nodes.length })}
                </div>
              )}
            </Match>
            <Match when={of(s(), "phase")}>
              {(p) => <div class="chip">{t("Fase: {x}", { x: PHASE_LABEL[p().phase] })}</div>}
            </Match>
            <Match when={of(s(), "read")}>
              {(r) => (
                <div class="chip">
                  <Icon name="book" size={14} />{" "}{r().pages.length === 1 ? t("Leu a página {pages}", { pages: r().pages[0] }) : t("Leu as páginas {pages}", { pages: r().pages.join(", ") })}
                </div>
              )}
            </Match>
          </Switch>
        )}
      </Index>
      <Show when={props.streaming && !props.text}>
        <div class="typing">
          <i />
          <i />
          <i />
        </div>
      </Show>
      <Show when={props.error}>
        <div class="error-box">{props.error}</div>
      </Show>
    </div>
  );
}

export type Ask = NonNullable<UserBody["ask"]>;

/** The quick requests about the tutor's latest message, as buttons and as the learner's message. */
export const ASKS: { kind: Ask; label: string; hint: string }[] = [
  { kind: "lost", label: t("Não entendi"), hint: t("O tutor explica de outro jeito") },
  { kind: "example", label: t("Outro exemplo"), hint: t("A mesma ideia em outro caso") },
  { kind: "simpler", label: t("Mais simples"), hint: t("Palavras do dia a dia, passos menores") },
  { kind: "why", label: t("Por quê?"), hint: t("A razão por trás do último passo") },
];

export const PHASE_LABEL: Record<string, string> = {
  probe: t("Diagnóstico"),
  plan: t("Planejando"),
  teach: t("Ensinando"),
  practice: t("Prática"),
  done: t("Concluído"),
};

/** How sure of an answer, in three steps: what the tutor gets is the number. */
export const CONFIDENCE = [
  { value: 20, label: t("Não sei bem") },
  { value: 60, label: t("Acho que sim") },
  { value: 95, label: t("Tenho certeza") },
];

function UserMessage(props: { body: UserBody; id?: string; enter?: boolean; goal?: string; mark?: boolean | null }) {
  const [showThinking, setShowThinking] = createSignal(false);
  const [zoom, setZoom] = createSignal(false);
  const b = () => props.body;
  return (
    <div class="msg user" classList={{ enter: !!props.enter, picked: !!props.body.choice }} data-msg={props.id}>
      <Show when={props.mark != null}>
        <PenMark kind={props.mark ? "right" : "wrong"} label={props.mark ? t("Certa") : t("Errada")} seed={props.id} draw={props.enter} />
      </Show>
      <Show when={b().choice}>
        {(c) => (
          // The option marked in the question says it already; here it's for who listens.
          <div class="sr-only">
            {t("Opção {letter}", { letter: String.fromCharCode(65 + c().index) })}
          </div>
        )}
      </Show>
      <Show when={b().ask}>
        {(k) => <div class="ask-line">{ASKS.find((a) => a.kind === k())?.label}</div>}
      </Show>
      <Show when={b().quote}>{(q) => <blockquote class="quote-line">{q()}</blockquote>}</Show>
      <Show when={b().page}>
        {(p) => (
          <div class="about-page">
            {tx("Sobre a {page}", {
              page: (
                <button class="cite" data-doc-id={b().doc} data-page={p()} title={t("Abrir a página")}>
                  {t("p. {p}", { p: p() })}
                </button>
              ),
            })}
          </div>
        )}
      </Show>
      <Show when={b().text.trim()}>
        <div class="user-text">{props.goal ? openingText(b().text, props.goal) : b().text}</div>
      </Show>
      <Show when={b().photos?.length}>
        <PhotoStrip photos={b().photos!} class="sent" />
      </Show>
      <Show when={b().ink}>
        <button class="ink-open" onClick={() => setZoom(!zoom())} aria-expanded={zoom()} title={zoom() ? t("Diminuir o desenho") : t("Ampliar o desenho")}>
          <img class="ink-thumb" classList={{ zoom: zoom() }} src={b().ink} alt={t("Resolução à mão")} />
        </button>
      </Show>
      <div class="meta">
        <Show when={b().confidence !== undefined}>
          <span class="conf" style={{ "--v": `${b().confidence}%` }}>
            <i class="sure" aria-hidden="true" />
            {CONFIDENCE.find((c) => c.value === b().confidence)?.label ?? t("confiança {confidence}%", { confidence: b().confidence })}
          </span>
        </Show>
        <Show when={b().thinking?.trim()}>
          <button class="link small" onClick={() => setShowThinking(!showThinking())}>
            {showThinking() ? t("ocultar pensamento") : t("ver pensamento")}
          </button>
        </Show>
      </div>
      <Show when={showThinking()}>
        <div class="thinking-view">{b().thinking}</div>
      </Show>
    </div>
  );
}

export function MessageView(props: {
  m: Message;
  prev?: Message;
  next?: Message;
  pending?: boolean;
  number?: number;
  /** On the session's first message: its goal. */
  goal?: string;
  selected?: number | null;
  onSelect?: (i: number) => void;
  /** Just arrived in this visit: it plays its entrance. */
  enter?: boolean;
  onSure?: (value: number) => void;
  onAttach?: () => void;
  /** Whether this answer of the learner's was right, once somebody marked it. */
  mark?: boolean;
}) {
  // An option with a key has its mark on the card; the rest carry theirs beside the answer.
  const mark = () => ((props.m.body as UserBody).choice?.correct != null ? null : props.mark);
  return (
    <Show when={props.m.role === "assistant"} fallback={<UserMessage body={props.m.body as UserBody} id={props.m.id} enter={props.enter} goal={props.goal} mark={mark()} />}>
      <AssistantMessage
        enter={props.enter}
        onSure={props.onSure}
        onAttach={props.onAttach}
        id={props.m.id}
        text={(props.m.body as AssistantBody).text}
        error={(props.m.body as AssistantBody).error}
        pending={props.pending}
        number={props.number}
        selected={props.selected}
        onSelect={props.onSelect}
        answered={props.next?.role === "user" ? (props.next.body as UserBody).choice : undefined}
        sawInk={props.prev?.role === "user" && !!(props.prev.body as UserBody).ink}
      />
    </Show>
  );
}
