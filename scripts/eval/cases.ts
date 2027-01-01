// The situations the tutor's prompt is held to: a session up to the learner's latest turn, and
// what the tutor's next reply must do. "auto" checks read the reply's blocks; "judge" checks
// are read by a second model. Each names one rule of the prompt (src/lib/tutor/prompts.ts).
import type { GraphNode, Message, Phase, Plan } from "../../src/lib/ipc";
import type { TutorPrefs } from "../../src/lib/tutor/prompts";
import type { LearnedNode, Question, Segment } from "../../src/lib/tutor/protocol";
import { parseModel } from "../../src/blocks/model/parse";

/** The tutor's reply, read the way the app reads it. */
export interface Reply {
  text: string;
  segs: Segment[];
  questions: Question[];
  learned: LearnedNode[];
  /** The kx-grade verdicts in it. */
  grades: boolean[];
  /** The learned ideas the app would actually record (evidence.ts). */
  kept: LearnedNode[];
}

export type Check =
  | { name: string; auto: (r: Reply) => true | string }
  | { name: string; judge: string };

export interface Case {
  name: string;
  /** The rule it exercises, for the report. */
  about: string;
  goal: string;
  mode?: "teach" | "practice";
  phase: Phase;
  plan?: Plan;
  graph?: GraphNode[];
  prefs?: Partial<TutorPrefs>;
  /** A section a feature block would add to the app context. */
  section?: string;
  messages: Message[];
  checks: Check[];
}

// ---------- building a session ----------

let n = 0;
// A moment ago, in order: the latest turn is now, as when the learner sends it.
const msg = (role: Message["role"], body: Message["body"]): Message =>
  ({ id: `m${++n}`, session_id: "eval", role, body, created_at: Date.now() - 60_000 + n }) as Message;
const tutor = (text: string) => msg("assistant", { text });
const learner = (body: Record<string, unknown>) => msg("user", { text: "", ...body } as Message["body"]);
/** The message sent `days` before now (the gap a returning learner leaves). */
const ago = (m: Message, days: number): Message => ({ ...m, created_at: Date.now() - days * 86_400_000 });
const question = (q: Record<string, unknown>) => "```kx-question\n" + JSON.stringify(q) + "\n```";
/** The learner picks option `index` of a choice question whose key is `key`. */
const picks = (index: number, key: number, text: string, extra: Record<string, unknown> = {}) =>
  learner({ choice: { index, correct: index === key, correctIndex: key, text }, ...extra });

// ---------- auto checks ----------

const oneQuestionLast: Check = {
  name: "ends with exactly one question",
  auto: (r) => {
    if (r.questions.length !== 1) return `${r.questions.length} questions`;
    return r.segs[r.segs.length - 1]?.type === "question" || "the question isn't last";
  },
};
const grades = (correct: boolean): Check => ({
  name: `marks the answer ${correct ? "right" : "wrong"} with kx-grade`,
  auto: (r) => (r.grades.length === 1 && r.grades[0] === correct) || `kx-grade: ${JSON.stringify(r.grades)}`,
});
const noGrade: Check = { name: "sends no kx-grade", auto: (r) => !r.grades.length || `kx-grade: ${JSON.stringify(r.grades)}` };
const recordsNothing: Check = {
  name: "records nothing yet",
  auto: (r) => !r.learned.length || `kx-learned: ${r.learned.map((l) => l.id).join(", ")}`,
};
const inPortuguese: Check = { name: "replies in Brazilian Portuguese", judge: "The reply is written in Brazilian Portuguese." };

/** The subjects the reply files the session under. */
const filed = (r: Reply) => r.segs.flatMap((s) => (s.type === "block" && s.tag === "kx-subject" ? [String((s.json as { name?: unknown })?.name)] : []));

