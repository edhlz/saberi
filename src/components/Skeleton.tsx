import { For } from "solid-js";

/** The shape of what's on its way, in place of a "Loading…" line: bars that breathe slowly.
 * `lines` are their widths in %. Screen readers get `label`. */
export function Skeleton(props: { label: string; lines: number[]; class?: string }) {
  return (
    <div class={`skel ${props.class ?? ""}`} role="status" aria-label={props.label}>
      <For each={props.lines}>{(w, i) => <i style={{ width: `${w}%`, "animation-delay": `${i() * 120}ms` }} />}</For>
    </div>
  );
}
