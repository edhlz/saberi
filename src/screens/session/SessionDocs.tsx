// The documents a session studies, in its bar: with one, its title opens it; with more, a menu
// lists them to open or take out. Either way more can join from the library or a new import,
// up to MAX_SESSION_DOCS, and the tutor reads them all from the next turn on.
import { For, Show } from "solid-js";
import { Presence } from "../../lib/motion";
import type { Doc } from "../../lib/ipc";
import { MAX_SESSION_DOCS, docs as library, pickPdf } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { createPopover } from "../../components/Popover";
import { t } from "../../lib/i18n";

export function SessionDocs(props: {
  docs: Doc[];
  /** Documents the session had that are no longer in the library. */
  missing: number;
  onOpen(doc: Doc): void;
  onChange(ids: string[]): void;
}) {
  const pop = createPopover();
  const ids = () => props.docs.map((d) => d.id);
  const full = () => props.docs.length >= MAX_SESSION_DOCS;
  const others = () => library().filter((d) => !ids().includes(d.id)).slice(0, 8);

  return (
    <div class="export session-docs" ref={pop.ref}>
      <Show
        when={props.docs.length === 1}
        fallback={
          <button
            class="status-pill doc-pill"
            onClick={pop.toggle}
            aria-expanded={pop.open()}
            aria-haspopup="menu"
            title={props.docs.length ? t("Os materiais desta sessão") : t("Estudar a partir de um PDF")}
          >
            <Icon name="book" size={14} />
            <span>
              {props.docs.length
                ? t("{n} materiais", { n: props.docs.length })
                : props.missing
                  ? t("Material removido")
                  : t("Material")}
            </span>
          </button>
        }
      >
        <span class="doc-pill-pair">
          <button class="status-pill doc-pill" onClick={() => props.onOpen(props.docs[0])} title={t("Abrir {title}", { title: props.docs[0].title })}>
            <Icon name="book" size={14} />
            <span>{props.docs[0].title}</span>
          </button>
          <button class="status-pill doc-add" onClick={pop.toggle} aria-expanded={pop.open()} aria-haspopup="menu" title={t("Adicionar outro material")}>
            <Icon name="plus" size={13} />
          </button>
        </span>
      </Show>

      <Presence when={pop.open()}>
        <div class="menu docs-menu" role="menu">
          <Show when={props.docs.length > 1}>
            <h6>{t("Nesta sessão")}</h6>
            <For each={props.docs}>
              {(d) => (
                <div class="docs-row">
                  <button
                    role="menuitem"
                    onClick={() => {
                      pop.setOpen(false);
                      props.onOpen(d);
                    }}
                  >
                    <span class="menu-title">{d.title}</span>
                    <span class="mono">{t("{pages} p.", { pages: d.pages })}</span>
                  </button>
                  <button
                    class="icon-btn"
                    title={t("Tirar o material")}
                    aria-label={t("Tirar {title} da sessão", { title: d.title })}
                    onClick={() => props.onChange(ids().filter((x) => x !== d.id))}
                  >
                    <Icon name="x" size={13} />
                  </button>
                </div>
              )}
            </For>
          </Show>
          <Show when={props.missing}>
            <p class="docs-note">
              {props.missing === 1 ? t("Um PDF desta sessão foi apagado da biblioteca.") : t("{n} PDFs desta sessão foram apagados da biblioteca.", { n: props.missing })}
            </p>
          </Show>
          <Show
            when={!full()}
            fallback={<p class="docs-note">{t("Uma sessão estuda até {n} materiais. Tire um para pôr outro.", { n: MAX_SESSION_DOCS })}</p>}
          >
            <h6>{props.docs.length ? t("Adicionar") : t("Estudar a partir de")}</h6>
            <button
              role="menuitem"
              onClick={() => {
                pop.setOpen(false);
                pickPdf();
              }}
            >
              <span>
                <Icon name="plus" size={14} /> {t("Importar PDF…")}
              </span>
              <span class="mono">{t("ou solte na janela")}</span>
            </button>
            <For each={others()}>
              {(d) => (
                <button role="menuitem" onClick={() => props.onChange([...ids(), d.id])}>
                  <span class="menu-title">{d.title}</span>
                  <span class="mono">{t("{pages} p.", { pages: d.pages })}</span>
                </button>
              )}
            </For>
          </Show>
        </div>
      </Presence>
    </div>
  );
}
