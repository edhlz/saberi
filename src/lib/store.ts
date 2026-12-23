import { createSignal } from "solid-js";
import { EMBED } from "./platform";
import { api, type Activity, type ClaudeStatus, type Doc, type Graph, type ReviewStats, type Session, type Settings, type UsageSummary } from "./ipc";
import { locale, t } from "./i18n";

export type Route =
  | { name: "home" }
  /** `focus`: a message to scroll to, from search. */
  | { name: "session"; id: string; focus?: string }
  | { name: "graph"; focus?: string }
  | { name: "settings" }
  /** `doc` and `page`: a PDF to open at that page, from search. */
  | { name: "library"; doc?: string; page?: number }
  /** `node`: review that one idea now, from the graph. */
  | { name: "review"; node?: string }
  /** A mock exam; `id` opens a past one on its report. */
  | { name: "exam"; id?: string }
  | { name: "progress" };

// Back/forward history for the top bar arrows.
const [stack, setStack] = createSignal<Route[]>([{ name: "home" }]);
const [cursor, setCursor] = createSignal(0);

export const route = () => stack()[cursor()];
export const canBack = () => cursor() > 0;
export const canForward = () => cursor() < stack().length - 1;

export function navigate(r: Route) {
  if (JSON.stringify(r) === JSON.stringify(route())) return;
  const at = cursor() + 1;
  setStack([...stack().slice(0, at), r]);
  setCursor(at);
}
export const back = () => canBack() && setCursor(cursor() - 1);
export const forward = () => canForward() && setCursor(cursor() + 1);

export const [settings, setSettings] = createSignal<Settings | null>(null);

export async function reloadSettings() {
  setSettings(await api.settingsGet());
}

/** Claude Code on this computer, once asked: the tutor answers through it unless another model
 * was picked. Inside the Oficina, which runs its own, it isn't asked. */
export const [claude, setClaude] = createSignal<ClaudeStatus | null>(null);
export async function refreshClaude() {
  if (EMBED) return;
  try {
    setClaude(await api.claudeStatus());
  } catch {
    setClaude(null);
  }
}

// Shared across views, refreshed after any change to sessions or the graph.
export const [sessions, setSessions] = createSignal<Session[]>([]);
export const [graph, setGraph] = createSignal<Graph>({ nodes: [], edges: [] });

/** When the graph above was fetched; 0 when it's known to be behind (a turn just added ideas). */
let graphAt = 0;
/** How long the graph held here stands in for the database's, for the tutor's turn. */
const GRAPH_FRESH_MS = 5 * 60_000;
/** The graph as held, while recent and nothing was added since; otherwise null, to fetch it. */
export const heldGraph = (): Graph | null => (graphAt && Date.now() - graphAt < GRAPH_FRESH_MS ? graph() : null);
/** Counts the turns that added ideas, so a fetch begun before one isn't taken as current. */
let graphEdits = 0;
/** A turn added ideas: the graph held is behind until fetched again. */
export const graphChanged = () => {
  graphAt = 0;
  graphEdits++;
};
export const [usage, setUsage] = createSignal<UsageSummary | null>(null);

export const [reviewStats, setReviewStats] = createSignal<ReviewStats | null>(null);

/** The learner's local day, as [start, end] in ms: reviews due "today" are due by the end. */
export function today(): [number, number] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return [start.getTime(), start.getTime() + 86_400_000 - 1];
}

export async function refreshReviews() {
  const [start, end] = today();
  setReviewStats(await api.reviewStats(end, start));
}

/** A local date as "2026-10-29". */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Weeks of history the activity map shows. */
export const ACTIVITY_WEEKS = 18;

export const [activity, setActivity] = createSignal<Activity | null>(null);
export async function refreshActivity() {
  const now = new Date();
  const since = new Date(now);
  since.setDate(since.getDate() - ACTIVITY_WEEKS * 7);
  setActivity(await api.activity(now.getTimezoneOffset(), isoDay(now), isoDay(since)));
}

/** Whether sessions have been read at least once: until then "no sessions" isn't known. */
export const [libraryLoaded, setLibraryLoaded] = createSignal(false);

