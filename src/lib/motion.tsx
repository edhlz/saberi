// Motion helpers the CSS can't do alone: a way out for things that appear with <Show>, and
// the pill that slides between the options of a .seg. Durations and curves mirror the
// --dur-* / --ease-* tokens in styles/base.css. Both step aside when motion is reduced.
import { children as resolve, createEffect, createSignal, onCleanup, Show, untrack, type JSX } from "solid-js";
import { reducedMotion } from "./prefs";

export const EASE_EXIT = "cubic-bezier(0.4, 0, 1, 1)";

/** The way out of a floating panel: the reverse of pop-in, a little quicker. */
const LIFT: Keyframe[] = [
  { opacity: 1, transform: "none" },
  { opacity: 0, transform: "translateY(-4px) scale(0.98)" },
];
/** The way out of a toast: it sinks back toward the corner it came from. */
export const SINK: Keyframe[] = [
  { opacity: 1, transform: "none" },
  { opacity: 0, transform: "translateY(6px) scale(0.98)" },
];

/** As <Show>, but what it shows plays `exit` before it leaves the page. While it leaves it
 * keeps the last value it was given, so a toast doesn't go blank on its way out. */
export function Presence<T>(props: {
  when: T | undefined | null | false;
  exit?: Keyframe[];
  children: JSX.Element | ((value: () => T) => JSX.Element);
}) {
  const [kept, setKept] = createSignal<T | null>(null);
  let nodes: Element[] = [];
  let leaving: Animation[] = [];

  createEffect(() => {
    const w = props.when;
    if (w) {
      leaving.forEach((a) => a.cancel());
      leaving = [];
      setKept(() => w as T);
      return;
    }
    if (untrack(kept) === null) return;
    const els = nodes.filter((n) => n.isConnected);
    if (!els.length || reducedMotion()) return setKept(null);
    const anims = els.map((el) => el.animate(props.exit ?? LIFT, { duration: 120, easing: EASE_EXIT, fill: "forwards" }));
    leaving = anims;
    Promise.all(anims.map((a) => a.finished)).then(
      () => leaving === anims && setKept(null),
      () => {},
    );
  });
  onCleanup(() => leaving.forEach((a) => a.cancel()));

  return (
    <Show when={kept()}>
      {(value) => {
        const c = props.children;
        const r = resolve(() =>
          typeof c === "function" && c.length > 0 ? (c as (v: () => T) => JSX.Element)(value as () => T) : (c as JSX.Element),
        );
        createEffect(() => (nodes = r.toArray().filter((n): n is Element => n instanceof Element)));
        return <>{r()}</>;
      }}
    </Show>
  );
}

/** Use as `ref={glide}` on a .seg: a pill slides to whichever button is `.on`, instead of
 * the highlight jumping. Follows the class and the size of the buttons. */
export function glide(seg: HTMLElement) {
  const pill = document.createElement("i");
  pill.className = "seg-glide";
  pill.setAttribute("aria-hidden", "true");
  seg.prepend(pill);

  let placed = false;
  const place = () => {
    const on = seg.querySelector<HTMLElement>(":scope > button.on");
    pill.style.opacity = on ? "1" : "0";
    if (!on) return;
    // The first placement and reduced motion jump straight there.
    pill.style.transition = !placed || reducedMotion() ? "none" : "";
    pill.style.width = `${on.offsetWidth}px`;
    pill.style.transform = `translateX(${on.offsetLeft - 2}px)`;
    placed = true;
  };

  const mo = new MutationObserver(place);
  mo.observe(seg, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
  const ro = new ResizeObserver(place);
  ro.observe(seg);
  queueMicrotask(place);
  onCleanup(() => {
    mo.disconnect();
    ro.disconnect();
  });
}
