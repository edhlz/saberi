// What a feature block is. The tutor writes a fenced block, ```kx-<name>, with JSON in it; the app
// finds the Block with that tag and asks it what to do. Everything a feature needs lives with it:
// how to read the JSON, what to draw, what to store, what the tutor should know each turn and the
// instructions the tutor follows. See index.ts to add one.
import type { JSX } from "solid-js";
import type { Message, Session } from "../lib/ipc";

/** The turn a block acts on: the session, and its messages up to the tutor's reply. */
export interface TurnInfo {
  session: Session;
  messages: Message[];
  /** In `apply`: the tutor's reply the block came in, not yet among `messages`. */
  reply?: string;
}

export interface Block<T = unknown> {
  /** The fence the tutor writes, "kx-<name>". */
  tag: `kx-${string}`;
  /** Reads the block's JSON (already parsed). null drops it: malformed, or nothing to show. */
  parse(json: unknown): T | null;
  /** Instructions for the tutor, added to its system prompt: when to write the block and how,
   * with an example in valid JSON inside a ```kx-<name> fence. */
  prompt?: string;
  /** Drawn in the tutor's message, where the block was written. */
  render?(data: T): JSX.Element;
  /** Runs once the tutor's reply is saved: store something, change something. `turn.session` is
   * the one the screen shows next, so a field changed there is seen at once. */
  apply?(data: T, turn: TurnInfo): Promise<void>;
  /** A section of the tutor's [app context], every turn, with its own heading; "" for none. */
  context?(turn: TurnInfo): Promise<string>;
  /** A panel on the home screen, beside today's study and review. */
  panel?(): JSX.Element;
  /** How the block reads in the Markdown export; left out when absent. */
  exportMd?(data: T): string;
}

/** Types a block's data from its parse, so render and apply get the same type. */
export const defineBlock = <T,>(block: Block<T>): Block<T> => block;