export async function refreshLibrary(opts: { ideas?: boolean } = {}) {
  // After a turn that taught nothing, the graph and the reviews are as they were: not asked again.
  const ideas = opts.ideas ?? true;
  const edits = graphEdits;
  const [s, g, u] = await Promise.all([
    api.sessionsList(),
    ideas ? api.graphGet() : null,
    api.usageSummary(null),
    ideas ? refreshReviews() : null,
    refreshActivity(),
  ]);
  setSessions(s);
  setLibraryLoaded(true);
  if (g) {
    setGraph(g);
    if (edits === graphEdits) graphAt = Date.now();
  }
  setUsage(u);
}

/** The preferences kept in this webview's storage: every pref() below, and the language. */
const isPref = (k: string) => k.startsWith("kx.") || k === "ui.lang";

let mirrorTimer: ReturnType<typeof setTimeout> | undefined;
/** Copies the preferences into the database (a moment after the last change), where backups
 * find them; the webview's storage stays what the app reads. */
export function mirrorPrefs() {
  clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(() => {
    const out: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && isPref(k)) out[k] = localStorage.getItem(k) ?? "";
      }
    } catch {
      return;
    }
    api.uiPrefsSet(JSON.stringify(out)).catch(note("mirroring preferences"));
  }, 1000);
}

/** After a restore: the copy's preferences into this webview's storage, before the app reloads. */
export async function restorePrefs() {
  const raw = await api.uiPrefsGet().catch(note("reading restored preferences"));
  if (!raw) return;
  try {
    const prefs = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(prefs)) if (isPref(k) && typeof v === "string") localStorage.setItem(k, v);
  } catch (e) {
    note("restoring preferences")(e);
  }
}

/** Small persisted UI preferences (panel widths, toggles). Never app data. */
export function pref<T>(key: string, fallback: T): [() => T, (v: T) => void] {
  let initial = fallback;
  try {
    const raw = localStorage.getItem(`kx.${key}`);
    if (raw !== null) initial = JSON.parse(raw);
  } catch {}
  const [get, set] = createSignal<T>(initial);
  return [
    get,
    (v: T) => {
      set(() => v);
      try {
        localStorage.setItem(`kx.${key}`, JSON.stringify(v));
      } catch {}
      mirrorPrefs();
    },
  ];
}

export function formatCost(usd: number) {
  if (usd === 0) return "$0";
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
}

export function formatTokens(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
const short = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });

/** Compact time for list items: "23:04" today, "ontem", "27 de out." otherwise. */
export function stamp(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return time.format(d);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "ontem";
  return short.format(d);
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias" */
export function ago(ms: number) {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "agora";
  if (s < 3600) return t("há {floor} min", { floor: Math.floor(s / 60) });
  if (s < 86400) return t("há {floor} h", { floor: Math.floor(s / 3600) });
  const d = Math.floor(s / 86400);
  return d === 1 ? t("há 1 dia") : t("há {d} dias", { d });
}

/** "4 de jan", without the abbreviation's full stop: sentences end with it. */
export function dateLong(ms: number) {
  return short.format(new Date(ms)).replace(/\.$/, "");
}

/** Date buckets for the sessions drawer. */
export function bucket(ms: number) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const today = start.getTime();
  if (ms >= today) return t("Hoje");
  if (ms >= today - day) return t("Ontem");
  if (ms >= today - 7 * day) return t("Últimos 7 dias");
  if (ms >= today - 30 * day) return t("Últimos 30 dias");
  return t("Mais antigas");
}

export const [drawerOpen, setDrawerOpen] = pref("drawer.open", true);

export type SettingsTab = "language" | "tutor" | "reading" | "pen" | "voice" | "models" | "about";
export const [settingsTab, setSettingsTab] = pref<SettingsTab>("settings.tab", "tutor");

/** Set before a language change reloads the app from Settings, so it opens there again (App.tsx). */
export const REOPEN_SETTINGS = "settings.reopen";

/** Opens settings, on a given tab when the caller knows what needs fixing. */
export function openSettings(tab?: SettingsTab) {
  if (tab) setSettingsTab(tab);
  navigate({ name: "settings" });
}

/** What's typed in the home screen's goal box; search can fill it ("Perguntar ao tutor"). */
export const [goalDraft, setGoalDraft] = createSignal("");

/** Focus the goal input on the home screen ("Novo objetivo"). */
export function newGoal() {
  navigate({ name: "home" });
  requestAnimationFrame(() => document.getElementById("goal-input")?.focus());
}

