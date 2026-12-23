// The page's few movements, on motion.dev: blocks rise in the first time they
// scroll into view. With reduced motion, nothing moves and everything shows.
import { animate, inView, stagger } from "motion";

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const EASE = [0.22, 1, 0.36, 1] as const;

/** `use:reveal`: the block, or each of its `children`, fades up once, in turn. */
export function reveal(node: HTMLElement, opts: { children?: string; delay?: number } = {}) {
  if (still()) return;
  const targets = opts.children ? [...node.querySelectorAll<HTMLElement>(opts.children)] : [node];
  for (const t of targets) t.style.opacity = "0";
  let stop = () => {};
  stop = inView(
    node,
    () => {
      animate(targets, { opacity: [0, 1], y: [16, 0] }, { duration: 0.7, ease: EASE, delay: stagger(0.08, { startDelay: opts.delay ?? 0 }) });
      stop();
    },
    { amount: 0.2 },
  );
  return { destroy: () => stop() };
}
