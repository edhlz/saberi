// The daily nudge: once a day, from mid-morning, when ideas are due and the
// app isn't in front of the learner, a system notification says how many.
import { api } from "../ipc";
import { activity, isoDay, note, pref, reviewStats } from "../store";
import { t } from "../i18n";

export const [remindReviews, setRemindReviews] = pref("remind.reviews", true);

const FROM_HOUR = 9;
const LAST = "remind.last";
const EVERY = 20 * 60_000;

async function check() {
  const due = reviewStats()?.due ?? 0;
  const now = new Date();
  const today = isoDay(now);
  if (!remindReviews() || !due || now.getHours() < FROM_HOUR || document.hasFocus()) return;
  try {
    if (localStorage.getItem(LAST) === today) return;
    localStorage.setItem(LAST, today);
  } catch {
    return;
  }
  const streak = activity()?.streak ?? 0;
  const title = due === 1 ? t("1 ideia para revisar hoje") : t("{due} ideias para revisar hoje", { due });
  const body =
    streak > 1 ? t("Leva poucos minutos e mantém a sua sequência de {streak} dias.", { streak }) : t("Leva poucos minutos, e é revendo na hora certa que a ideia fica.");
  api.remind(title, body).catch(note("reminder"));
}

/** Starts checking; called once at startup. */
export function startReminders() {
  setTimeout(check, 60_000);
  setInterval(check, EVERY);
}
