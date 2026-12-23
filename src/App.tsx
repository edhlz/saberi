import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/manrope";
import "@fontsource-variable/familjen-grotesk";
import { Match, Show, Switch, createEffect, createSignal, lazy, on, onCleanup, onMount } from "solid-js";
import { GraphView } from "./screens/graph/GraphView";
import { Home } from "./screens/home/Home";
import { Icon, type IconName } from "./components/Icon";
import { SessionView } from "./screens/session/Session";
import { SessionsDrawer, narrow } from "./components/SessionsDrawer";
import { EMBED } from "./lib/platform";
import { QuickSearch } from "./components/QuickSearch";
import { startEmbedBridge } from "./lib/bridge";
import { applyReading } from "./lib/prefs";
import { Presence, SINK } from "./lib/motion";
import { installUpdate, putOffUpdate, updateError, updateOffer, updateProgress, versionLabel, watchUpdates } from "./lib/update";
import {
  appError,
  drawerOpen,
  importFiles,
  importing,
  navigate,
  newGoal,
  openSettings,
  REOPEN_SETTINGS,
  refreshDocs,
  refreshLibrary,
  reloadSettings,
  refreshClaude,
  mirrorPrefs,
  reviewStats,
  route,
  setDrawerOpen,
  setAppError,
  setImporting,
  trashed,
  undoDelete,
  UNDO_MS,
  type Route,
} from "./lib/store";
import { t } from "./lib/i18n";

const SettingsView = lazy(() => import("./screens/settings/Settings").then((m) => ({ default: m.SettingsView })));
const ReviewView = lazy(() => import("./screens/review/Review").then((m) => ({ default: m.ReviewView })));
const LibraryView = lazy(() => import("./screens/library/Library").then((m) => ({ default: m.LibraryView })));
const ProgressView = lazy(() => import("./screens/progress/Progress").then((m) => ({ default: m.ProgressView })));
const ExamView = lazy(() => import("./screens/exam/Exam").then((m) => ({ default: m.ExamView })));
/** Loaded soon after start rather than on the first visit: until a screen's code is in, the stage
 * is empty (top bar included), which flashes the window blank. */
const LAZY = [SettingsView, ReviewView, LibraryView, ProgressView, ExamView];

const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");

/** Progress of a PDF import, bottom right; stays up on error until dismissed. */
function ImportToast() {
  return (
    <Presence when={importing()} exit={SINK}>
      {(s) => (
        <div class="toast" classList={{ bad: !!s().error }} role="status">
          <Show
            when={!s().error}
            fallback={
              <>
                <span>{s().error}</span>
                <button class="icon-btn" aria-label={t("Fechar")} onClick={() => setImporting(null)}>
                  <Icon name="x" size={14} />
                </button>
              </>
            }
          >
            <div class="toast-main">
              <b>{t("Importando {name}", { name: s().name })}</b>
              <span>{s().pages ? t("Lendo página {page} de {pages}", { page: s().page, pages: s().pages }) : t("Abrindo o arquivo…")}</span>
              <div class="bar">
                <i
                  style={{
                    width: `${s().pages ? (s().page / s().pages) * 100 : 4}%`,
                  }}
                />
              </div>
            </div>
          </Show>
        </div>
      )}
    </Presence>
  );
}

