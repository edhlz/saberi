// Typed bridge to the Rust backend. Every backend call goes through here.
import { Channel, invoke as tauriInvoke } from "@tauri-apps/api/core";
import { heard } from "./i18n";

// Errors arrive as Rust's words, in Portuguese: shown in the app's language.
const invoke = (<T>(cmd: string, args?: Parameters<typeof tauriInvoke>[1], options?: Parameters<typeof tauriInvoke>[2]) =>
  tauriInvoke<T>(cmd, args, options).catch((e: unknown) => {
    throw typeof e === "string" ? heard(e) : e;
  })) as typeof tauriInvoke;

export type ProviderKind = "anthropic" | "openai";

export interface Provider {
  id: string;
  kind: ProviderKind;
  name: string;
  base_url: string;
  /** Always empty when read. On save: empty keeps the stored key, "-" clears it. */
  api_key: string;
  has_key?: boolean;
}

export interface ModelRef {
  provider_id: string;
  model: string;
}

export interface Settings {
  providers: Provider[];
  teacher: ModelRef;
  vision: ModelRef;
  prices: Record<string, [number, number]>;
  /** Missing fields fall back to TUTOR_DEFAULTS. */
  tutor?: Partial<TutorPrefs> | null;
}

export type TutorLang = "auto" | "pt-BR" | "pt-PT" | "en" | "es" | "fr" | "de" | "it";
export interface TutorPrefs {
  language: TutorLang;
  level: "simple" | "standard" | "technical";
  style: "socratic" | "balanced" | "direct";
  length: "short" | "medium" | "long";
  /** Free text from the learner: course, goals, interests. */
  about: string;
  /** What they study for, from the first visit; empty until they answer. */
  area: TutorArea;
  /** The tutor may show pictures from the internet (kx-image); src-tauri checks it too. */
  images: boolean;
}
export type TutorArea = "" | "enem" | "faculdade" | "concurso" | "escola" | "livre";
export const TUTOR_DEFAULTS: TutorPrefs = { language: "auto", level: "standard", style: "balanced", length: "medium", about: "", area: "", images: true };
export const tutorPrefs = (s: Settings | null | undefined): TutorPrefs => ({ ...TUTOR_DEFAULTS, ...(s?.tutor ?? {}) });

export type Phase = "probe" | "plan" | "teach" | "practice" | "done";
export type Mode = "teach" | "practice";

export interface PlanNode {
  id: string;
  label: string;
  deps?: string[];
  status: "known" | "todo" | "current" | "done";
}

export interface Plan {
  goal: string;
  nodes: PlanNode[];
}

export interface Session {
  id: string;
  title: string;
  goal: string;
  mode: Mode;
  phase: Phase;
  plan: Plan | null;
  created_at: number;
  updated_at: number;
  message_count: number;
  /** The imported documents this session studies, in the order they were added. */
  doc_ids: string[];
  /** What the learner filed it under, like "Cálculo I". */
  subject: string | null;
  /** When the exam it prepares for is (ms, local midnight of that day); null without one. */
  exam_at: number | null;
}

export interface OutlineItem {
  title: string;
  page: number;
  depth: number;
}

export interface Doc {
  id: string;
  title: string;
  file_name: string;
  pages: number;
  chars: number;
  outline: OutlineItem[];
  created_at: number;
}

/** A stretch of a document's text, from one page or a few. */
export interface Passage {
  page_start: number;
  page_end: number;
  text: string;
}

/** What the learner sent alongside a turn. */
export interface UserBody {
  text: string;
  thinking?: string;
  confidence?: number;
  /** `correct` is null when the app could not grade: a survey, or a question sent without its answer. */
  /** `index` and `correctIndex` are as shown; `order` maps them to the tutor's numbering (shuffled options). */
  choice?: { index: number; correct: boolean | null; correctIndex?: number; survey?: boolean; order?: number[]; text?: string };
  /** PNG data URL of the ink pad. */
  ink?: string;
  /** Photos the learner attached (a notebook page, an exercise list), as JPEG data URLs. */
  photos?: string[];
  /** What the vision model read in each photo, cached so they are read once. */
  photoTranscripts?: string[];
  /** Transcript of the ink produced by the vision model, cached so it is read once. */
  inkTranscript?: string;
  /** Hidden kick-off and control turns. */
  hidden?: boolean;
  /** Document pages the app read out for the tutor (a hidden turn); `doc` is which document,
   * absent in sessions from before there could be several (their only one). */
  source?: { pages: number[]; doc?: string };
  /** A quick button under the tutor's message: a request about it, not an answer to its question. */
  ask?: "lost" | "example" | "simpler" | "why";
  /** A passage of the tutor's messages the learner selected to ask about. */
  quote?: string;
  /** The page a question was asked from, in the PDF viewer, and its document. */
  page?: number;
  doc?: string;
}

