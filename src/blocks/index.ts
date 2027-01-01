// The registry of feature blocks: everything the tutor can draw or do beyond the core lesson
// (questions, plan, learned ideas, phases and page reads, in lib/tutor/protocol.ts).
//
// To add a feature:
//   1. Make a folder here with an index.tsx that exports a Block (types.ts): its tag, how to parse
//      the JSON, and any of render, apply, context, panel, exportMd and the prompt for the tutor.
//   2. List it in `all` below. Its styles go in a .css file in its folder, imported by its
//      index.tsx; Frame.tsx gives it the head and foot the other blocks have.
// The tutor learns the new block from its `prompt`; nothing else in the app needs to change.
// A feature that needs to store data adds a table and commands on the Rust side (src-tauri/src/db.rs
// and lib.rs) and their calls in lib/ipc.ts, as misconception/ does.
import type { Block } from "./types";
// The frame the blocks drawn in a message share (Frame.tsx); each block brings its own styles.
import "./frame.css";
import { diagram, molecule, numberline, plot, tree } from "./figures";
import { misconception } from "./misconception";
import { model } from "./model";
import { chess } from "./chess";
import { drawing } from "./drawing";
import { image } from "./image";
import { subject } from "./subject";

export type { Block, TurnInfo } from "./types";

// A function, not a constant: the blocks' modules import components that import this file back,
// and a list built at load time could meet one of them not yet loaded.
const all = (): Block<any>[] => [plot, numberline, tree, diagram, molecule, model, chess, drawing, image, misconception, subject];

let byTag: Map<string, Block<any>> | undefined;

/** Every registered block, in order. */
export const blocks = (): Block<any>[] => all();

/** The block the tutor wrote as ```<tag>, if one is registered. */
function blockFor(tag: string): Block<any> | undefined {
  byTag ??= new Map(all().map((b) => [b.tag, b]));
  return byTag.get(tag);
}

/** A block's data, or null when no block has that tag or its JSON doesn't read. */
export function parseBlock(tag: string, json: unknown): { block: Block<any>; data: unknown } | null {
  const block = blockFor(tag);
  if (!block) return null;
  try {
    const data = block.parse(json);
    return data == null ? null : { block, data };
  } catch {
    return null;
  }
}
