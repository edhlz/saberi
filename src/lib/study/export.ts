// A session as a Markdown file: the goal, the plan, the conversation as it
// read on screen and the ideas learned, to keep or to study from later.
import type { AssistantBody, GraphNode, Message, Session, UserBody } from "../ipc";
import { parseSegments } from "../tutor/protocol";
import { parseBlock } from "../../blocks";
import { ASKS } from "../../components/Message";
import { locale, t } from "../i18n";

const LETTERS = "abcdefghij";
const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" });

const quote = (s: string) =>
  s
    .trim()
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");

function tutor(text: string): string {
  const out: string[] = [];
  for (const seg of parseSegments(text)) {
    if (seg.type === "md" && seg.text.trim()) out.push(seg.text.trim());
    else if (seg.type === "block") {
      const b = parseBlock(seg.tag, seg.json);
      const md = b?.block.exportMd?.(b.data);
      if (md) out.push(md);
    }
    else if (seg.type === "question") {
      const q = seg.question;
      const opts = (q.options ?? []).map((o, i) => `- ${LETTERS[i]}) ${o}${q.answer === i ? " ✓" : ""}`);
      out.push(quote([`**Pergunta:** ${q.prompt}`, "", ...opts].join("\n")));
    }
  }
  return out.join("\n\n");
}

function learner(b: UserBody): string {
  const out: string[] = [];
  if (b.choice) {
    const verdict = b.choice.correct === true ? " (certo)" : b.choice.correct === false ? " (errado)" : "";
    out.push(t("Escolheu a alternativa {x}{verdict}.", { x: LETTERS[b.choice.index] ?? b.choice.index + 1, verdict }));
  }
  if (b.ask) out.push(`_${ASKS.find((a) => a.kind === b.ask)?.label ?? b.ask}_`);
  if (b.quote) out.push(t("Sobre o trecho:\n\n{quote}", { quote: quote(b.quote) }));
  if (b.text.trim()) out.push(b.text.trim());
  if (b.ink) out.push(b.inkTranscript ? t("Escrito à mão:\n\n{quote}", { quote: quote(b.inkTranscript) }) : t("_(resposta escrita à mão)_"));
  b.photos?.forEach((_, i) => {
    const said = b.photoTranscripts?.[i];
    out.push(said ? t("Foto do material:\n\n{quote}", { quote: quote(said) }) : t("_(foto do material)_"));
  });
  if (b.thinking?.trim()) out.push(t("_Pensando alto:_ {trim}", { trim: b.thinking.trim() }));
  return out.join("\n\n");
}

export function sessionMarkdown(s: Session, messages: Message[], ideas: GraphNode[]): string {
  // Two trailing spaces: a line break that Markdown keeps.
  const meta = [`**Objetivo:** ${s.goal}`];
  if (s.subject) meta.push(t("**Matéria:** {subject}", { subject: s.subject }));
  meta.push(t("**Começou em:** {format} · exportado do Saberi em {format2}", { format: date.format(s.created_at), format2: date.format(Date.now()) }));
  const lines = [`# ${s.title}`, "", meta.join("  \n"), ""];

  if (s.plan?.nodes.length) {
    lines.push("## Plano", "");
    for (const n of s.plan.nodes) {
      const mark = n.status === "done" || n.status === "known" ? "[x]" : "[ ]";
      lines.push(`- ${mark} ${n.label}${n.status === "current" ? t(" ← em andamento") : n.status === "known" ? t(" (já sabia)") : ""}`);
    }
    lines.push("");
  }

  lines.push("## Conversa", "");
  for (const m of messages) {
    if (m.role === "user") {
      const b = m.body as UserBody;
      if (b.hidden) continue;
      const said = learner(b);
      if (said) lines.push(t("**Você:**"), "", said, "");
    } else {
      const said = tutor((m.body as AssistantBody).text);
      if (said) lines.push(`**Tutor:**`, "", said, "");
    }
  }

  if (ideas.length) {
    lines.push("## Ideias aprendidas", "");
    for (const i of ideas) lines.push(`- **${i.label}:** ${i.statement}`);
    lines.push("");
  }
  return lines.join("\n");
}
