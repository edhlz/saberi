// The subjects sessions are filed under. The tutor files each new one (blocks/subject); the
// learner can change it in the session's menu, and theirs always wins. The ones from before are
// sorted in one go, from the mock exam.
import { api, llmComplete, type Session } from "../ipc";
import { graph, note, pref, refreshLibrary, sessions } from "../store";
import { reviewModel } from "./review";
import { UI_LANG_NAME } from "../tutor/prompts";
import { lang, locale, t } from "../i18n";
import { parseSorted } from "./subjectNames";

/** Every subject in use, most used first. */
export const subjects = () => {
  const count = new Map<string, number>();
  for (const s of sessions()) if (s.subject) count.set(s.subject, (count.get(s.subject) ?? 0) + 1);
  return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)! || a.localeCompare(b, locale));
};

/** Sessions the learner took out of a subject by hand: they stay out. */
const [keptOut, setKeptOut] = pref<string[]>("subject.keptOut", []);

/** Files a session where the learner says, or under none. */
export async function fileByHand(id: string, subject: string | null) {
  await api.sessionSetSubject(id, subject);
  setKeptOut([...keptOut().filter((x) => x !== id), ...(subject ? [] : [id])]);
}

/** Whether the app may pick this session's subject. */
export const fileable = (s: Session) => !s.subject && !keptOut().includes(s.id);

const SORT = `You file a student's study sessions under school or university subjects, to group them for mock exams.
For each session, name the subject a timetable would show: broad and short (Chemistry, Calculus I, History), never the topic of one lesson. Use a subject already in use whenever it fits, spelled the same way. Sessions of the same field share one subject.
Write new subjects in {lang}, even for sessions in another language. Reply with one line per session and nothing else: "N: Subject". Write "N: ?" when what is given doesn't tell.`;

/** Files every session still without a subject, in one call. Returns how many it filed. */
export async function sortSessions(): Promise<number> {
  const m = reviewModel();
  if (!m) throw new Error(t("Escolha um modelo professor em Configurações."));
  const loose = sessions().filter(fileable).slice(0, 80);
  if (!loose.length) return 0;
  const items = loose.map((s, i) => {
    const ideas = graph().nodes.filter((n) => n.session_id === s.id).slice(0, 6).map((n) => n.label);
    const goal = s.goal !== s.title ? `\n   goal: ${s.goal.slice(0, 300)}` : "";
    return `${i + 1}. ${s.title}${goal}${ideas.length ? `\n   learned: ${ideas.join("; ")}` : ""}`;
  });
  const known = subjects();
  const r = await llmComplete({
    provider_id: m.provider_id,
    model: m.model,
    system: SORT.replace("{lang}", UI_LANG_NAME[lang]),
    messages: [{ role: "user", content: [{ type: "text", text: `Subjects in use: ${known.join(", ") || "none"}\n\nSessions:\n${items.join("\n")}` }] }],
    // Models that reason first spend part of it before the lines.
    max_tokens: 30 * loose.length + 2000,
  });
  api.usageAdd(null, m.model, r.usage).catch(note("usage"));
  const sorted = parseSorted(r.text, loose.length, known, lang);
  for (const [n, subject] of sorted) await api.sessionSetSubject(loose[n - 1].id, subject);
  if (sorted.size) await refreshLibrary({ ideas: false });
  return sorted.size;
}
