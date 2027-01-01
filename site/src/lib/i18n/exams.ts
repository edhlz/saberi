// The "who it's for" exams: each language names its own (ENEM in Portuguese, the SAT in English,
// la PAU in Spanish), with its highlighter colour, one sentence, and the scene from the app shown
// beside it. Markup in the strings is shown with {@html}.
export type ExamColor = "sky" | "lilac" | "green" | "peach";

/** The scene beside an exam's sentence: one of the app's four places, in that exam's words. */
export type ExamMock =
  /** A paragraph the student wrote, with the part the tutor comments on in <mark>. */
  | { kind: "essay"; label: string; text: string; reply: string }
  /** Steps worked out on the board: right, wrong, and the one that follows from the wrong. */
  | { kind: "board"; label: string; steps: { html: string; state: "ok" | "bad" | "dim" }[]; reply: string }
  /** A page of the student's PDF, and the tutor's question about it with the page cited. */
  | { kind: "pdf"; label: string; text: string; page: string; reply: string }
  /** A review card, answered and rated. */
  | { kind: "card"; label: string; ask: string; answer: string; reply: string; rates: [string, string][]; suggested: string };

export interface Exam {
  /** Stable within a language: the tab's id. */
  id: string;
  word: string;
  color: ExamColor;
  lead: string;
  mock: ExamMock;
}

/** Types a language's list without fixing it to the Portuguese one. */
export const exams = (list: Exam[]) => list;

/** The board's steps: algebra reads the same in every language. */
export const STEPS: Extract<ExamMock, { kind: "board" }>["steps"] = [
  { html: "3<i>x</i> − (<i>x</i> − 4) = 10", state: "ok" },
  { html: "3<i>x</i> − <i>x</i> − 4 = 10", state: "bad" },
  { html: "2<i>x</i> = 14", state: "dim" },
];
