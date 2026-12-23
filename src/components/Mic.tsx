// Mic button for a text field: click or Ctrl+M to talk, again to stop, Esc to cancel.
import { Show, onCleanup, onMount } from "solid-js";
import {
  cancelDictation,
  dictation,
  dictationError,
  fieldWriter,
  setDictationError,
  startDictation,
  stopDictation,
} from "../lib/dictation";
import { openSettings } from "../lib/store";
import { Icon } from "./Icon";
import { t } from "../lib/i18n";

export function Mic(props: { target: () => HTMLTextAreaElement | undefined; hint?: string; size?: number; class?: string }) {
  const id = Symbol("mic");
  const live = () => (dictation()?.owner === id ? dictation() : null);
  const error = () => (dictationError()?.owner === id ? dictationError() : null);
  const busy = () => !!dictation() && !live();

  function toggle() {
    const d = live();
    if (d?.phase === "listening") return stopDictation();
    if (d) return;
    const el = props.target();
    if (!el) return;
    startDictation(id, fieldWriter(el), props.hint);
  }

  onMount(() => {
    const key = (e: KeyboardEvent) => {
      const el = props.target();
      if (!el || document.activeElement !== el) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggle();
      } else if (e.key === "Escape" && live()) {
        e.preventDefault();
        e.stopPropagation();
        cancelDictation();
      }
    };
    window.addEventListener("keydown", key, true);
    onCleanup(() => {
      window.removeEventListener("keydown", key, true);
      if (live()) cancelDictation();
    });
  });

  const label = () => {
    const d = live();
    if (!d) return busy() ? t("Ditado em uso em outro campo") : t("Ditar (Ctrl+M)");
    return d.phase === "starting" ? t("Abrindo o microfone…") : d.phase === "listening" ? t("Ouvindo. Clique ou Ctrl+M para parar, Esc cancela") : t("Transcrevendo…");
  };

  return (
    <span class={`mic ${props.class ?? ""}`}>
      <button
        type="button"
        class="icon-btn"
        classList={{ on: !!live(), listening: live()?.phase === "listening", finishing: live()?.phase === "finishing" }}
        style={{ "--lvl": live()?.level ?? 0 }}
        disabled={busy()}
        title={label()}
        aria-label={label()}
        aria-pressed={!!live()}
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
      >
        <Icon name={live()?.phase === "listening" ? "stop" : "mic"} size={props.size ?? 18} />
      </button>
      <Show when={error()}>
        {(err) => (
          <span class="mic-tip" role="status">
            {err().message}
            <Show when={err().needsModel}>
              <button class="link" onClick={() => openSettings("voice")}>
                {t("Baixar")}
              </button>
            </Show>
            <button class="icon-btn" aria-label={t("Fechar")} onClick={() => setDictationError(null)}>
              <Icon name="x" size={12} />
            </button>
          </span>
        )}
      </Show>
    </span>
  );
}
