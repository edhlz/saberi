// Dictation: speech becomes text in whatever field asked for it. Whisper runs
// in the backend, on this computer. Text shows up as it's spoken and is
// settled at each pause, typed in where the caret was.
import { createSignal } from "solid-js";
import { api, tutorPrefs, type VoiceModel, type VoiceSetup } from "./ipc";
import { note, pref, settings } from "./store";
import { t } from "./i18n";

export const VOICE_MODELS: { id: VoiceModel; label: string; hint: string }[] = [
  { id: "base", label: t("Rápido"), hint: t("O texto sai quase na hora. Erra mais em nomes e termos técnicos.") },
  { id: "small", label: t("Equilibrado"), hint: t("Bom em português e rápido o bastante no processador.") },
  { id: "turbo", label: t("Preciso"), hint: t("O que menos erra, inclusive termos difíceis. Rápido com placa de vídeo; no processador, lento.") },
];

const [setup, setSetup] = createSignal<VoiceSetup | null>(null);
export { setup as voiceSetup };
export const voiceModels = () => setup()?.models ?? [];
export const refreshVoiceModels = () => api.dictationModels().then(setSetup, () => {});

/** The learner's pick; empty until they make one, and then the computer's best is used. */
const [picked, setVoiceModel] = pref<VoiceModel | "">("voice.model", "");
export { setVoiceModel };
export const voiceModel = (): VoiceModel => picked() || setup()?.recommended || "small";

/** What dictating with `id` needs on disk: on a CPU the light model writes the live text. */
export function voiceNeeds(id: VoiceModel): VoiceModel[] {
  return setup()?.gpu || id === "base" ? [id] : [id, "base"];
}

/** Fetches the models dictation needs, in the background, so the microphone
 * works the first time it's pressed. Runs at startup. */
export async function prepareVoice() {
  await refreshVoiceModels();
  for (const id of voiceNeeds(voiceModel())) {
    if (voiceModels().find((m) => m.id === id)?.installed) continue;
    await downloadVoiceModel(id).catch(note("voice model download"));
  }
}

/** Bytes downloaded so far, per model being fetched. */
export const [downloads, setDownloads] = createSignal<Partial<Record<VoiceModel, number>>>({});

export async function downloadVoiceModel(id: VoiceModel) {
  if (downloads()[id] !== undefined) return;
  setDownloads({ ...downloads(), [id]: 0 });
  try {
    await api.dictationDownload(id, (b) => setDownloads({ ...downloads(), [id]: b }));
  } finally {
    const { [id]: _, ...rest } = downloads();
    setDownloads(rest);
    await refreshVoiceModels();
  }
}

/** Whisper takes a bare language code; the tutor's "pt-BR" is "pt". On
 * automatic, the system's language: Whisper guessing from a few seconds of
 * speech sometimes picks a neighbor, like Galician for Portuguese. */
function language() {
  const l = tutorPrefs(settings()).language;
  return (l === "auto" ? navigator.language || "auto" : l).split("-")[0].toLowerCase();
}

interface Live {
  /** The field that asked; only its mic button shows the state. */
  owner: symbol;
  phase: "starting" | "listening" | "finishing";
  level: number;
}
export const [dictation, setDictation] = createSignal<Live | null>(null);
/** The running dictation's run; text that arrives after a cancel is dropped. */
let run: { cancelled: boolean } | null = null;
export const [dictationError, setDictationError] = createSignal<{ owner: symbol; message: string; needsModel?: boolean } | null>(null);

/** Where dictated text goes: the stretch being spoken is rewritten in place
 * as it's heard, then settled when the stretch ends. */
export interface Writer {
  /** The stretch so far; replaces the previous partial. */
  partial(text: string): void;
  /** The stretch's final text; replaces the partial and stays. */
  settle(text: string): void;
}

/** Writes into a text field at its caret, as if typed, so the field's own state updates. */
export function fieldWriter(el: HTMLTextAreaElement): Writer {
  // The live text currently in the field, and where it starts.
  let at = el.selectionStart ?? el.value.length;
  let shown = "";
  const put = (text: string) => {
    // Edited by hand meanwhile: start over at the caret instead of overwriting the edit.
    if (el.value.slice(at, at + shown.length) !== shown) {
      at = el.selectionStart ?? el.value.length;
      shown = "";
    }
    const before = el.value.slice(0, at);
    const lead = text && before && !/\s$/.test(before) ? " " : "";
    el.setRangeText(lead + text, at, at + shown.length, "end");
    el.scrollTop = el.scrollHeight;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return lead + text;
  };
  return {
    partial(text) {
      shown = put(text);
    },
    settle(text) {
      const done = put(text);
      at += done.length;
      shown = "";
    },
  };
}

/** Starts listening for `owner`, writing what's heard through `out`. */
export async function startDictation(owner: symbol, out: Writer, hint = "") {
  if (dictation()) return;
  setDictationError(null);
  if (!setup()) await refreshVoiceModels();
  const model = voiceModel();
  if (!voiceModels().find((m) => m.id === model)?.installed) {
    const got = downloads()[model];
    const size = voiceModels().find((m) => m.id === model)?.bytes;
    const message =
      got !== undefined && size
        ? t("O modelo de voz está baixando ({floor}%). O ditado funciona assim que terminar.", { floor: Math.floor((got / size) * 100) })
        : t("Para ditar, baixe um modelo de voz. Ele roda neste computador.");
    setDictationError({ owner, message, needsModel: got === undefined });
    return;
  }
  setDictation({ owner, phase: "starting", level: 0 });
  const mine = (run = { cancelled: false });
  try {
    await api.dictationStart(model, language(), hint.slice(0, 200), (e) => {
      if (mine.cancelled) return;
      if (e.type === "level") {
        const d = dictation();
        if (d?.owner === owner && d.phase === "listening") setDictation({ ...d, level: e.value });
      } else if (e.type === "partial") out.partial(e.text);
      // The last stretch can land just after stop returns: it still goes in.
      else out.settle(e.text);
    });
    if (dictation()?.owner === owner) setDictation({ owner, phase: "listening", level: 0 });
  } catch (e) {
    setDictation(null);
    setDictationError({ owner, message: String(e) });
  }
}

export async function stopDictation() {
  const d = dictation();
  if (!d || d.phase !== "listening") return;
  setDictation({ ...d, phase: "finishing", level: 0 });
  try {
    const text = await api.dictationStop();
    if (!text) setDictationError({ owner: d.owner, message: t("Não ouvi nada. Fale mais perto do microfone.") });
  } catch (e) {
    setDictationError({ owner: d.owner, message: String(e) });
  } finally {
    setDictation(null);
  }
}

export function cancelDictation() {
  if (!dictation()) return;
  if (run) run.cancelled = true;
  setDictation(null);
  api.dictationCancel().catch(() => {});
}