export function greeting() {
  const h = new Date().getHours();
  return h < 5 ? t("Boa madrugada") : h < 12 ? t("Bom dia") : h < 18 ? t("Boa tarde") : t("Boa noite");
}

// ---------- documents ----------

export const [docs, setDocs] = createSignal<Doc[]>([]);
/** False until the library's list has come once: an empty list before that isn't "no PDFs". */
export const [docsReady, setDocsReady] = createSignal(false);
export async function refreshDocs() {
  setDocs(await api.docsList());
  setDocsReady(true);
}

/** Documents one session may study at once. Mirrored in src-tauri/src/db.rs. */
export const MAX_SESSION_DOCS = 5;

/** The documents the next goal will study, chosen on the home screen. */
export const [goalDocs, setGoalDocs] = createSignal<Doc[]>([]);
/** Adds documents to the next goal's, each once, up to the limit. */
export const addGoalDocs = (more: Doc[]) =>
  setGoalDocs((have) => [...have, ...more.filter((d) => !have.some((h) => h.id === d.id))].slice(0, MAX_SESSION_DOCS));

/** Photos of the learner's material for the next goal (notes, an exercise list), as JPEG data URLs. */
export const [goalPhotos, setGoalPhotos] = createSignal<string[]>([]);

/** Where photos dropped or pasted now go instead of the home screen: the open session sets it. */
export const [photosInto, setPhotosInto] = createSignal<((photos: string[]) => void) | null>(null);

/** Photos dropped on the window: into the open session's message, or the next goal's. */
async function takePhotos(files: File[]) {
  const { photosFrom, MAX_PHOTOS } = await import("./tutor/vision");
  const photos = await photosFrom(files);
  if (!photos.length) return;
  const into = photosInto();
  if (into) return into(photos);
  setGoalPhotos((have) => [...have, ...photos].slice(0, MAX_PHOTOS));
  newGoal();
}

/** Where PDFs imported now go instead of the home screen: the open session sets it. */
export const [importInto, setImportInto] = createSignal<((docs: Doc[]) => void) | null>(null);

// Deleting a session only hides it at first: the toast can bring it back until
// it times out, and then it's gone for good. One waits at a time.
export const UNDO_MS = 7000;
interface Trashed {
  session: Session;
  /** It was open when deleted, so undo reopens it. */
  wasOpen: boolean;
  timer: number;
}
export const [trashed, setTrashed] = createSignal<Trashed | null>(null);

async function purge(gone: Trashed) {
  clearTimeout(gone.timer);
  if (trashed() === gone) setTrashed(null);
  // It stays in the trash, which the next start empties (db::open).
  await api.sessionDelete(gone.session.id).catch(report(t("Não consegui apagar a sessão agora. Ela sai quando o app abrir de novo.")));
  refreshLibrary();
}

export async function deleteSession(s: Session) {
  const prev = trashed();
  if (prev) purge(prev);
  await api.sessionTrash(s.id);
  const r = route();
  const wasOpen = r.name === "session" && r.id === s.id;
  if (wasOpen) navigate({ name: "home" });
  const t: Trashed = { session: s, wasOpen, timer: 0 };
  t.timer = window.setTimeout(() => purge(t), UNDO_MS);
  setTrashed(t);
  refreshLibrary();
}

export async function undoDelete() {
  const t = trashed();
  if (!t) return;
  clearTimeout(t.timer);
  setTrashed(null);
  await api.sessionRestore(t.session.id);
  await refreshLibrary();
  if (t.wasOpen) navigate({ name: "session", id: t.session.id });
}

export interface ImportState {
  name: string;
  page: number;
  pages: number;
  error?: string;
}
export const [importing, setImporting] = createSignal<ImportState | null>(null);

/** Something failed that no screen caught: said in a corner rather than lost in the console. */
export const [appError, setAppError] = createSignal<string | null>(null);
let appErrorTimer: ReturnType<typeof setTimeout> | undefined;

function sayError(line: string) {
  setAppError(line);
  clearTimeout(appErrorTimer);
  appErrorTimer = setTimeout(() => setAppError(null), 8000);
}

/** Something the learner did or is owed didn't happen (`what`, a sentence saying so): said in
 * the corner, the reason in the console. Returns a handler for `.catch`. */
