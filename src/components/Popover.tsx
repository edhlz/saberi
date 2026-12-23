// Open/close state for a floating panel anchored to its wrapper: closes on a
// press outside the wrapper and on Escape.
import { createEffect, createSignal, onCleanup } from "solid-js";

export function createPopover() {
  const [open, setOpen] = createSignal(false);
  let root: HTMLElement | undefined;

  createEffect(() => {
    if (!open()) return;
    const down = (e: PointerEvent) => root && !root.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    onCleanup(() => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
    });
  });

  return { open, setOpen, toggle: () => setOpen(!open()), ref: (el: HTMLElement) => (root = el) };
}
