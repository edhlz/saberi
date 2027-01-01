// The subject a session is filed under (kx-subject): the tutor names it once, when it knows what
// the session is about, so mock exams, the graph and the sessions list can go by subject. It only
// fills an empty one: a subject the learner chose, or took away, stays as they left it.
import { defineBlock } from "../types";
import { api } from "../../lib/ipc";
import { fileable, subjects } from "../../lib/study/subjects";
import { subjectName } from "../../lib/study/subjectNames";
import { UI_LANG_NAME } from "../../lib/tutor/prompts";
import { Icon } from "../../components/Icon";
import { lang, t } from "../../lib/i18n";

export const subject = defineBlock({
  tag: "kx-subject",

  parse: (json) => subjectName((json as { name?: unknown } | null)?.name, subjects(), lang),

  render: (name) => (
    <div class="chip">
      <Icon name="book" size={14} />{" "}{t("Matéria: {name}", { name })}
    </div>
  ),

  async apply(name, { session }) {
    if (!fileable(session)) return;
    await api.sessionSetSubject(session.id, name);
    session.subject = name;
  },

  async context({ session }) {
    if (!fileable(session)) return "";
    return `SUBJECT\nThis session isn't filed under a subject yet: send kx-subject. Subjects in use: ${subjects().slice(0, 30).join(", ") || "none"}. Name a new one in ${UI_LANG_NAME[lang]}, the language of the app, even when the lesson is in another.`;
  },

  prompt: `\`\`\`kx-subject
{"name":"Chemistry"}
\`\`\`
Files the session under a school or university subject, for the learner's mock exams. Send it once, before any kx-question, only while the app context has a SUBJECT section, as soon as it is clear what they study. A subject is what a timetable would show: broad and short (Chemistry, Calculus I, History), never the topic of the lesson. Use one already in use whenever it fits, spelled the same way. Don't mention it.`,
});
