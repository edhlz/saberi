// Runs one tutor turn: prepares context, streams the reply, then applies the
// protocol blocks (plan, phase, learned, read) to the session and the graph.
import { api, llmComplete, llmStream, tutorPrefs, type AssistantBody, type LlmEvent, type Message, type Session, type UsageSummary, type UserBody } from "../ipc";
import { buildPrompt, tutorSpec } from "./prompts";
import { buildHistory, outlineContext, parseSegments, sourceContext, turnContext, weakContext } from "./protocol";
import { closingContext, evidenceContext, gateLearned, returnContext } from "./evidence";
import { blocks, parseBlock, type TurnInfo } from "../../blocks";
import { ENOUGH, calibration, loadCalibration, type Level } from "./calibration";
import { graphChanged, heldGraph, note, report, settings } from "../store";
import { t } from "../i18n";
import { readPicture } from "./vision";
import { examContext } from "../study/deadline";
import { settleLearned } from "../study/ideas";

export interface TurnCallbacks {
  onStatus(status: string | null): void;
  onDelta(fullText: string): void;
  onUsage(u: UsageSummary): void;
}

export interface TurnResult {
  message: Message;
  session: Session;
  learned: number;
  /** A hidden turn carrying pages the tutor asked to read; the tutor should continue. */
  followUp?: Message;
  /** The stream broke after some text: what came is kept (and was paid), and this says why it stopped. */
  error?: string;
}

/** Stopped before the tutor began to answer: nothing was said, nothing to keep. */
export class Cancelled extends Error {}

/** Reads in a row allowed before the tutor must answer with what it has. */
const READ_CHAIN = 3;

/** Text to search the document with: the goal, where the plan is, and the latest exchange. */
function retrievalQuery(session: Session, messages: Message[]): string {
  const parts = [session.goal];
  for (const n of session.plan?.nodes ?? []) if (n.status === "current") parts.push(n.label);
  const lastUser = [...messages].reverse().find((m) => m.role === "user" && !(m.body as UserBody).source);
  if (lastUser) parts.push((lastUser.body as UserBody).text);
  const lastBot = [...messages].reverse().find((m) => m.role === "assistant");
  if (lastBot) parts.push((lastBot.body as AssistantBody).text.replace(/```[\s\S]*?```/g, "").slice(-500));
  return parts.join(" ");
}

/** Groups sorted page numbers into contiguous ranges. */
function ranges(pages: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of pages) {
    const r = out[out.length - 1];
    if (r && p === r[1] + 1) r[1] = p;
    else out.push([p, p]);
  }
  return out;
}

const pageLabel = (pages: number[]) =>
  ranges(pages)
    .map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`))
    .join(", ");

/** Answers a kx-read: adds the requested pages of document `docId` (the session's first when
 * not given) as a hidden turn. */
export async function readPages(
  session: Session,
  messages: Message[],
  pages: number[],
  cb: Pick<TurnCallbacks, "onStatus">,
  docId = session.doc_ids[0],
): Promise<Message> {
  // Reads from before a session could have several documents name none: they were its first.
  const ofThis = (b: UserBody) => (b.source?.doc ?? session.doc_ids[0]) === docId;
  // Count the reads since the learner last spoke.
  let chain = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const b = messages[i].body as UserBody;
    if (messages[i].role === "user" && !b.source) break;
    if (messages[i].role === "user" && b.source) chain++;
  }
  // Pages already handed over since the learner last spoke.
  const given = new Set<number>();
  for (let i = messages.length - 1; i >= 0; i--) {
    const b = messages[i].body as UserBody;
    if (messages[i].role === "user" && !b.source) break;
    if (messages[i].role === "user" && b.source && ofThis(b)) b.source.pages.forEach((p) => given.add(p));
  }
  let text: string;
  if (!docId) {
    text = "[source] There is no such document in this session. Use the documents listed at the end of your instructions.";
  } else if (pages.every((p) => given.has(p))) {
    text = `[source] Pages ${pages.join(", ")} are already above in this conversation. Use them and answer the learner now.`;
  } else if (chain >= READ_CHAIN) {
    text = "[source] Read limit reached for this turn. Answer the learner now with what you have read.";
  } else {
    cb.onStatus(t("Lendo p. {pages}…", { pages: pageLabel(pages) }));
    const doc = await api.docGet(docId);
    const found = (await Promise.all(ranges(pages).map(([a, b]) => api.docPages(docId, a, b)))).flat();
    const missing = pages.filter((p) => !found.some((f) => f.page_start === p));
    text =
      `[source] Text of the requested pages of "${doc?.title ?? "the document"}", fetched by the app (the learner didn't write it):\n\n` +
      found.map((f) => `[p. ${f.page_start}]\n${f.text.trim() || "(no extractable text on this page: it may be an image or a scan)"}`).join("\n\n") +
      (missing.length ? `\n\n[source] Pages ${missing.join(", ")} do not exist; the document has ${doc?.pages ?? "?"} pages.` : "");
  }
  return api.messageAdd(session.id, "user", { text, hidden: true, source: { pages, doc: docId } });
}

