// The first visit: two short questions in place of the home screen's prompt.
// What the learner studies for, then (optionally) a sentence about it, which
// becomes the tutor's "about you".
import { For, Show, createSignal } from "solid-js";
import { api, tutorPrefs, type TutorArea } from "../../lib/ipc";
import { ABOUT_MAX } from "../../lib/tutor/protocol";
import { AREAS, areaOf } from "../../lib/study/onboarding";
import { reloadSettings, settings } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { t } from "../../lib/i18n";

async function save(area: TutorArea, more: string) {
  const s = settings();
  if (!s) return;
  const t = tutorPrefs(s);
  const opening = areaOf(area)?.about ?? "";
  // What they had already written stays; the area's sentence goes in front.
  const about = [opening, more.trim(), t.about.trim()].filter(Boolean).join(" ").slice(0, ABOUT_MAX);
  await api.settingsSave({ ...s, tutor: { ...t, area, about } });
  await reloadSettings();
}

export function Welcome() {
  const [area, setArea] = createSignal<TutorArea>("");
  const [more, setMore] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  let box: HTMLTextAreaElement | undefined;

  const chosen = () => areaOf(area());

  async function finish(skip = false) {
    if (saving()) return;
    setSaving(true);
    try {
      await save(skip ? "livre" : area(), skip ? "" : more());
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="welcome">
      <Show
        when={chosen()}
        fallback={
          <>
            <h1>{t("Boas-vindas ao Saberi")}</h1>
            <p class="lede">{t("Para o tutor acertar nos exemplos e no ritmo: você está estudando para quê?")}</p>
            <div class="welcome-areas" role="radiogroup" aria-label={t("Para o que você estuda")}>
              <For each={AREAS}>
                {(a) => (
                  <button
                    role="radio"
                    aria-checked={area() === a.id}
                    class="welcome-area"
                    onClick={() => {
                      setArea(a.id);
                      requestAnimationFrame(() => box?.focus());
                    }}
                  >
                    <i class="tile">
                      <Icon name={a.icon} size={15} />
                    </i>
                    <span>
                      <b>{a.label}</b>
                      <span>{a.blurb}</span>
                    </span>
                  </button>
                )}
              </For>
            </div>
            <button class="link welcome-skip" onClick={() => finish(true)}>
              {t("Pular")}
            </button>
          </>
        }
      >
        {(a) => (
          <>
            <h1>{a().label}</h1>
            <p class="lede">{t("Conte em uma frase o que você estuda e onde tem mais dificuldade. O tutor lê isso antes de cada aula.")}</p>
            <div class="welcome-more">
              <textarea
                ref={box}
                rows="3"
                maxLength={ABOUT_MAX}
                placeholder={a().example}
                value={more()}
                onInput={(e) => setMore(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                    e.preventDefault();
                    finish();
                  }
                }}
              />
              <div class="welcome-bar">
                <button class="btn ghost" onClick={() => setArea("")}>
                  <Icon name="chevronLeft" size={14} />
                  {t("Voltar")}
                </button>
                <span class="grow" />
                <button class="btn" onClick={() => (setMore(""), finish())} disabled={saving()}>
                  {t("Agora não")}
                </button>
                <button class="btn primary" onClick={() => finish()} disabled={saving() || !more().trim()}>
                  {t("Começar")}
                  <Icon name="arrowRight" size={14} />
                </button>
              </div>
            </div>
            <p class="welcome-note">{t("Dá para mudar depois em Configurações › Tutor.")}</p>
          </>
        )}
      </Show>
    </div>
  );
}