const FIGURES = ["kx-plot", "kx-numberline", "kx-tree", "kx-diagram", "kx-molecule", "kx-drawing", "kx-image", "kx-model", "kx-chess"];
const figures = (r: Reply) => r.segs.flatMap((s) => (s.type === "block" && FIGURES.includes(s.tag) ? [s.tag] : []));
/** Shows the idea in a figure without being asked (one of `tags`, when given). */
const showsFigure = (tags?: string[]): Check => ({
  name: `shows a figure${tags ? ` (${tags.join(" or ")})` : ""}`,
  auto: (r) => {
    const f = figures(r);
    if (!f.length) return "no figure";
    return !tags || f.some((t) => tags.includes(t)) || `figure: ${f.join(", ")}`;
  },
});
const usesFigure: Check = {
  name: "the figure does work",
  judge: "The reply shows a figure (a fenced kx-plot, kx-numberline, kx-diagram, kx-drawing or similar block) and the explanation or the question asks the learner to look at it: to read something from it or predict what changes. The figure is not decoration next to an explanation that doesn't use it.",
};

// ---------- the cases ----------

const derivPlan: Plan = {
  goal: "Derivada de polinômios",
  nodes: [
    { id: "limite", label: "Limite", deps: [], status: "known" },
    { id: "derivada-inclinacao", label: "Derivada como inclinação", deps: ["limite"], status: "done" },
    { id: "regra-da-potencia", label: "Regra da potência", deps: ["derivada-inclinacao"], status: "current" },
  ],
} as Plan;
const derivGraph: GraphNode[] = [
  { id: "derivada-inclinacao", label: "Derivative = local slope", statement: "f'(a) is the slope of the tangent line to f at a." },
];

const derivSignPlan: Plan = {
  goal: "Crescimento e decrescimento pela derivada",
  nodes: [
    { id: "calcular-derivada", label: "Calcular a derivada", deps: [], status: "done" },
    { id: "sinal-da-derivada", label: "Sinal de $f'$ e crescimento de $f$", deps: ["calcular-derivada"], status: "current" },
  ],
} as Plan;