export interface Turn {
  done: Promise<TurnResult>;
  cancel(): void;
}

/** Reads handwriting with the vision model when one is configured separately. */
async function transcribeInk(session: Session, msg: Message, cb: TurnCallbacks): Promise<boolean> {
  const s = settings();
  const body = msg.body as UserBody;
  if (!s?.vision.model || !body.ink || body.inkTranscript) return false;
  const m = /^data:([^;]+);base64,(.*)$/.exec(body.ink);
  if (!m) return false;
  cb.onStatus(t("Lendo sua escrita…"));
  const r = await llmComplete({
    provider_id: s.vision.provider_id,
    model: s.vision.model,
    system: buildPrompt({ id: "ink" }),
    messages: [{ role: "user", content: [{ type: "image", media_type: m[1], data: m[2] }] }],
    // Generous: models that reason first spend part of it before the transcript.
    max_tokens: 6000,
  });
  body.inkTranscript = r.text.trim();
  await api.messageUpdate(msg.id, body);
  cb.onUsage(await api.usageAdd(session.id, s.vision.model, r.usage));
  return true;
}

/** Reads the photos of a learner's message into text, once: later turns send their transcript. */
async function transcribePhotos(session: Session, msg: Message, cb: TurnCallbacks): Promise<void> {
  const body = msg.body as UserBody;
  const photos = body.photos ?? [];
  if (!photos.length || (body.photoTranscripts?.length ?? 0) >= photos.length) return;
  cb.onStatus(photos.length > 1 ? t("Lendo as fotos…") : t("Lendo a foto…"));
  const said = [...(body.photoTranscripts ?? [])];
  for (let i = said.length; i < photos.length; i++) {
    // One that can't be read still goes as pixels with this turn; it's tried again on the next.
    try {
      said.push(await readPicture(photos[i], "photo", session.id));
    } catch {
      break;
    }
  }
  if (said.length === (body.photoTranscripts?.length ?? 0)) return;
  body.photoTranscripts = said;
  await api.messageUpdate(msg.id, body);
}

/** Their stated confidence against how often they were right, across the recent sessions,
 * once there is enough of it. Read from the cache; the first time, it loads for the next turn. */
function calibrationContext(): string {
  const levels = calibration();
  if (!levels) {
    loadCalibration().catch(note("calibration"));
    return "";
  }
  if (levels.reduce((n, l) => n + l.answers, 0) < ENOUGH) return "";
  const SAID = ["not sure", "think so", "certain"];
  const pct = (l: Level) => Math.round((l.right / l.answers) * 100);
  const lines = levels.map((l, i) => (l.answers ? `- when they say "${SAID[i]}": right ${pct(l)}% (${l.answers} answers)` : "")).filter(Boolean);
  const [low, , high] = levels;
  if (high.answers >= 3 && pct(high) < 70)
    lines.push("They are overconfident: even when certain they are often wrong. Ask them to check their work or justify a step before answering, and don't take a confident answer as proof.");
  else if (low.answers >= 3 && pct(low) >= 60)
    lines.push("They underrate themselves: right more often than they think. Point out when they reasoned well, so their confidence follows.");
  return lines.join("\n");
}

