// Updates the app on its channel: stable (each version) or rolling (each push to main). Looks
// at startup and every few hours; a new build shows as a toast, and with the learner's yes it
// downloads, installs and restarts (src-tauri/src/update.rs).
import { createEffect, createRoot, createSignal, on } from "solid-js";
import { api, type UpdateFound, type UpdateSupport } from "./ipc";
import { EMBED } from "./platform";
import { note, pref } from "./store";

export type UpdateChannel = "stable" | "rolling";

export const [updateChannel, setUpdateChannel] = pref<UpdateChannel>("update.channel", "stable");

const [support, setSupport] = createSignal<UpdateSupport>(EMBED ? "embedded" : "dev");
const [found, setFound] = createSignal<UpdateFound | null>(null);
const [checking, setChecking] = createSignal(false);
const [lastError, setLastError] = createSignal<string | null>(null);
const [progress, setProgress] = createSignal<{ got: number; total: number | null } | null>(null);
/** The version the learner put off for now; it comes back next launch. */
const [later, setLater] = createSignal<string | null>(null);

export { support as updateSupport, found as updateFound, checking as updateChecking, lastError as updateError, progress as updateProgress };

/** The toast shows a found update until it is put off. */
export const updateOffer = () => {
  const f = found();
  return f && f.version !== later() ? f : null;
};

/** "0.1.1-57" is rolling build 57 on the way to 0.1.1. */
export function versionLabel(v: string): string {
  const m = /^(\d+\.\d+\.\d+)-(\d+)$/.exec(v);
  return m ? `rolling #${m[2]}` : v;
}

export async function checkUpdate(): Promise<UpdateFound | null> {
  if (support() !== "ok" || checking() || progress()) return found();
  setChecking(true);
  setLastError(null);
  try {
    const f = await api.updateCheck(updateChannel());
    setFound(f);
    return f;
  } catch (e) {
    setLastError(String(e));
    return null;
  } finally {
    setChecking(false);
  }
}

export const putOffUpdate = () => setLater(found()?.version ?? null);

export async function installUpdate() {
  if (progress()) return;
  setLastError(null);
  setProgress({ got: 0, total: null });
  try {
    // On success the app restarts and this never returns.
    await api.updateInstall((got, total) => setProgress({ got, total }));
  } catch (e) {
    setLastError(String(e));
    setProgress(null);
  }
}

const EVERY = 4 * 60 * 60 * 1000;

/** Starts looking for updates. Call once. */
export function watchUpdates() {
  if (EMBED) return;
  api
    .updateSupport()
    .then((s) => {
      setSupport(s);
      if (s !== "ok") return;
      // A moment after start, so the first screen isn't competing with it.
      setTimeout(checkUpdate, 8000);
      setInterval(checkUpdate, EVERY);
      // A new channel is looked at right away; what was found on the other no longer applies.
      createRoot(() =>
        createEffect(
          on(
            updateChannel,
            () => {
              setFound(null);
              checkUpdate();
            },
            { defer: true },
          ),
        ),
      );
    })
    .catch(note("update check"));
}
