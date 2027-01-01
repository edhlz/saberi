// Imported PDFs: what each one is, how far it has been studied, and the way
// into a new session on it.
import { For, Show, createEffect, createMemo, createResource, createSignal, onMount } from "solid-js";
import { api, type Doc } from "../../lib/ipc";
import { docThumb, forgetDoc, forgetThumb, looksScanned, ocr, readScanned, setOcr, stopOcr } from "../../lib/pdf";
import { dateLong, docs, docsReady, importing, newGoal, pickPdf, refreshDocs, refreshLibrary, route, sessions, setGoalDocs } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { PdfViewer } from "./PdfViewer";
import { TopBar, homeCrumb } from "../../components/TopBar";
import { Skeleton } from "../../components/Skeleton";
import { t } from "../../lib/i18n";

export function LibraryView() {
  const [viewing, setViewing] = createSignal<Doc | null>(null);
  const [page, setPage] = createSignal(1);
  const [confirm, setConfirm] = createSignal<string | null>(null);
  const [renaming, setRenaming] = createSignal<string | null>(null);

  onMount(refreshDocs);

  // Opened from search on a page of a PDF: show it there, once; closed, it stays closed.
  let opened: unknown;
  createEffect(() => {
    const r = route();
    const d = r.name === "library" && r.doc ? docs().find((d) => d.id === r.doc) : undefined;
    if (!d || r.name !== "library" || opened === r) return;
    opened = r;
    setPage(r.page ?? 1);
    setViewing(d);
  });

  const sessionCount = createMemo(() => {
    const by = new Map<string, number>();
    for (const s of sessions()) for (const d of s.doc_ids) by.set(d, (by.get(d) ?? 0) + 1);
    return by;
  });

  function study(d: Doc) {
    setGoalDocs([d]);
    newGoal();
  }

  async function remove(d: Doc) {
    if (confirm() !== d.id) return setConfirm(d.id);
    setConfirm(null);
    forgetDoc(d.id);
    forgetThumb(d.id);
    await api.docDelete(d.id);
    refreshDocs();
    refreshLibrary();
  }

  /** Ends the renaming, once: taking the field away also blurs it, which must not save what Esc
   * gave up, nor save twice. `title` is null to leave the name as it was. */
  async function rename(d: Doc, title: string | null, back = false) {
    if (renaming() !== d.id) return;
    setRenaming(null);
    if (back) document.getElementById(`rename-${d.id}`)?.focus();
    const name = title?.trim();
    if (name && name !== d.title) {
      await api.docRename(d.id, name);
      refreshDocs();
    }
  }

  return (
    <div class="screen library">
      <TopBar crumbs={[homeCrumb, { label: t("Biblioteca") }]} />
      <div class="scroll">
        <div class="library-inner">
          <header class="page-head">
            <div>
              <h1 class="page-title">
                {t("Biblioteca")}
              </h1>
              <p>{t("Livros, apostilas e anotações em PDF. O tutor ensina a partir deles e cita as páginas.")}</p>
            </div>
            <button class="btn primary" onClick={pickPdf} disabled={!!importing() && !importing()!.error}>
              <Icon name="plus" size={15} />
              {t("Importar PDF")}
            </button>
          </header>

          <Show when={docsReady()} fallback={<Skeleton class="skel-card" label={t("Carregando a biblioteca…")} lines={[24, 100, 100, 70]} />}>
          <Show
            when={docs().length}
            fallback={
              <button class="drop-empty" onClick={pickPdf}>
                {/* Three blank pages, fanned: what the shelf will hold. */}
                <span class="drop-pages" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <b class="pointer-only">{t("Solte um PDF em qualquer lugar da janela")}</b>
                <span class="pointer-only">{t("ou clique para escolher um arquivo. O texto é lido e indexado neste computador.")}</span>
              </button>
            }
          >
            <ul class="doc-list">
              <For each={docs()}>
                {(d) => (
                  <li class="doc">
                    <button class="doc-cover" onClick={() => setViewing(d)} title={t("Ver o PDF")}>
                      <DocCover id={d.id} />
                    </button>
                    <div class="doc-main">
                      <Show
                        when={renaming() === d.id}
                        fallback={
                          <button class="doc-title" onClick={() => setViewing(d)} title={t("Ver o PDF")}>
                            {d.title}
                          </button>
                        }
                      >
                        <input
                          class="doc-rename"
                          value={d.title}
                          aria-label={t("Nome do PDF")}
                          ref={(el) => requestAnimationFrame(() => el.select())}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.isComposing) {
                              // Or the same Enter would press the pencil the focus goes back to.
                              e.preventDefault();
                              rename(d, e.currentTarget.value, true);
                            }
                            else if (e.key === "Escape") rename(d, null, true);
                          }}
                          onBlur={(e) => rename(d, e.currentTarget.value)}
                        />
                      </Show>
                      <span class="doc-meta">
                        {d.pages} {d.pages === 1 ? t("página") : t("páginas")}
                        <Show when={d.outline.length}>{" "}{t("· {length} capítulos no sumário", { length: d.outline.filter((o) => o.depth === 0).length })}</Show>
                        {" · "}{t("importado em {date}", { date: dateLong(d.created_at) })}
                        <Show when={sessionCount().get(d.id)}>
                          {(n) => ` · ${n()} ${n() === 1 ? t("sessão") : t("sessões")}`}
                        </Show>
                      </span>
                      <Show
                        when={ocr()?.doc === d.id && ocr()}
                        fallback={
                          <Show when={looksScanned(d)}>
                            <span class="doc-warn">
                              <i class="dot now" />
                              {t("Parece um PDF escaneado: as páginas são imagens, sem texto para o tutor ler.")}
                              <button class="link" disabled={!!ocr() && !ocr()!.error} onClick={() => readScanned(d).then(refreshDocs)}>
                                {t("Ler as páginas com o modelo de visão")}
                              </button>
                            </span>
                          </Show>
                        }
                      >
                        {(o) => (
                          <span class="doc-ocr" classList={{ failed: !!o().error }}>
                            <Show
                              when={o().error}
                              fallback={
                                <>
                                  <span class="doc-ocr-bar" aria-hidden="true">
                                    <i style={{ width: `${(o().done / Math.max(1, o().of)) * 100}%` }} />
                                  </span>
                                  {t("Lendo as páginas: {done} de {of}", { done: o().done, of: o().of })}
                                  <button class="link" onClick={stopOcr}>
                                    {t("Parar")}
                                  </button>
                                </>
                              }
                            >
                              {(err) => (
                                <>
                                  {t("Parou na página {done} de {of}: {err}", { done: o().done, of: o().of, err: err() })}
                                  <button class="link" onClick={() => (setOcr(null), readScanned(d).then(refreshDocs))}>
                                    {t("Continuar")}
                                  </button>
                                </>
                              )}
                            </Show>
                          </span>
                        )}
                      </Show>
                    </div>
                    <div class="doc-actions">
                      <button class="btn" onClick={() => study(d)}>
                        {t("Estudar")}
                        <Icon name="arrowRight" size={14} />
                      </button>
                      <button
                        class="icon-btn"
                        id={`rename-${d.id}`}
                        title={t("Renomear")}
                        aria-label={t("Renomear {title}", { title: d.title })}
                        // With the field already open, pressing it again leaves it open.
                        onMouseDown={(e) => renaming() === d.id && e.preventDefault()}
                        onClick={() => setRenaming(d.id)}
                      >
                        <Icon name="pen" size={15} />
                      </button>
                      <button
                        class="icon-btn"
                        classList={{ danger: confirm() === d.id }}
                        title={confirm() === d.id ? t("Clique de novo para apagar") : t("Apagar da biblioteca")}
                        aria-label={t("Apagar {title}", { title: d.title })}
                        onClick={() => remove(d)}
                        onBlur={() => confirm() === d.id && setConfirm(null)}
                      >
                        <Show when={confirm() === d.id} fallback={<Icon name="trash" size={15} />}>
                          <span class="confirm-text">{t("Apagar?")}</span>
                        </Show>
                      </button>
                    </div>
                  </li>
                )}
              </For>
            </ul>
            <p class="library-note">{t("As sessões de um documento apagado continuam no histórico, mas sem acesso às páginas.")}</p>
          </Show>
          </Show>
        </div>
      </div>
      <Show when={viewing()}>{(d) => <PdfViewer doc={d()} page={page()} onClose={() => (setViewing(null), setPage(1))} />}</Show>
    </div>
  );
}

/** A document's first page as its cover; the plain "PDF" tag until it's drawn, or if it can't be. */
function DocCover(props: { id: string }) {
  const [src] = createResource(() => props.id, (id) => docThumb(id));
  return (
    <Show when={src()} fallback={<span>{t("PDF")}</span>}>
      {(url) => <img class="doc-thumb" src={url()} alt="" />}
    </Show>
  );
}