export function runTurn(session: Session, messages: Message[], cb: TurnCallbacks): Turn {
  let cancelled = false;
  let cancelStream = () => {};

  const done = (async (): Promise<TurnResult> => {
    const s = settings();
    if (!s) throw new Error(t("Configurações não carregadas"));
    const { provider_id, model } = s.teacher;
    if (!model) throw new Error(t("Escolha um modelo professor em Configurações."));

    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (cancelled) throw new Cancelled();
    if (lastUser) await transcribeInk(session, lastUser, cb);
    // Photos the tutor hasn't had read yet: the learner's latest, or the goal's from the home screen.
    for (const m of messages) if (m.role === "user" && !cancelled) await transcribePhotos(session, m, cb);

    // The graph the app already holds, unless it's old or behind: one less trip each turn.
    const graph = heldGraph() ?? (await api.graphGet());
    // What's slipping: every review card (up to 200, the soonest due first), with its chance of
    // recall now and how often it was forgotten. Practice aims at it; teaching repairs a
    // prerequisite that faded before building on it, so it gets the few nearest the goal.
    // And what each feature block wants the tutor to know (blocks/, `context`).
    const turn: TurnInfo = { session, messages };
    const [cards, sections] = await Promise.all([
      api.reviewsDue(Date.now() + 10 * 365 * 86_400_000, 200).catch(() => []),
      Promise.all(blocks().map((b) => b.context?.(turn).catch(() => "") ?? "")),
    ]);
    const weak = weakContext(cards, session.goal, session.mode === "practice" ? 12 : 6);
    let source: string | undefined;
    // The documents still in the library, in the session's order: their numbers are the tutor's.
    const docs = (await Promise.all(session.doc_ids.map((id) => api.docGet(id).catch(() => null)))).filter((d) => !!d);
    if (docs.length) {
      cb.onStatus(t("Consultando o material…"));
      const query = retrievalQuery(session, messages);
      // The excerpts are shared out between them, a few at least for each.
      const each = Math.max(2, Math.ceil(6 / docs.length));
      const found = await Promise.all(docs.map(async (doc) => ({ doc, passages: await api.docSearch(doc.id, query, each).catch(() => []) })));
      source = sourceContext(found);
    }
    const system = buildPrompt({ id: "tutor", mode: session.mode, source: docs.length > 0, tutor: tutorSpec(tutorPrefs(s)), documents: outlineContext(docs) });
    const history = buildHistory(
      messages,
      turnContext(session, graph, source, weak, evidenceContext(messages), {
        calibration: calibrationContext(),
        sections: [
          ...(session.mode === "teach" ? [returnContext(messages), closingContext(session.plan, messages)] : []),
          examContext(session),
          ...sections,
        ].filter(Boolean),
      }),
    );

    cb.onStatus(t("Pensando…"));
    let text = "";
    let usage: Extract<LlmEvent, { type: "usage" }> = { type: "usage", input: 0, output: 0 };
    let frame: ReturnType<typeof setTimeout> | 0 = 0;
    let broke: string | undefined;

    // Stopped while the material was read: the call isn't made at all.
    if (cancelled) throw new Cancelled();
    await new Promise<void>((resolve, reject) => {
      const h = llmStream({ provider_id, model, system, messages: history, max_tokens: 8192, cache_system: true }, (e) => {
        if (e.type === "delta") {
          if (!text) cb.onStatus(null);
          text += e.text;
          // Shown ten times a second: each render redoes the whole answer's Markdown and math,
          // which on a long answer every frame costs more than it shows.
          if (!frame) frame = setTimeout(() => ((frame = 0), cb.onDelta(text)), 100);
        } else if (e.type === "usage") usage = e;
        else if (e.type === "done") resolve();
        else if (e.type === "error") {
          // Broken midway: the text so far is kept as the answer, marked, rather than lost.
          if (text) {
            broke = e.message;
            resolve();
          } else reject(new Error(e.message));
        }
      });
      cancelStream = () => {
        h.cancel();
        resolve();
      };
    });
    if (frame) clearTimeout(frame);
    cb.onDelta(text);
    cb.onStatus(null);

    if (usage.input || usage.output)
      cb.onUsage(await api.usageAdd(session.id, model, usage));

    const message = await api.messageAdd(session.id, "assistant", {
      text: broke ? `${text}\n\n(interrompido)` : text || (cancelled ? "(interrompido)" : ""),
    });

    // Apply protocol blocks.
    let next = { ...session };
    let learned = 0;
    let read: { pages: number[]; doc: number } | null = null;
    for (const seg of parseSegments(text)) {
      if (seg.type === "read") read = seg;
      else if (seg.type === "plan") next.plan = seg.plan;
      else if (seg.type === "phase") next.phase = seg.phase;
      else if (seg.type === "block") {
        const b = parseBlock(seg.tag, seg.json);
        if (b?.block.apply) await b.block.apply(b.data, { session: next, messages, reply: text }).catch(report(t("Não consegui guardar parte do que o tutor registrou nesta resposta.")));
      } else if (seg.type === "learned" && seg.nodes.length) {
        // Held to the learner's answers (with this reply's kx-grade on the last one): an idea
        // whose last answer was wrong isn't recorded, and the grade comes down to what they
        // showed (evidence.ts).
        const { kept } = gateLearned(messages, seg.nodes, text);
        if (!kept.length) continue;
        learned += kept.length;
        // An idea the graph already holds under another name is that one, not a second copy.
        const settled = settleLearned(kept, graph.nodes);
        graphChanged();
        await api.graphUpsert(
          session.id,
          settled.map(({ id, label, statement, grade }) => ({ id, label, statement, grade })),
          settled.flatMap((n) => (n.premises ?? []).map((p) => ({ src: p, dst: n.id }))),
        );
      }
    }
    // Models often build the plan and start teaching without announcing the phase.
    // A plan with a node in progress means teaching has begun.
    if (next.phase === session.phase && (next.phase === "probe" || next.phase === "plan") && next.plan && next.plan !== session.plan && session.mode === "teach") {
      next.phase = next.plan.nodes.some((n) => n.status === "current" || n.status === "done") ? "teach" : "plan";
    }
    if (next.plan !== session.plan || next.phase !== session.phase) {
      await api.sessionUpdate(session.id, {
        phase: next.phase !== session.phase ? next.phase : undefined,
        plan: next.plan !== session.plan ? next.plan ?? undefined : undefined,
      });
    }
    const followUp =
      read && docs.length && !cancelled && !broke ? await readPages(session, [...messages, message], read.pages, cb, docs[read.doc - 1]?.id ?? "") : undefined;
    return { message, session: next, learned, followUp, error: broke };
  })();

  return {
    done,
    cancel() {
      cancelled = true;
      cancelStream();
    },
  };
}