export const report = (what: string) => (e: unknown) => {
  console.error(what, e);
  sayError(what);
};

/** Background work that failed without costing the learner anything: noted in the console only. */
export const note = (what: string) => (e: unknown) => console.warn(what, e);

/** Listens for failures nothing else handled. The server's refusals come as readable sentences
 * and are shown as they are; anything else (a bug) gets a general line, and goes to the console. */
export function watchErrors() {
  const show = (reason: unknown) => {
    // Stopping a request on purpose, and the browser's own noise, aren't failures to show.
    const name = (reason as Error)?.name;
    const msg = typeof reason === "string" ? reason : String((reason as Error)?.message ?? "");
    if (name === "AbortError" || /ResizeObserver loop/.test(msg)) return;
    console.error("unhandled", reason);
    sayError(typeof reason === "string" && reason ? reason : t("Algo deu errado. Se continuar, recarregue a página."));
  };
  window.addEventListener("unhandledrejection", (e) => show(e.reason));
  window.addEventListener("error", (e) => show(e.error ?? e.message));
}

/** Imports PDFs one after another; they join the open session's documents, or the home screen's. */
export async function importFiles(files: File[]) {
  const pdfs = files.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
  const { imageFiles } = await import("./tutor/vision");
  const images = imageFiles(files);
  if (images.length) await takePhotos(images);
  if (importing() && !importing()!.error) return;
  if (!pdfs.length) {
    // Said, rather than nothing happening: PDFs and photos are read as material.
    const other = files.find((f) => !images.includes(f));
    if (other && !images.length) setImporting({ name: other.name, page: 0, pages: 0, error: t("{name} não é PDF nem foto. O tutor lê materiais em PDF e fotos.", { name: other.name }) });
    return;
  }
  const { importPdf } = await import("./pdf");
  const done: Doc[] = [];
  for (const f of pdfs) {
    setImporting({ name: f.name, page: 0, pages: 0 });
    try {
      done.push(await importPdf(f, (p) => setImporting({ ...p })));
    } catch (e) {
      setImporting({ name: f.name, page: 0, pages: 0, error: t("Não consegui ler {name}: {x}", { name: f.name, x: e instanceof Error ? e.message : String(e) }) });
      await refreshDocs();
      return;
    }
  }
  setImporting(null);
  await refreshDocs();
  if (!done.length) return;
  const into = importInto();
  if (into) return into(done);
  addGoalDocs(done);
  newGoal();
}

/** Inside the Oficina the file comes through its own picker and is read by its backend: the
 * page is a frame of the Oficina's window, where the WebView's file input isn't reliable. */
async function pickPdfNative() {
  const { invoke } = await import("@tauri-apps/api/core");
  const picked = await invoke<string | string[] | null>("plugin:dialog|open", {
    options: { multiple: true, title: t("Importar PDF"), filters: [{ name: "PDF", extensions: ["pdf", "PDF"] }] },
  });
  const paths = picked == null ? [] : Array.isArray(picked) ? picked : [picked];
  const files: File[] = [];
  for (const path of paths) {
    const name = path.split("/").pop() || "material.pdf";
    try {
      // saberi_pdf hands over the raw bytes with no size cap; attachment_read (the chat's, capped
      // at 30 MB) only covers an Oficina that does not have it yet.
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await invoke<ArrayBuffer>("saberi_pdf", { path }));
      } catch (e) {
        if (!String(e).includes("saberi_pdf")) throw e;
        const a = await invoke<{ kind: string; data?: string }>("attachment_read", { path });
        if (a.kind !== "pdf" || !a.data) throw new Error(t("não é um PDF"));
        const bin = atob(a.data);
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      }
      files.push(new File([bytes as BlobPart], name, { type: "application/pdf" }));
    } catch (e) {
      setImporting({ name, page: 0, pages: 0, error: t("Não consegui ler {name}: {x}", { name, x: e instanceof Error ? e.message : String(e) }) });
      return;
    }
  }
  if (files.length) await importFiles(files);
}

/** Opens the system file picker for PDFs. */
export function pickPdf() {
  if (EMBED) {
    pickPdfNative().catch((e) => setImporting({ name: "", page: 0, pages: 0, error: String(e) }));
    return;
  }
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/pdf,.pdf";
  input.multiple = true;
  input.onchange = () => input.files && importFiles([...input.files]);
  input.click();
}