/** A failure no screen caught (store.ts, watchErrors), until closed or a few seconds pass. */
function ErrorToast() {
  return (
    <Presence when={appError()} exit={SINK}>
      {(m) => (
        <div class="toast bad" role="alert">
          <span>{m()}</span>
          <button class="icon-btn" aria-label={t("Fechar")} onClick={() => setAppError(null)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      )}
    </Presence>
  );
}

/** A deleted session, with a way back until the bar runs out. */
function UndoToast() {
  return (
    <Presence when={trashed()} exit={SINK}>
      {(last) => (
        // Keyed inside, so a second deletion restarts the bar.
        <Show when={last()} keyed>
          {(trash) => (
            <div class="toast" role="status">
              <div class="toast-main">
                <b>{t("Sessão apagada")}</b>
                <span>{trash.session.title}</span>
                <div class="bar drain">
                  <i style={{ "animation-duration": `${UNDO_MS}ms` }} />
                </div>
              </div>
              <button class="btn" onClick={undoDelete} title={t("Desfazer (Ctrl+Z)")}>
                {t("Desfazer")}
              </button>
            </div>
          )}
        </Show>
      )}
    </Presence>
  );
}

/** A new version on the update channel: install it now (and restart), or later. */
function UpdateToast() {
  const pct = () => {
    const p = updateProgress();
    return p?.total ? Math.min(100, (p.got / p.total) * 100) : 4;
  };
  return (
    <Presence when={updateOffer()} exit={SINK}>
      {(u) => (
        <div class="toast update-toast" role="status">
          <Icon name="sparkle" size={16} />
          <div class="toast-main">
            <b>{t("Nova versão do Saberi")}</b>
            <span>
              {updateProgress()
                ? t("Baixando… o app reinicia sozinho no fim.")
                : updateError() ?? t("{version} está pronta para instalar.", { version: versionLabel(u().version) })}
            </span>
            <Show when={updateProgress()}>
              <div class="bar">
                <i style={{ width: `${pct()}%` }} />
              </div>
            </Show>
          </div>
          <Show when={!updateProgress()}>
            <button class="btn primary" onClick={installUpdate}>
              {t("Atualizar")}
            </button>
            <button class="icon-btn" aria-label={t("Depois")} title={t("Depois")} onClick={putOffUpdate}>
              <Icon name="x" size={14} />
            </button>
          </Show>
        </div>
      )}
    </Presence>
  );
}

function RailBtn(props: { icon: IconName; label: string; active?: boolean; badge?: boolean; onClick(): void }) {
  const click = () => {
    // In a narrow window the sessions list covers the screen: any other tab closes it.
    if (narrow.matches && props.icon !== "sidebar") setDrawerOpen(false);
    props.onClick();
  };
  return (
    <button class="rail-btn" classList={{ active: props.active }} onClick={click} data-label={props.label} aria-label={props.label}>
      <Icon name={props.icon} size={18} />
      <Show when={props.badge}>
        <i class="rail-badge" />
      </Show>
    </button>
  );
}

export function App() {
  const [dropping, setDropping] = createSignal(false);
  let dragDepth = 0;
  applyReading();
  watchUpdates();

  const loadData = () => {
    reloadSettings();
    refreshClaude();
    // The language and preferences as they are, for the day's backup.
    if (!EMBED) mirrorPrefs();
    refreshLibrary();
    refreshDocs();
  };
  // In a narrow window the sessions list covers the screen: it starts closed and gets out of the
  // way of whatever is opened from it.
  if (narrow.matches) setDrawerOpen(false);
  createEffect(on(route, () => narrow.matches && setDrawerOpen(false), { defer: true }));

  onMount(() => {
    setTimeout(() => LAZY.forEach((c) => c.preload()), 800);
  });
  onMount(() => {
    // Back from a language change made in Settings: there again.
    try {
      if (sessionStorage.getItem(REOPEN_SETTINGS)) {
        sessionStorage.removeItem(REOPEN_SETTINGS);
        openSettings("language");
      }
    } catch {}
    loadData();
    if (EMBED) onCleanup(startEmbedBridge());
    // After startup settles: formulas get ready, and the voice model downloads in the background.
    setTimeout(() => import("./lib/markdown").then((m) => m.loadMath()), 1500);
    import("./lib/study/reminder").then((r) => r.startReminders());
    setTimeout(() => import("./lib/dictation").then((d) => d.prepareVoice()), 4000);

    // PDFs dropped anywhere on the window are imported.
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      setDropping(true);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const leave = () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) setDropping(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      setDropping(false);
      importFiles([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    onCleanup(() => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    });

    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "b") {
        e.preventDefault();
        setDrawerOpen(!drawerOpen());
      } else if (k === "n") {
        e.preventDefault();
        newGoal();
      } else if (k === "z" && trashed() && !(e.target as HTMLElement).closest("input, textarea, [contenteditable]")) {
        e.preventDefault();
        undoDelete();
      }
    };
    window.addEventListener("keydown", keys);
    onCleanup(() => window.removeEventListener("keydown", keys));
  });
  const is = (name: Route["name"]) => route().name === name;

  return (
        <div class="app">
          {/* Inside the Oficina its rail and top bar are the app's: the screens are tabs up there. */}
          <Show when={!EMBED}>
          <nav class="rail" data-tauri-drag-region>
            <button class="rail-logo" onClick={newGoal} aria-label={t("Saberi, novo objetivo")}>
              <img src={`${import.meta.env.BASE_URL}mark.svg`} alt="" />
            </button>
            <RailBtn
              icon="sidebar"
              label={drawerOpen() ? t("Recolher sessões (Ctrl+B)") : t("Mostrar sessões (Ctrl+B)")}
              active={drawerOpen()}
              onClick={() => setDrawerOpen(!drawerOpen())}
            />
            <RailBtn icon="home" label={t("Início ({replace})", { replace: "Ctrl+N" })} active={is("home")} onClick={newGoal} />
            <RailBtn icon="book" label={t("Biblioteca de PDFs")} active={is("library")} onClick={() => navigate({ name: "library" })} />
            <RailBtn
              icon="repeat"
              label={reviewStats()?.due ? t("Revisar ({due} para hoje)", { due: reviewStats()!.due }) : t("Revisar")}
              active={is("review")}
              badge={!!reviewStats()?.due}
              onClick={() => navigate({ name: "review" })}
            />
            <RailBtn icon="graph" label={t("Grafo de conhecimento")} active={is("graph")} onClick={() => navigate({ name: "graph" })} />
            <RailBtn
              icon="chart"
              label={t("Progresso e simulados")}
              active={is("progress") || is("exam")}
              onClick={() => navigate({ name: "progress" })}
            />
            <span class="grow" data-tauri-drag-region />
            <RailBtn icon="settings" label={t("Configurações")} active={is("settings")} onClick={() => navigate({ name: "settings" })} />
          </nav>
          </Show>
          <Show when={EMBED}>
            <div class="embed-qs">
              <QuickSearch />
            </div>
          </Show>
          <SessionsDrawer />
          <main class="stage">
            <Switch>
              <Match when={is("home")}>
                <Home />
              </Match>
              <Match when={is("session") && (route() as { id: string }).id} keyed>
                {(id) => <SessionView id={id} focus={(route() as { focus?: string }).focus} />}
              </Match>
              <Match when={is("graph")}>
                <GraphView />
              </Match>
              <Match when={is("settings")}>
                <SettingsView />
              </Match>
              <Match when={is("library")}>
                <LibraryView />
              </Match>
              <Match when={is("review")}>
                <ReviewView />
              </Match>
              <Match when={is("progress")}>
                <ProgressView />
              </Match>
              {/* Keyed by the route: a new exam from a report starts clean. */}
              <Match when={is("exam") && route()} keyed>
                {(_r) => <ExamView />}
              </Match>
            </Switch>
          </main>
          <div class="toasts">
            <UpdateToast />
            <UndoToast />
            <ImportToast />
            <ErrorToast />
          </div>
          <Show when={dropping()}>
            <div class="drop-overlay">
              <div>
                <Icon name="book" size={26} />
                <b>{t("Solte para importar")}</b>
                <span>{t("PDFs vão para a Biblioteca, prontos para estudar. Fotos do caderno ou de uma lista vão com a sua próxima mensagem.")}</span>
              </div>
            </div>
          </Show>
        </div>
  );
}
