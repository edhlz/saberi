// Shows one page of an imported PDF, opened from a citation like "(p. 42)".
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Show, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import type { Doc } from "../../lib/ipc";
import { loadDoc, releaseDoc } from "../../lib/pdf";
import { Icon } from "../../components/Icon";
import { Mic } from "../../components/Mic";
import { t } from "../../lib/i18n";

const ZOOMS = [0.75, 1, 1.25, 1.5, 2, 2.5];

export function PdfViewer(props: {
  doc: Doc;
  page: number;
  onClose(): void;
  /** Shows a box to ask the tutor about the open page (only inside a session). */
  onAsk?: (page: number, question: string) => void;
  /** The tutor is answering: questions wait. */
  askBusy?: boolean;
}) {
  const [pdf, setPdf] = createSignal<PDFDocumentProxy | null>(null);
  const [page, setPage] = createSignal(props.page);
  const [zoom, setZoom] = createSignal(1);
  const [error, setError] = createSignal<string | null>(null);
  const [draft, setDraft] = createSignal(String(props.page));
  const [question, setQuestion] = createSignal("");
  let askBox: HTMLTextAreaElement | undefined;
  let canvas!: HTMLCanvasElement;
  let stage!: HTMLDivElement;
  let task: RenderTask | null = null;

  const total = () => pdf()?.numPages ?? props.doc.pages;
  const go = (n: number) => setPage(Math.min(total(), Math.max(1, n)));

  onMount(() => {
    const id = props.doc.id;
    onCleanup(() => releaseDoc(id));
    loadDoc(id)
      .then(setPdf)
      .catch((e) => setError(String(e?.message ?? e)));
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea")) return;
      if (e.key === "Escape") props.onClose();
      else if (e.key === "ArrowRight" || e.key === "PageDown") go(page() + 1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") go(page() - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    onCleanup(() => {
      window.removeEventListener("keydown", key);
      task?.cancel();
    });
  });

  function ask() {
    const q = question().trim();
    if (!q || props.askBusy) return;
    props.onAsk?.(page(), q);
    setQuestion("");
  }

  // A new citation while open jumps to its page.
  createEffect(on(() => props.page, go, { defer: true }));
  createEffect(() => setDraft(String(page())));

  createEffect(async () => {
    const doc = pdf();
    const n = page();
    const z = zoom();
    if (!doc) return;
    task?.cancel();
    const p = await doc.getPage(n);
    // Fit the page width to the stage, then apply the zoom step.
    const base = p.getViewport({ scale: 1 });
    const fit = Math.max(0.2, (stage.clientWidth - 48) / base.width);
    const viewport = p.getViewport({ scale: fit * z });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const off = document.createElement("canvas");
    off.width = Math.floor(viewport.width * dpr);
    off.height = Math.floor(viewport.height * dpr);
    task = p.render({ canvas: off, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
    try {
      await task.promise;
    } catch {
      return; // superseded by a newer render
    }
    // Swap in the finished frame at once, so paging never flashes blank.
    canvas.width = off.width;
    canvas.height = off.height;
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    canvas.getContext("2d")!.drawImage(off, 0, 0);
    stage.scrollTop = 0;
  });

  return (
    <Portal>
      <div class="pv-overlay" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
        <div class="pv" role="dialog" aria-label={t("{title}, página {page}", { title: props.doc.title, page: page() })}>
          <header class="pv-head">
            <Icon name="book" size={16} />
            <span class="pv-title" title={props.doc.title}>
              {props.doc.title}
            </span>
            <span class="grow" />
            <div class="pv-nav">
              <button class="icon-btn" title={t("Página anterior (←)")} disabled={page() <= 1} onClick={() => go(page() - 1)}>
                <Icon name="chevronLeft" size={16} />
              </button>
              <label class="pv-page">
                <input
                  value={draft()}
                  inputmode="numeric"
                  aria-label={t("Página")}
                  onInput={(e) => setDraft(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === "Enter" && go(parseInt(draft()) || page())}
                  onBlur={() => setDraft(String(page()))}
                />
                <span>{t("de {total}", { total: total() })}</span>
              </label>
              <button class="icon-btn" title={t("Próxima página (→)")} disabled={page() >= total()} onClick={() => go(page() + 1)}>
                <Icon name="chevronRight" size={16} />
              </button>
            </div>
            <span class="sep" />
            <button class="icon-btn" title={t("Diminuir")} disabled={zoom() <= ZOOMS[0]} onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom()) - 1])}>
              <Icon name="minus" size={15} />
            </button>
            <span class="pv-zoom">{Math.round(zoom() * 100)}%</span>
            <button
              class="icon-btn"
              title={t("Aumentar")}
              disabled={zoom() >= ZOOMS[ZOOMS.length - 1]}
              onClick={() => setZoom(ZOOMS[ZOOMS.indexOf(zoom()) + 1])}
            >
              <Icon name="plus" size={15} />
            </button>
            <button class="icon-btn" title={t("Fechar (Esc)")} aria-label={t("Fechar")} onClick={props.onClose}>
              <Icon name="x" size={16} />
            </button>
          </header>
          <div class="pv-stage" ref={stage}>
            <Show when={!error()} fallback={<p class="pv-error">{error()}</p>}>
              <Show when={pdf()} fallback={<div class="pv-skel" role="status" aria-label={t("Abrindo o PDF…")} />}>
                <canvas ref={canvas} class="pv-canvas" />
              </Show>
            </Show>
          </div>
          <Show when={props.onAsk}>
            <div class="pv-ask">
              <textarea
                ref={askBox}
                rows="1"
                value={question()}
                placeholder={props.askBusy ? t("O tutor está respondendo. Espere ele terminar para perguntar.") : t("Perguntar ao tutor sobre a página {page}…", { page: page() })}
                aria-label={t("Perguntar sobre a página {page}", { page: page() })}
                onInput={(e) => setQuestion(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") e.currentTarget.blur();
                  else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                    e.preventDefault();
                    ask();
                  }
                }}
              />
              <Mic target={() => askBox} hint={props.doc.title} />
              <button class="btn raised send" disabled={!question().trim() || props.askBusy} onClick={ask} title={t("Perguntar (Enter; Shift+Enter quebra a linha)")}>
                <Icon name="send" />
              </button>
            </div>
          </Show>
        </div>
      </div>
    </Portal>
  );
}
