// The frame every block in a message shares: a head with what it is (an icon and the title, or
// the kind when there's no title) and its actions, the drawing, and a foot with the tutor's note.
// Chess, 3D parts and drawings add their own way through the steps to the foot.
import { Show, type JSX } from "solid-js";
import { Icon, type IconName } from "../components/Icon";
import { Markdown } from "../components/Message";
import "./frame.css";

export function Frame(props: {
  icon: IconName;
  /** The tutor's title, Markdown with math; the kind stands in when there is none. */
  title?: string;
  kind: string;
  class?: string;
  style?: JSX.CSSProperties;
  /** Buttons at the right of the head. */
  actions?: JSX.Element;
  note?: string;
  children: JSX.Element;
}) {
  return (
    <figure class={`kx-frame ${props.class ?? ""}`} style={props.style} aria-label={props.kind}>
      <figcaption class="model-head">
        <Icon name={props.icon} size={15} />
        <Show when={props.title} fallback={<b>{props.kind}</b>}>
          <Markdown class="kx-title" text={props.title!} />
        </Show>
        <span class="grow" />
        {props.actions}
      </figcaption>
      {props.children}
      <Show when={props.note}>
        <div class="model-foot">
          <p>
            <Markdown text={props.note!} />
          </p>
        </div>
      </Show>
    </figure>
  );
}
