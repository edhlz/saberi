// Photos of the learner's material in a row: about to be sent (each can be taken out), or in a
// sent message (each opens larger).
import { For, Show, createSignal } from "solid-js";
import { Icon } from "./Icon";
import { t } from "../lib/i18n";

export function PhotoStrip(props: { photos: string[]; onRemove?: (i: number) => void; class?: string }) {
  const [open, setOpen] = createSignal<string | null>(null);
  // The focus goes back to the photo it was opened from.
  let from: HTMLElement | undefined;
  const close = () => {
    setOpen(null);
    from?.focus();
  };
  return (
    <>
      <div class={`photo-strip ${props.class ?? ""}`}>
        <For each={props.photos}>
          {(src, i) => (
            <span class="photo">
              <button class="photo-open" onClick={(e) => ((from = e.currentTarget), setOpen(src))} title={t("Ver a foto")} aria-label={t("Ver a foto {n}", { n: i() + 1 })}>
                <img src={src} alt="" />
              </button>
              <Show when={props.onRemove}>
                <button class="photo-x" onClick={() => props.onRemove!(i())} title={t("Tirar a foto")} aria-label={t("Tirar a foto {n}", { n: i() + 1 })}>
                  <Icon name="x" size={12} />
                </button>
              </Show>
            </span>
          )}
        </For>
      </div>
      <Show when={open()}>
        {(src) => (
          <div class="photo-view" role="dialog" aria-modal="true" aria-label={t("Foto")} onClick={close} onKeyDown={(e) => (e.key === "Escape" ? close() : e.key === "Tab" && e.preventDefault())} tabindex="-1" ref={(el) => requestAnimationFrame(() => el.focus())}>
            <img src={src()} alt={t("Foto do material")} />
          </div>
        )}
      </Show>
    </>
  );
}
