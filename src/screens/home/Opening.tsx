// What the home screen opens with: the question, large, and under the prompt what there is to pick
// up again, the lesson left open or a mistake still to mend.
import { Show, type JSX } from "solid-js";
import type { Mistake, Session } from "../../lib/ipc";
import { ago, navigate } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { PenMark } from "../../components/PenMark";
import { PHASE_LABEL } from "../../components/Message";
import { ordered } from "../session/LessonMap";
import { practiseMistakes } from "../../blocks/misconception/Notebook";
import { t, tx } from "../../lib/i18n";

/** The word the question turns on, under the marca-texto: a dark copy of it is uncovered as the
 * yellow passes, so the letters turn to ink with it. */
export function Question(props: { practice: boolean }) {
  const word = () => (props.practice ? t("praticar") : t("entender"));
  return (
    <>
      <h1 class="ask" id="ask">
        {tx("O que você quer {word}?", {
          word: (
            <span class="hl" data-word={word()}>
              {word()}
            </span>
          ),
        })}
      </h1>
      <p class="lede">
        {props.practice
          ? t("Problemas variados, sem dizer qual método usar, com dicas só quando você travar.")
          : t("O tutor descobre até onde vai o seu entendimento e ensina a partir dali, um passo por vez.")}
      </p>
    </>
  );
}

function PickUp(props: { kicker: string; title: string; where?: string; action: string; onAction: () => void; mark?: JSX.Element }) {
  return (
    <section class="pickup">
      {props.mark}
      <div class="pickup-text">
        <h2>
          <small>{props.kicker}</small> {props.title}
        </h2>
        <Show when={props.where}>
          <p>{props.where}</p>
        </Show>
      </div>
      <button class="btn primary" onClick={() => props.onAction()}>
        {props.action}
        <Icon name="arrowRight" size={15} />
      </button>
    </section>
  );
}

/** The lesson left open, by the step it stopped at. */
export function Resume(props: { session: Session }) {
  const practice = () => props.session.mode === "practice";
  const step = () => (practice() || !props.session.plan ? undefined : ordered(props.session.plan).find((n) => n.status === "current"));
  return (
    <PickUp
      kicker={practice() ? t("Você estava praticando") : t("Você parou em")}
      title={step()?.label ?? props.session.title}
      where={[
        step() && step()!.label !== props.session.title ? props.session.title : null,
        props.session.subject,
        step() || practice() ? null : PHASE_LABEL[props.session.phase],
        ago(props.session.updated_at),
      ]
        .filter(Boolean)
        .join(" · ")}
      action={t("Continuar")}
      onAction={() => navigate({ name: "session", id: props.session.id })}
    />
  );
}

/** Every lesson finished, and a mistake still open in the notebook. */
export function Mend(props: { mistake: Mistake }) {
  return (
    <PickUp
      mark={<PenMark kind="brace" />}
      kicker={t("Falta acertar")}
      title={props.mistake.label}
      where={props.mistake.detail || undefined}
      action={t("Praticar esse erro")}
      onAction={() => practiseMistakes([props.mistake])}
    />
  );
}