export interface AssistantBody {
  text: string;
  error?: string;
}

export interface Message {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  body: UserBody | AssistantBody;
  created_at: number;
}

export interface GraphNode {
  id: string;
  label: string;
  statement: string;
  /** Sent when it's learned: how firmly, 2 to 4, for its first review's date. */
  grade?: number;
  session_id?: string | null;
  created_at?: number;
}

/** A misconception the tutor named (kx-misconception), in the notebook of mistakes. */
export interface Mistake {
  id: string;
  label: string;
  /** What the learner does, and the right idea. */
  detail: string;
  node_id?: string | null;
  session_id?: string | null;
  /** Times the tutor saw it. */
  seen: number;
  created_at: number;
  last_seen: number;
  /** When a check on it went right; open while null. */
  fixed_at?: number | null;
}
export interface MistakeInput {
  id: string;
  label?: string;
  detail?: string;
  node_id?: string;
  fixed?: boolean;
}

export interface GraphEdge {
  src: string;
  dst: string;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** A proposition due for spaced review (FSRS). */
export interface Card {
  node: GraphNode;
  due: number;
  last_review: number;
  reps: number;
  lapses: number;
  /** Predicted chance of recalling it now. */
  recall: number;
  /** Days until the next review for ratings 1 (forgot) to 4 (easy). */
  intervals: [number, number, number, number];
  premises: string[];
}

export interface ReviewStats {
  due: number;
  done_today: number;
  total: number;
  next_due: number | null;
}

export interface UsageSummary {
  session_cost: number;
  session_tokens: number;
  total_cost: number;
}

export interface Usage {
  input: number;
  output: number;
  cache_read?: number;
  cache_write?: number;
}

export type VoiceModel = "base" | "small" | "turbo";
/** The voice models, and what this computer runs them on. */
export interface VoiceSetup {
  /** The GPU dictation runs on; null on the CPU. */
  gpu: string | null;
  /** The model to use when none was picked. */
  recommended: VoiceModel;
  models: VoiceModelStatus[];
}
export interface VoiceModelStatus {
  id: VoiceModel;
  bytes: number;
  installed: boolean;
}
export type DictationEvent = { type: "level"; value: number } | { type: "partial" | "text"; text: string };

export interface UsageStats {
  total_cost: number;
  /** Dollars the prompt cache saved; negative when writes weren't read back. */
  saved: number;
  /** Prompt tokens since cache tracking began, and how many were read from or written to the cache. */
  prompt: number;
  cache_read: number;
  cache_write: number;
  calls: number;
  since: number | null;
}

/** What Ctrl+K finds. Snippets mark the matched words between \u0002 and \u0003. */
export interface SearchHits {
  sessions: { id: string; title: string; goal: string }[];
  messages: { id: string; session_id: string; session_title: string; role: "user" | "assistant"; snippet: string }[];
  ideas: { id: string; label: string; statement: string }[];
  passages: { doc_id: string; doc_title: string; page: number; snippet: string }[];
}

/** Days the learner studied (reviewed or answered in a session), and the streak. */
export interface Activity {
  days: { day: string; reviews: number; messages: number }[];
  streak: number;
  best: number;
  today: boolean;
}

export type Part =
  /** `cache` ends a prompt prefix the provider may cache (Anthropic). */
  | { type: "text"; text: string; cache?: boolean }
  | { type: "image"; media_type: string; data: string };

export interface ChatMessage {
  role: "user" | "assistant";
  content: Part[];
}

export interface ChatRequest {
  provider_id: string;
  model: string;
  system: string;
  messages: ChatMessage[];
  max_tokens?: number;
  cache_system?: boolean;
}

export type LlmEvent =
  | { type: "delta"; text: string }
  /** `input` is uncached prompt tokens; cache reads and writes are billed apart. */
  | ({ type: "usage" } & Usage)
  | { type: "done" }
  | { type: "error"; message: string };

/** Whether this copy can update itself (src-tauri/src/update.rs). */
export type UpdateSupport = "ok" | "dev" | "package";
export interface UpdateFound {
  version: string;
  notes: string | null;
  date: string | null;
}

/** One question of a mock exam, as asked and as answered. */
export interface ExamItem {
  node: string;
  label: string;
  prompt: string;
  options: string[];
  answer: number;
  /** The option picked; null when left blank or time ran out. */
  picked: number | null;
  /** Why the right option is right, shown in the report. */
  why: string;
  /** The learner marked it as wrongly written (a wrong key, no right option): it doesn't count. */
  flagged?: boolean;
}

export interface Exam {
  id: string;
  title: string;
  subject: string | null;
  questions: number;
  correct: number;
  seconds: number;
  limit_s: number | null;
  detail: ExamItem[];
  created_at: number;
}

export interface Progress {
  /** [when, rating 1-4, the recall FSRS predicted (null before it was kept)] */
  reviews: [number, number, number | null][];
  /** [when, confidence 0-100, right] of the graded multiple-choice answers in sessions. */
  answers: [number, number, boolean][];
  subjects: { subject: string | null; ideas: number; recall: number; weak: number }[];
}

/** Claude Code on this computer (src-tauri/src/plano.rs): installed, and signed in to a plan. */
export interface ClaudeStatus {
  found: boolean;
  path: string;
  version: string;
  logged_in: boolean;
  plan: string;
}
export type LoginEvent = { type: "url"; url: string } | { type: "line"; text: string };

/** What a backup holds (src-tauri/src/backup.rs). */
export interface BackupManifest {
  version: string;
  created_at: number;
  sessions: number;
  ideas: number;
  docs: number;
}
export interface BackupSnapshot {
  name: string;
  created_at: number;
  bytes: number;
}

/** A picture from Wikimedia Commons (src-tauri/src/images.rs). */
export interface Picture {
  title: string;
  about: string;
  author: string;
  license: string;
  page: string;
}
export interface PicturesFound {
  items: Picture[];
  /** The one shown; past the last when none fitted. */
  picked: number;
  /** The choice was made: by the model that looked at them, or by the learner. */
  judged: boolean;
}

export const api = {
  updateSupport: () => invoke<UpdateSupport>("update_support"),
  updateCheck: (channel: "stable" | "rolling") => invoke<UpdateFound | null>("update_check", { channel }),
  updateInstall: (onProgress: (got: number, total: number | null) => void) => {
    const ch = new Channel<[number, number | null]>();
    ch.onmessage = ([got, total]) => onProgress(got, total);
    return invoke<void>("update_install", { onProgress: ch });
  },

  settingsGet: () => invoke<Settings>("settings_get"),
  settingsSave: (settings: Settings) => invoke<void>("settings_save", { settings }),

  openUrl: (url: string) => invoke<void>("open_url", { url }),

  /** `instead` searches for other words and keeps what they bring as this query's results.
   * null when none are kept and it may not look for them (`fetch` false, or turned off). */
  imageFind: (query: string, fetch: boolean, instead?: string) => invoke<PicturesFound | null>("image_find", { query, fetch, instead: instead ?? null }),
  imageFile: (query: string, index: number, small = false) => invoke<ArrayBuffer>("image_file", { query, index, small }),
  imagePick: (query: string, index: number) => invoke<void>("image_pick", { query, index }),

  claudeStatus: () => invoke<ClaudeStatus>("claude_status"),
  claudeInstall: (onLine: (line: string) => void) => {
    const ch = new Channel<string>();
    ch.onmessage = onLine;
    return invoke<void>("claude_install", { onLine: ch });
  },
  /** Opens the browser to sign in; true once signed in. */
  claudeLogin: (onEvent: (e: LoginEvent) => void) => {
    const ch = new Channel<LoginEvent>();
    ch.onmessage = onEvent;
    return invoke<boolean>("claude_login", { onEvent: ch });
  },
  claudeLoginCode: (code: string) => invoke<void>("claude_login_code", { code }),
  claudeLoginCancel: () => invoke<void>("claude_login_cancel"),

  uiPrefsSet: (prefs: string) => invoke<void>("ui_prefs_set", { prefs }),
  uiPrefsGet: () => invoke<string | null>("ui_prefs_get"),
  backupInfo: () => invoke<{ bytes: number; snapshots: BackupSnapshot[] }>("backup_info"),
  /** Asks where, then saves; null when the window was closed. */
  backupSave: (day: string) => invoke<{ path: string; manifest: BackupManifest } | null>("backup_save", { day }),
  backupReveal: () => invoke<void>("backup_reveal"),
  /** Asks for a copy and checks it; null when the window was closed. */
  backupPick: () => invoke<{ name: string; manifest: BackupManifest } | null>("backup_pick"),
  /** Restores the picked copy, or the automatic one named `snapshot`. */
  backupRestore: (snapshot?: string) => invoke<BackupManifest>("backup_restore", { snapshot: snapshot ?? null }),

  sessionsList: () => invoke<Session[]>("sessions_list"),
  sessionCreate: (title: string, goal: string, mode: Mode, docIds: string[] = []) =>
    invoke<Session>("session_create", { title, goal, mode, docIds }),
  sessionSetDocs: (id: string, docIds: string[]) => invoke<void>("session_set_docs", { id, docIds }),
  sessionGet: (id: string) => invoke<{ session: Session; messages: Message[] }>("session_get", { id }),
  sessionUpdate: (id: string, patch: { title?: string; phase?: Phase; plan?: Plan }) =>
    invoke<void>("session_update", { id, patch }),
  sessionDelete: (id: string) => invoke<void>("session_delete", { id }),
  sessionTrash: (id: string) => invoke<void>("session_trash", { id }),
  sessionRestore: (id: string) => invoke<void>("session_restore", { id }),
  sessionSetSubject: (id: string, subject: string | null) => invoke<void>("session_set_subject", { id, subject }),
  sessionSetExam: (id: string, examAt: number | null) => invoke<void>("session_set_exam", { id, examAt }),
  examAdd: (exam: Omit<Exam, "id" | "created_at">) => invoke<Exam>("exam_add", { exam: { ...exam, id: "", created_at: 0 } }),
  examsList: () => invoke<Exam[]>("exams_list"),
  examUpdate: (id: string, questions: number, correct: number, detail: ExamItem[]) => invoke<void>("exam_update", { id, questions, correct, detail }),
  progress: (since: number) => invoke<Progress>("progress", { since }),
  /** Saves to Downloads; returns the full path. */
  exportSave: (name: string, content: string) => invoke<string>("export_save", { name, content }),
  messageAdd: (sessionId: string, role: Message["role"], body: Message["body"]) =>
    invoke<Message>("message_add", { sessionId, role, body }),
  messageUpdate: (id: string, body: Message["body"]) => invoke<void>("message_update", { id, body }),

  graphGet: () => invoke<Graph>("graph_get"),
  graphUpsert: (sessionId: string | null, nodes: GraphNode[], edges: GraphEdge[]) =>
    invoke<void>("graph_upsert", { sessionId, nodes, edges }),

  mistakesList: () => invoke<Mistake[]>("mistakes_list"),
  mistakesUpsert: (sessionId: string | null, items: MistakeInput[]) => invoke<void>("mistakes_upsert", { sessionId, items }),

  usageAdd: (sessionId: string | null, model: string, u: Usage) =>
    invoke<UsageSummary>("usage_add", {
      sessionId,
      model,
      input: u.input,
      output: u.output,
      cacheRead: u.cache_read ?? 0,
      cacheWrite: u.cache_write ?? 0,
    }),
  reviewsDue: (until: number, limit = 50) => invoke<Card[]>("reviews_due", { until, limit }),
  reviewStats: (until: number, dayStart: number) => invoke<ReviewStats>("review_stats", { until, dayStart }),
  reviewGrade: (nodeId: string, rating: 1 | 2 | 3 | 4) => invoke<number>("review_grade", { nodeId, rating }),
  reviewCard: (nodeId: string) => invoke<Card | null>("review_card", { nodeId }),
  /** [node id, chance of recalling it now] for every idea. */
  graphRecall: () => invoke<[string, number][]>("graph_recall"),
  nodeUpdate: (id: string, label: string, statement: string) => invoke<void>("node_update", { id, label, statement }),
  /** Folds `gone`, an idea recorded twice, into `keep`. */
  nodeMerge: (keep: string, gone: string) => invoke<void>("node_merge", { keep, gone }),
  nodeDetail: (id: string) =>
    invoke<{ card: Card | null; sessions: { id: string; title: string }[]; origin: [string, string] | null }>("node_detail", { id }),
  usageSummary: (sessionId: string | null) => invoke<UsageSummary>("usage_summary", { sessionId }),
  usageStats: () => invoke<UsageStats>("usage_stats"),
  dictationModels: () => invoke<VoiceSetup>("dictation_models"),
  dictationDownload: (id: VoiceModel, onProgress: (bytes: number) => void) => {
    const ch = new Channel<number>();
    ch.onmessage = onProgress;
    return invoke<void>("dictation_download", { id, onProgress: ch });
  },
  dictationRemove: (id: VoiceModel) => invoke<void>("dictation_remove", { id }),
  dictationStart: (model: VoiceModel, language: string, hint: string, onEvent: (e: DictationEvent) => void) => {
    const ch = new Channel<DictationEvent>();
    ch.onmessage = onEvent;
    return invoke<void>("dictation_start", { model, language, hint, onEvent: ch });
  },
  dictationStop: () => invoke<string>("dictation_stop"),
  dictationCancel: () => invoke<void>("dictation_cancel"),

  docCreate: (input: { title: string; file_name: string; pages: string[]; outline: OutlineItem[] }) =>
    invoke<Doc>("doc_create", { input }),
  docFilePut: (id: string, bytes: Uint8Array) => invoke<void>("doc_file_put", bytes, { headers: { "x-doc-id": id } }),
  docFile: (id: string) => invoke<ArrayBuffer>("doc_file", { id }),
  docsList: () => invoke<Doc[]>("docs_list"),
  docGet: (id: string) => invoke<Doc | null>("doc_get", { id }),
  docRename: (id: string, title: string) => invoke<void>("doc_rename", { id, title }),
  docDelete: (id: string) => invoke<void>("doc_delete", { id }),
  docPageSet: (id: string, page: number, text: string) => invoke<void>("doc_page_set", { id, page, text }),
  docReindex: (id: string) => invoke<Doc>("doc_reindex", { id }),
  docPages: (id: string, from: number, to: number) => invoke<Passage[]>("doc_pages", { id, from, to }),
  docSearch: (id: string, text: string, limit = 6) => invoke<Passage[]>("doc_search", { id, text, limit }),

  search: (text: string) => invoke<SearchHits>("search", { text }),
  activity: (offsetMin: number, today: string, since: string) => invoke<Activity>("activity", { offsetMin, today, since }),
  remind: (title: string, body: string) => invoke<void>("remind", { title, body }),
  listModels: (providerId: string) => invoke<string[]>("list_models", { providerId }),
  llmCancel: (streamId: string) => invoke<void>("llm_cancel", { streamId }),
};

export interface StreamHandle {
  id: Promise<string>;
  cancel(): void;
}

/** Streams a completion. `onEvent` fires for every delta, then usage, then done or error. */
export function llmStream(request: ChatRequest, onEvent: (e: LlmEvent) => void): StreamHandle {
  const emit = (e: LlmEvent) => {
    if (e.type === "error") e = { ...e, message: heard(e.message) };
    onEvent(e);
  };
  const channel = new Channel<LlmEvent>();
  channel.onmessage = emit;
  const id = invoke<string>("llm_stream", { request, onEvent: channel });
  id.catch((e) => onEvent({ type: "error", message: heard(String(e)) }));
  return {
    id,
    cancel() {
      id.then((streamId) => api.llmCancel(streamId)).catch(() => {});
    },
  };
}

/** Collects a whole completion; used for background calls like ink transcription. */
export function llmComplete(request: ChatRequest): Promise<{ text: string; usage: Usage }> {
  return new Promise((resolve, reject) => {
    let text = "";
    let usage: Usage = { input: 0, output: 0 };
    llmStream(request, (e) => {
      if (e.type === "delta") text += e.text;
      else if (e.type === "usage") usage = e;
      else if (e.type === "done") resolve({ text, usage });
      else if (e.type === "error") reject(new Error(e.message));
    });
  });
}
