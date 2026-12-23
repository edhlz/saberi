// Small builders for the tests: messages and ideas as the app stores them.
import type { GraphNode, Message } from "../src/lib/ipc";

let n = 0;
export function msg(role: Message["role"], body: Message["body"]): Message {
  return { id: `m${++n}`, session_id: "s", role, body, created_at: n } as Message;
}
export const tutor = (text: string) => msg("assistant", { text });
export const learner = (body: Record<string, unknown>) => msg("user", { text: "", ...body } as Message["body"]);
export const idea = (id: string, label: string, statement: string): GraphNode => ({ id, label, statement });

/** A tutor message with a multiple-choice question about `node` (option 1 right). */
export const asks = (node: string) =>
  tutor('Vamos ver.\n```kx-question\n{"kind":"choice","prompt":"Qual?","options":["a","b","c"],"answer":0,"node":"' + node + '"}\n```');
/** The learner's answer to it, marked right or wrong by the app. */
export const answers = (correct: boolean, confidence = 80) =>
  learner({ choice: { index: correct ? 0 : 1, correct, correctIndex: 0 }, confidence });