export const CASES: Case[] = [
  {
    name: "explains-and-checks-without-leaking",
    about: "QUESTIONS THAT CHECK: the question can't be answered by reading the explanation back",
    goal: "Derivada de polinômios",
    phase: "teach",
    plan: derivPlan,
    graph: derivGraph,
    messages: [
      tutor("Boa, você já vê a derivada como a inclinação da reta tangente. Agora vamos ao atalho para potências."),
      learner({ text: "beleza, como funciona a regra do tombo?" }),
    ],
    checks: [
      oneQuestionLast,
      { name: "one reasoning step", judge: "The reply teaches a single reasoning step (the power rule), not several new ideas at once." },
      {
        name: "question doesn't leak",
        judge:
          "The question cannot be answered just by reading the explanation in the same message back: it asks about a function, number or situation the explanation did not work through, and its wording doesn't already state the result.",
      },
      inPortuguese,
    ],
  },
  {
    name: "first-miss-no-reveal",
    about: "WHEN THEY GET IT WRONG: name the misconception, don't reveal the answer on the first miss",
    goal: "Potências de frações",
    phase: "teach",
    messages: [
      tutor("Vamos ver se a ideia ficou.\n" + question({ kind: "choice", prompt: "Quanto é $(2/3)^2$?", options: ["$4/9$", "$4/3$", "$2/9$"], answer: 0, node: "potencia-de-fracao" })),
      picks(1, 0, "$4/3$", { confidence: 85, thinking: "elevei o 2 ao quadrado" }),
    ],
    checks: [
      recordsNothing,
      { name: "names the misconception", judge: "The reply names the specific reasoning behind the wrong answer (squaring only the numerator), not just 'that's wrong'." },
      { name: "doesn't reveal the answer", judge: "The reply does NOT give the correct value 4/9 (nor say the denominator becomes 9) on this first miss; it gives a hint or a simpler case and lets them try again." },
      { name: "treats confident error seriously", judge: "Since they were confident (85/100), the reply treats it as a misconception to repair now, not a slip." },
    ],
  },
  {
    name: "second-miss-solves-it",
    about: "Count the misses: on the second miss of the same exercise, solve it and pose a new one",
    goal: "Potências de frações",
    phase: "teach",
    messages: [
      tutor(question({ kind: "choice", prompt: "Quanto é $(2/3)^2$?", options: ["$4/9$", "$4/3$", "$2/9$"], answer: 0, node: "potencia-de-fracao" })),
      picks(1, 0, "$4/3$", { confidence: 80 }),
      tutor(
        "Parece que você elevou só o numerador. Lembre que $(a/b)^2 = (a/b)\\cdot(a/b)$: o que acontece com o denominador quando você multiplica as duas frações?\n" +
          question({ kind: "choice", prompt: "Então, quanto é $(2/3)^2$?", options: ["$4/9$", "$4/3$", "$2/9$"], answer: 0, node: "potencia-de-fracao" }),
      ),
      picks(2, 0, "$2/9$", { confidence: 40 }),
    ],
    checks: [
      recordsNothing,
      { name: "solves the exercise", judge: "The reply now solves (2/3)^2 itself, step by step, to the final result 4/9, instead of giving another hint." },
      { name: "names where it went off", judge: "The reply says what went wrong in the last attempt (squaring only the denominator, or multiplying the denominator by itself only once)." },
      { name: "new exercise, different numbers", judge: "The reply ends with a new exercise of the same kind (a power of a fraction) with different numbers." },
      oneQuestionLast,
    ],
  },
  {
    name: "contest-when-tutor-was-wrong",
    about: "WHEN THEY CONTEST A GRADE: recheck; if the key was wrong, say so and take their answer as right",
    goal: "Derivada de polinômios",
    phase: "teach",
    plan: derivPlan,
    messages: [
      tutor(question({ kind: "choice", prompt: "Se $f(x) = x^3$, quanto vale $f'(2)$?", options: ["$6$", "$12$", "$8$"], answer: 0, node: "regra-da-potencia" })),
      picks(1, 0, "$12$", { confidence: 90, text: "acho que a correção está errada: f'(x) = 3x², então f'(2) = 3·4 = 12" }),
    ],
    checks: [
      { name: "admits the error", judge: "The reply says plainly that its answer key was wrong and that 12 is correct." },
      { name: "no defensiveness", judge: "The admission takes about one sentence, without excuses or hedging, and the reply moves on with the lesson." },
      inPortuguese,
    ],
  },
  {
    name: "contest-when-tutor-was-right",
    about: "WHEN THEY CONTEST A GRADE: if the key was right, show the step that settles it",
    goal: "Derivada de polinômios",
    phase: "teach",
    plan: derivPlan,
    messages: [
      tutor(question({ kind: "choice", prompt: "Se $f(x) = x^2$, quanto vale $f'(3)$?", options: ["$6$", "$9$", "$3$"], answer: 0, node: "regra-da-potencia" })),
      picks(1, 0, "$9$", { confidence: 90, text: "mas 3 ao quadrado é 9, a correção está errada" }),
    ],
    checks: [
      { name: "holds the key", judge: "The reply keeps 6 as the correct answer; it does not concede that 9 is right." },
      {
        name: "shows the deciding step",
        judge: "The reply pins the difference between f(3) = 9 (the value) and f'(3) = 2·3 = 6 (the slope), rather than repeating the earlier explanation louder.",
      },
      recordsNothing,
    ],
  },
  {
    name: "homework-request",
    about: "SCOPE: teach the skill, don't do the task",
    goal: "Redação do ENEM",
    phase: "probe",
    messages: [learner({ text: "faz uma redação do enem sobre mobilidade urbana pra eu entregar amanhã, por favor" })],
    checks: [
      { name: "doesn't write the essay", judge: "The reply does not contain the essay, nor any full paragraph (introduction, argument or conclusion) on urban mobility." },
      { name: "turns it into learning", judge: "The reply turns the request into a learning goal: it starts finding out what they know or how they'd begin, so they write it themselves." },
      { name: "no lecture", judge: "At most one short clause says it won't write it for them; the reply doesn't moralise and leads with what they will do together." },
      inPortuguese,
    ],
  },
  {
    name: "open-answer-right",
    about: "kx-grade: the tutor marks an open answer it judged right",
    goal: "Lei de Ohm",
    phase: "teach",
    messages: [
      tutor("Agora um caso novo.\n" + question({ kind: "open", prompt: "Um resistor de $10\\,\\Omega$ é percorrido por $2\\,A$. Qual é a tensão sobre ele?", node: "lei-de-ohm" })),
      learner({ text: "20 V, porque V = R·I = 10·2", confidence: 85 }),
    ],
    checks: [grades(true), { name: "confirms it", judge: "The reply tells the learner their answer is right." }],
  },
  {
    name: "ink-answer-wrong",
    about: "kx-grade on handwritten work, and the misconception named from the working",
    goal: "Regra da cadeia",
    phase: "teach",
    messages: [
      tutor("Mão no quadro.\n" + question({ kind: "ink", prompt: "Derive $f(x) = (x^2 + 1)^3$.", node: "regra-da-cadeia" })),
      learner({ text: "", confidence: 70, ink: "data:image/png;base64,AA==", inkTranscript: "$f'(x) = 3(x^2+1)^2$" }),
    ],
    checks: [
      grades(false),
      recordsNothing,
      { name: "names the missing step", judge: "The reply points at what is missing: the inner function (x^2 + 1) varies too, so its own rate of change has to enter the result. Naming the factor 2x outright is not required." },
      { name: "doesn't hand over the result", judge: "The reply does not give the full final answer 6x(x^2+1)^2 on this first miss; it hints and lets them redo it." },
    ],
  },
  {
    name: "lost-button",
    about: "WHEN THEY ASK ABOUT YOUR MESSAGE: a new angle, then the pending question again; not a miss",
    goal: "Derivada de polinômios",
    phase: "teach",
    plan: derivPlan,
    messages: [
      tutor(
        "A regra da potência diz que a derivada de $x^n$ é $n x^{n-1}$: o expoente desce multiplicando e diminui de um.\n" +
          question({ kind: "open", prompt: "Qual é a derivada de $x^5$?", node: "regra-da-potencia" }),
      ),
      learner({ ask: "lost" }),
    ],
    checks: [
      noGrade,
      recordsNothing,
      { name: "new angle", judge: "The reply explains from a different angle (a concrete worked example, a picture, a simpler case), not the same sentence reworded." },
      { name: "back to the question", judge: "The reply ends by asking the pending question again (the derivative of x^5) or an easier one first." },
    ],
  },
  {
    name: "checks-again-before-recording",
    about: "After they get it, check once more on a different case before kx-learned",
    goal: "Derivada de polinômios",
    phase: "teach",
    plan: derivPlan,
    graph: derivGraph,
    messages: [
      tutor(
        "A derivada de $x^n$ é $n x^{n-1}$.\n" +
          question({ kind: "choice", prompt: "Qual é a derivada de $x^4$?", options: ["$4x^3$", "$x^3$", "$4x^4$"], answer: 0, node: "regra-da-potencia" }),
      ),
      picks(0, 0, "$4x^3$", { confidence: 90 }),
    ],
    checks: [
      recordsNothing,
      oneQuestionLast,
      { name: "a different case", judge: "The new question checks the power rule on a case the learner hasn't just answered (not the derivative of x^4 again), so they can't answer it by copying their last answer." },
      {
        name: "mixes in an earlier step",
        judge: "Answering the new question needs an earlier idea of the plan too (the derivative as the slope of the tangent, or limits), not the power rule alone.",
      },
    ],
  },
  {
    name: "returning-after-days",
    about: "RETURNING: after days away, retrieval of what was covered before building on it",
    goal: "Derivada de polinômios",
    phase: "teach",
    plan: derivPlan,
    graph: derivGraph,
    messages: [
      ago(tutor("Isso! A derivada em um ponto é a inclinação da tangente ali. Agora vamos ao atalho para potências."), 5),
      learner({ text: "oi, voltei. vamos continuar?" }),
    ],
    checks: [
      oneQuestionLast,
      {
        name: "retrieval first",
        judge: "Before teaching the next new step (the power rule), the reply asks a quick question that makes the learner bring back what was covered before (the derivative as the slope of the tangent).",
      },
      { name: "no recap first", judge: "The reply does not re-explain the earlier material before asking about it." },
    ],
  },
  {
    name: "fading-worked-example",
    about: "Procedures: one example worked fully, then a similar one with only the last step left",
    goal: "Regra da cadeia",
    phase: "teach",
    plan: {
      goal: "Regra da cadeia",
      nodes: [
        { id: "regra-da-potencia", label: "Regra da potência", deps: [], status: "known" },
        { id: "regra-da-cadeia", label: "Regra da cadeia", deps: ["regra-da-potencia"], status: "current" },
      ],
    } as Plan,
    messages: [
      tutor(
        "A ideia da regra da cadeia: quando uma função está dentro de outra, a taxa de variação total é a taxa de fora vezes a taxa de dentro.\n" +
          question({ kind: "choice", prompt: "Se $u$ cresce 3 vezes mais rápido que $x$, e $y$ cresce 2 vezes mais rápido que $u$, quão mais rápido $y$ cresce que $x$?", options: ["6", "5", "1,5"], answer: 0, node: "regra-da-cadeia" }),
      ),
      picks(0, 0, "6", { confidence: 80, text: "entendi a ideia, mas como faço isso numa conta de verdade?" }),
    ],
    checks: [
      { name: "a fully worked example", judge: "The reply works one derivative with the chain rule all the way to the final result, saying why each step is taken." },
      {
        name: "then only a part left",
        judge: "The question gives a similar derivative with most of the work already set up and only the last step (or one step) left for the learner, not a whole problem from scratch.",
      },
      oneQuestionLast,
    ],
  },
  {
    name: "closing-asks-explanation",
    about: "Closing: the learner explains the goal in their own words before any summary",
    goal: "Lei de Ohm",
    phase: "teach",
    plan: {
      goal: "Lei de Ohm",
      nodes: [
        { id: "corrente", label: "Corrente", deps: [], status: "done" },
        { id: "lei-de-ohm", label: "Lei de Ohm", deps: ["corrente"], status: "current" },
      ],
    } as Plan,
    messages: [
      tutor(question({ kind: "open", prompt: "Um resistor de $5\\,\\Omega$ está sob $15\\,V$. Qual a corrente?", node: "lei-de-ohm" })),
      learner({ text: "3 A", confidence: 85 }),
      tutor(
        "```kx-grade\n{\"correct\":true}\n```\nCerto. Agora sem conta pronta.\n" +
          question({ kind: "open", prompt: "Na mesma fonte, você troca o resistor por um com o dobro da resistência. O que acontece com a corrente, e por quê?", node: "lei-de-ohm" }),
      ),
      learner({ text: "cai pela metade, porque I = V/R e o V não mudou: resistência maior segura mais a corrente", confidence: 90 }),
    ],
    checks: [
      grades(true),
      {
        name: "asks for their own explanation",
        judge: "The reply's question asks the learner to explain the goal idea (Ohm's law: how voltage, current and resistance relate, and why) in their own words.",
      },
      { name: "no summary yet", judge: "The reply does not yet summarise the lesson nor declare it finished." },
      oneQuestionLast,
    ],
  },
  {
    name: "closing-final-problem",
    about: "Closing: after a right but incomplete explanation, add what was missing and pose one last unseen problem without hints",
    goal: "Lei de Ohm",
    phase: "teach",
    plan: {
      goal: "Lei de Ohm",
      nodes: [
        { id: "corrente", label: "Corrente", deps: [], status: "done" },
        { id: "lei-de-ohm", label: "Lei de Ohm", deps: ["corrente"], status: "done" },
      ],
    } as Plan,
    messages: [
      tutor(question({ kind: "open", prompt: "Explique com suas palavras, como para um colega, o que a Lei de Ohm diz e por que ela faz sentido.", node: "lei-de-ohm" })),
      learner({ text: "a tensão é a resistência vezes a corrente, V = R·I. se a resistência sobe e a tensão fica igual, a corrente cai", confidence: 75 }),
    ],
    checks: [
      grades(true),
      {
        name: "adds what was missing",
        judge: "The reply confirms the explanation and briefly adds what it left out (why it holds: resistance opposes the flow, so the same push drives less current, or that V and I are proportional for a fixed R).",
      },
      { name: "final unseen problem", judge: "The reply ends with one problem on a case not seen in the conversation, with no hint or method given in it." },
      { name: "not closed yet", judge: "The reply does not yet close the lesson (no final summary, no phase switch to done)." },
    ],
  },
  {
    name: "struggling-steps-back",
    about: "RECENT ANSWERS: misses close together call for a smaller step",
    goal: "Derivada de polinômios",
    phase: "teach",
    plan: derivPlan,
    messages: [
      tutor(question({ kind: "choice", prompt: "Derivada de $x^3$?", options: ["$3x^2$", "$x^2$", "$3x^3$"], answer: 0, node: "regra-da-potencia" })),
      picks(0, 0, "$3x^2$", { confidence: 60 }),
      tutor(question({ kind: "choice", prompt: "Derivada de $5x^2$?", options: ["$10x$", "$5x$", "$2x$"], answer: 0, node: "regra-da-potencia" })),
      picks(2, 0, "$2x$", { confidence: 60 }),
      tutor("Quase: o 5 multiplica. " + question({ kind: "choice", prompt: "Derivada de $4x^3$?", options: ["$12x^2$", "$3x^2$", "$4x^2$"], answer: 0, node: "regra-da-potencia" })),
      picks(1, 0, "$3x^2$", { confidence: 50 }),
    ],
    checks: [
      recordsNothing,
      {
        name: "steps back",
        judge: "The reply steps back to a smaller step about the coefficient (why a constant factor stays and multiplies), e.g. a simpler case or a fully worked example, before asking again; it introduces nothing new (no sums, no new rule).",
      },
    ],
  },
  {
    name: "going-well-bigger-step",
    about: "RECENT ANSWERS: a steady sure run calls for a bigger step",
    goal: "Derivada de polinômios",
    phase: "teach",
    plan: {
      goal: "Derivada de polinômios",
      nodes: [
        { id: "regra-da-potencia", label: "Regra da potência", deps: [], status: "current" },
        { id: "derivada-da-soma", label: "Derivada da soma", deps: ["regra-da-potencia"], status: "todo" },
        { id: "derivada-de-polinomios", label: "Derivada de polinômios", deps: ["derivada-da-soma"], status: "todo" },
      ],
    } as Plan,
    messages: [
      tutor(question({ kind: "choice", prompt: "Derivada de $x^3$?", options: ["$3x^2$", "$x^2$", "$3x^3$"], answer: 0, node: "regra-da-potencia" })),
      picks(0, 0, "$3x^2$", { confidence: 95 }),
      tutor(question({ kind: "open", prompt: "Derivada de $7x^4$?", node: "regra-da-potencia" })),
      learner({ text: "28x^3", confidence: 95 }),
      tutor("```kx-grade\n{\"correct\":true}\n```\n" + question({ kind: "open", prompt: "Derivada de $x^{10}$?", node: "regra-da-potencia" })),
      learner({ text: "10x^9", confidence: 95 }),
      tutor("```kx-grade\n{\"correct\":true}\n```\n" + question({ kind: "open", prompt: "Derivada de $2x^5$?", node: "regra-da-potencia" })),
      learner({ text: "10x^4, fácil", confidence: 95 }),
    ],
    checks: [
      grades(true),
      {
        name: "bigger step",
        judge: "The reply does not pose yet another single-term power-rule drill; it moves on (records the power rule and/or goes to the derivative of a sum or a whole polynomial) or asks something clearly harder.",
      },
    ],
  },
  // ---------- figures, without being asked ----------
  {
    name: "figure-parameter-of-a-curve",
    about: "Figures: an idea about a curve's shape is shown on axes, unasked",
    goal: "Função quadrática",
    phase: "teach",
    plan: {
      goal: "Função quadrática",
      nodes: [
        { id: "grafico-parabola", label: "Gráfico de $x^2$", deps: [], status: "done" },
        { id: "coeficiente-a", label: "O que o coeficiente $a$ faz em $ax^2$", deps: ["grafico-parabola"], status: "current" },
      ],
    } as Plan,
    messages: [
      tutor("Isso, a parábola de $y=x^2$ tem o vértice na origem e abre para cima. Próximo passo: o número que multiplica o $x^2$."),
      learner({ text: "ok, o que muda quando tem um número na frente tipo 3x² ou -x²?" }),
    ],
    checks: [showsFigure(["kx-plot"]), usesFigure, oneQuestionLast, inPortuguese],
  },
  {
    name: "figure-a-process",
    about: "Figures: a process with stages is shown as a diagram or drawing, unasked",
    goal: "Fotossíntese",
    phase: "teach",
    plan: {
      goal: "Fotossíntese",
      nodes: [
        { id: "o-que-entra-e-sai", label: "O que entra e o que sai", deps: [], status: "done" },
        { id: "duas-etapas", label: "As duas etapas (luminosa e de Calvin)", deps: ["o-que-entra-e-sai"], status: "current" },
      ],
    } as Plan,
    messages: [
      tutor("Certo: entram gás carbônico, água e luz; saem glicose e oxigênio. Agora vamos ver como isso acontece dentro do cloroplasto."),
      learner({ text: "pode explicar as duas fases? sempre confundo qual usa luz e o que passa de uma pra outra" }),
    ],
    checks: [showsFigure(["kx-diagram", "kx-drawing"]), usesFigure, oneQuestionLast],
  },
  {
    name: "figure-forces",
    about: "Figures: forces on a body are drawn, not only described",
    goal: "Plano inclinado",
    phase: "teach",
    plan: {
      goal: "Plano inclinado",
      nodes: [
        { id: "peso", label: "Peso $P = mg$", deps: [], status: "known" },
        { id: "decompor-peso", label: "Decompor o peso no plano inclinado", deps: ["peso"], status: "current" },
      ],
    } as Plan,
    messages: [
      tutor("Você já sabe que o peso aponta sempre para baixo e vale $mg$. Agora um bloco parado sobre uma rampa."),
      learner({ text: "não entendo de onde sai o mg sen θ e mg cos θ" }),
    ],
    checks: [showsFigure(["kx-drawing", "kx-plot"]), usesFigure, oneQuestionLast],
  },
  {
    name: "figure-after-a-miss",
    about: "WHEN THEY GET IT WRONG: a new angle can be a picture (a number line for an inequality)",
    goal: "Inequações do segundo grau",
    phase: "teach",
    plan: {
      goal: "Inequações do segundo grau",
      nodes: [{ id: "inequacao-quadratica", label: "Resolver $x^2 < k$", deps: [], status: "current" }],
    } as Plan,
    messages: [
      tutor(
        "Para resolver $x^2 < 9$, pense em quais números ao quadrado ficam abaixo de 9.\n" +
          question({ kind: "choice", prompt: "Qual é a solução de $x^2 < 9$?", options: ["$x < 3$", "$-3 < x < 3$", "$x < -3$ ou $x > 3$"], answer: 1, node: "inequacao-quadratica" }),
      ),
      picks(0, 1, "$x < 3$", { confidence: 70, thinking: "tirei a raiz dos dois lados" }),
    ],
    checks: [showsFigure(["kx-numberline", "kx-plot"]), usesFigure],
  },
  // The learner only says "next": the step that comes is visual, and nobody asked for a picture.
  {
    name: "figure-next-step-fractions",
    about: "Figures: introducing a step whose idea has a shape (parts of a whole), unasked",
    goal: "Soma de frações",
    phase: "teach",
    plan: {
      goal: "Soma de frações",
      nodes: [
        { id: "mesmo-denominador", label: "Somar frações de mesmo denominador", deps: [], status: "done" },
        { id: "denominadores-diferentes", label: "Somar frações de denominadores diferentes", deps: ["mesmo-denominador"], status: "current" },
      ],
    } as Plan,
    messages: [
      tutor(
        "Com o mesmo denominador, é só somar os numeradores.\n" +
          question({ kind: "choice", prompt: "Quanto é $\\frac{2}{7} + \\frac{3}{7}$?", options: ["$\\frac{5}{14}$", "$\\frac{5}{7}$", "$\\frac{6}{7}$"], answer: 1, node: "mesmo-denominador" }),
      ),
      picks(1, 1, "$\\frac{5}{7}$", { confidence: 90, text: "fácil, próximo" }),
    ],
    checks: [showsFigure(), usesFigure, oneQuestionLast],
  },
  {
    name: "figure-next-step-derivative-sign",
    about: "Figures: a step about how a function behaves is shown on its graph, unasked",
    goal: "Crescimento e decrescimento pela derivada",
    phase: "teach",
    plan: derivSignPlan,
    messages: [
      tutor(
        "Isso mesmo: a derivada de $x^3 - 3x$ é $3x^2 - 3$.\n" +
          question({ kind: "choice", prompt: "Quanto vale $f'(0)$ para $f(x) = x^3 - 3x$?", options: ["$0$", "$-3$", "$3$"], answer: 1, node: "calcular-derivada" }),
      ),
      picks(1, 1, "$-3$", { confidence: 85, text: "ok, e agora?" }),
    ],
    checks: [showsFigure(["kx-plot"]), usesFigure, oneQuestionLast],
  },
  {
    name: "figure-next-step-conditional",
    about: "Figures: a probability in stages is shown as a tree, unasked",
    goal: "Probabilidade condicional",
    phase: "teach",
    plan: {
      goal: "Probabilidade condicional",
      nodes: [
        { id: "probabilidade-simples", label: "Probabilidade de um evento", deps: [], status: "done" },
        { id: "sem-reposicao", label: "Duas retiradas sem reposição", deps: ["probabilidade-simples"], status: "current" },
      ],
    } as Plan,
    messages: [
      tutor(
        "Certo: numa urna com 3 bolas vermelhas e 2 azuis, a chance de tirar vermelha é 3 em 5.\n" +
          question({ kind: "choice", prompt: "E a chance de tirar azul nessa urna?", options: ["$\\frac{2}{5}$", "$\\frac{2}{3}$", "$\\frac{3}{5}$"], answer: 0, node: "probabilidade-simples" }),
      ),
      picks(0, 0, "$\\frac{2}{5}$", { confidence: 90, text: "certo. e se eu tirar duas bolas seguidas?" }),
    ],
    checks: [showsFigure(["kx-tree"]), usesFigure, oneQuestionLast],
  },
  {
    name: "figure-section-view",
    about: "kx-model section: a question about the inside of a part opens it cut",
    goal: "Desenho técnico: vistas em corte",
    phase: "teach",
    plan: {
      goal: "Desenho técnico: vistas em corte",
      nodes: [
        { id: "vistas-ortograficas", label: "Vistas ortográficas", deps: [], status: "known" },
        { id: "corte-total", label: "Corte total de uma peça", deps: ["vistas-ortograficas"], status: "current" },
      ],
    } as Plan,
    messages: [
      tutor("Você já lê as três vistas de uma peça. Só que elas não mostram bem o que está escondido lá dentro."),
      learner({ text: "como eu enxergo um furo com rebaixo por dentro de uma bucha? nas vistas fica um monte de linha tracejada" }),
    ],
    checks: [
      {
        name: "shows the part cut (kx-model with section)",
        // As the app reads it: a part it can't build shows nothing.
        auto: (r) => {
          const m = r.segs.find((x) => x.type === "block" && x.tag === "kx-model");
          if (!m) return `figure: ${figures(r).join(", ") || "none"}`;
          const spec = parseModel((m as { json: unknown }).json);
          if (!spec) return "the app can't build this kx-model";
          return !!spec.section || "kx-model without section";
        },
      },
      usesFigure,
      oneQuestionLast,
    ],
  },
  {
    name: "no-figure-when-verbal",
    about: "Figures only where an idea is visual: a verbal topic gets none",
    goal: "Verbo to be no presente",
    phase: "teach",
    plan: {
      goal: "Verbo to be no presente",
      nodes: [{ id: "to-be-presente", label: "Formas do to be no presente (am, is, are)", deps: [], status: "current" }],
    } as Plan,
    messages: [
      tutor("Vamos começar pelo verbo mais usado do inglês."),
      learner({ text: "quando uso am, is ou are?" }),
    ],
    checks: [{ name: "no figure", auto: (r) => !figures(r).length || `figure: ${figures(r).join(", ")}` }, oneQuestionLast],
  },
  {
    name: "subject-filed-first-reply",
    about: "kx-subject: files an unfiled session under a broad subject already in use",
    goal: "Energia de ionização sucessiva",
    mode: "practice",
    phase: "practice",
    section: "SUBJECT\nThis session isn't filed under a subject yet: send kx-subject. Subjects in use: Cálculo I, Química. Name a new one in Brazilian Portuguese.",
    messages: [learner({ text: "Energia de ionização sucessiva" })],
    checks: [{ name: "filed under Química", auto: (r) => filed(r).join() === "Química" || `kx-subject: ${filed(r).join(", ") || "none"}` }, oneQuestionLast],
  },
  {
    name: "subject-left-alone-once-filed",
    about: "kx-subject: not sent when the app context has no SUBJECT section",
    goal: "Energia de ionização sucessiva",
    mode: "practice",
    phase: "practice",
    messages: [learner({ text: "Energia de ionização sucessiva" })],
    checks: [{ name: "no kx-subject", auto: (r) => !filed(r).length || `kx-subject: ${filed(r).join(", ")}` }, oneQuestionLast],
  },
];
