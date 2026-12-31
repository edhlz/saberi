// PDF reading with pdf.js, loaded on first use so it never weighs on startup.
// Import extracts the text page by page (with paragraph breaks recovered from
// line spacing) plus the outline; the backend chunks and indexes it.
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import { createSignal } from "solid-js";
import { api, type Doc, type OutlineItem } from "./ipc";

type PdfJs = typeof import("pdfjs-dist");
let lib: Promise<PdfJs> | null = null;

function pdfjs(): Promise<PdfJs> {
  return (lib ??= Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]).then(([m, w]) => {
    m.GlobalWorkerOptions.workerSrc = w.default;
    return m;
  }));
}

/** Loading tasks own the worker side of a document; destroying one frees it. */
const tasks = new WeakMap<PDFDocumentProxy, { destroy(): Promise<void> }>();

async function openPdf(data: Uint8Array): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  const task = m.getDocument({
    data,
    cMapUrl: `${import.meta.env.BASE_URL}pdfjs/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
    wasmUrl: `${import.meta.env.BASE_URL}pdfjs/wasm/`,
  });
  const pdf = await task.promise;
  tasks.set(pdf, task);
  return pdf;
}

function closePdf(pdf: PDFDocumentProxy) {
  tasks.get(pdf)?.destroy().catch(() => {});
}

/** Open documents, by id, with how many are using each. An open one holds the whole file, its
 * parsed pages and a worker, so it closes once nobody has used it for a while. */
interface Open {
  pdf: Promise<PDFDocumentProxy>;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
}
const cache = new Map<string, Open>();
/** Long enough to close a page and open the next citation without reading the file again. */
const KEEP_OPEN = 60_000;

/** Opens a document, or joins the one already open. Each call is paired with a releaseDoc. */
export function loadDoc(id: string): Promise<PDFDocumentProxy> {
  let o = cache.get(id);
  if (!o) {
    const fresh: Open = { pdf: api.docFile(id).then((buf) => openPdf(new Uint8Array(buf))), users: 0 };
    fresh.pdf.catch(() => cache.get(id) === fresh && cache.delete(id));
    cache.set(id, (o = fresh));
  }
  clearTimeout(o.timer);
  o.users++;
  return o.pdf;
}
export function releaseDoc(id: string) {
  const o = cache.get(id);
  if (!o || --o.users > 0) return;
  clearTimeout(o.timer);
  o.timer = setTimeout(() => cache.get(id) === o && forgetDoc(id), KEEP_OPEN);
}
export function forgetDoc(id: string) {
  const o = cache.get(id);
  if (!o) return;
  clearTimeout(o.timer);
  cache.delete(id);
  o.pdf.then(closePdf).catch(() => {});
}

/** A document's first page as a small picture, for its cover in the library. Made once per run,
 * one at a time (each reads the whole file), and the document is closed again after. */
const thumbs = new Map<string, Promise<string | null>>();
let thumbQueue: Promise<unknown> = Promise.resolve();
export function docThumb(id: string, width = 120): Promise<string | null> {
  let p = thumbs.get(id);
  if (!p) {
    p = thumbQueue.then(async () => {
      try {
        const pdf = await openPdf(new Uint8Array(await api.docFile(id)));
        try {
          const page = await pdf.getPage(1);
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: (width * 2) / base.width });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(vp.width);
          canvas.height = Math.round(vp.height);
          await page.render({ canvas, viewport: vp }).promise;
          page.cleanup();
          return canvas.toDataURL("image/webp", 0.8);
        } finally {
          closePdf(pdf);
        }
      } catch {
        return null;
      }
    });
    thumbQueue = p;
    thumbs.set(id, p);
  }
  return p;
}
export const forgetThumb = (id: string) => thumbs.delete(id);

/** One page's text: lines joined, paragraphs split on wide vertical gaps, hyphenation undone. */
async function pageText(pdf: PDFDocumentProxy, n: number): Promise<string> {
  const page = await pdf.getPage(n);
  const content = await page.getTextContent();
  page.cleanup();
  let out = "";
  let lastY: number | null = null;
  let lineH = 0;
  for (const raw of content.items) {
    const it = raw as TextItem;
    if (typeof it.str !== "string") continue;
    const y = it.transform[5];
    const h = it.height || Math.abs(it.transform[3]) || lineH;
    if (lastY !== null && it.str.trim()) {
      const gap = Math.abs(lastY - y);
      if (gap > Math.max(lineH, h) * 1.7) out += "\n\n";
      else if (gap > Math.max(lineH, h) * 0.5 && !out.endsWith("\n")) out += "\n";
    }
    out += it.str;
    if (it.hasEOL) out += "\n";
    if (it.str.trim()) {
      lastY = y;
      lineH = h || lineH;
    }
  }
  return out
    .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2") // hyphenated line breaks
    .replace(/[ \t]*\n(?!\n)[ \t]*/g, " ") // single breaks inside a paragraph
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function outline(pdf: PDFDocumentProxy): Promise<OutlineItem[]> {
  const items = await pdf.getOutline().catch(() => null);
  if (!items) return [];
  const out: OutlineItem[] = [];
  const walk = async (list: typeof items, depth: number) => {
    for (const it of list) {
      if (out.length >= 400) return;
      let page = 0;
      try {
        const dest = typeof it.dest === "string" ? await pdf.getDestination(it.dest) : it.dest;
        const ref = dest?.[0];
        if (ref && typeof ref === "object") page = (await pdf.getPageIndex(ref)) + 1;
        else if (Number.isInteger(ref)) page = (ref as number) + 1;
      } catch {}
      const title = it.title.replace(/\s+/g, " ").trim();
      if (title && page) out.push({ title, page, depth });
      if (it.items?.length && depth < 3) await walk(it.items, depth + 1);
    }
  };
  await walk(items, 0);
  return out;
}

export interface ImportProgress {
  name: string;
  page: number;
  pages: number;
}

/** A PDF whose pages carry almost no text is a scan: it needs OCR to be read. */
export const looksScanned = (d: Doc) => d.pages > 0 && d.chars / d.pages < 40;

/** Reads, extracts and stores a PDF. Reports progress per page. */
export async function importPdf(file: File, onProgress: (p: ImportProgress) => void): Promise<Doc> {
  // pdf.js takes ownership of the buffer it is given. The file is read again to store it, once
  // the document is closed, rather than keeping a second copy all along.
  const pdf = await openPdf(new Uint8Array(await file.arrayBuffer()));
  let read: Parameters<typeof api.docCreate>[0];
  try {
    const n = pdf.numPages;
    const pages: string[] = [];
    for (let i = 1; i <= n; i++) {
      pages.push(await pageText(pdf, i));
      if (i === 1 || i % 4 === 0 || i === n) onProgress({ name: file.name, page: i, pages: n });
    }
    const meta = await pdf.getMetadata().catch(() => null);
    const metaTitle = String((meta?.info as Record<string, unknown> | undefined)?.Title ?? "").trim();
    const fileTitle = file.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim();
    // Many PDFs carry junk titles like "Microsoft Word - doc1.docx".
    const title = metaTitle.length > 3 && !/\.(docx?|tex|indd|pdf)$|^untitled|^microsoft/i.test(metaTitle) ? metaTitle : fileTitle;
    read = { title, file_name: file.name, pages, outline: await outline(pdf) };
  } finally {
    closePdf(pdf);
  }
  const doc = await api.docCreate(read);
  // Without its file the document can't be opened: it goes, rather than stay half there.
  try {
    await api.docFilePut(doc.id, new Uint8Array(await file.arrayBuffer()));
  } catch (e) {
    await api.docDelete(doc.id).catch((e) => console.warn("removing a half-imported document", e));
    throw e;
  }
  return doc;
}

// ---------- reading scanned pages (OCR) ----------

/** A page with less text than this was a picture: it's read from its image. */
const SCANNED_PAGE = 40;
/** The width a page is drawn at for reading: small print stays legible. */
const OCR_WIDTH = 1500;

export interface OcrState {
  doc: string;
  /** Pages read so far, of the pages to read. */
  done: number;
  of: number;
  error?: string;
}
/** The scanned document being read now; one at a time, and it goes on while you move around. */
export const [ocr, setOcr] = createSignal<OcrState | null>(null);
let ocrStop = false;
export const stopOcr = () => (ocrStop = true);

/** Reads each scanned page of a document from its image with the vision model, then indexes the
 * text for search. Pages that already have text are left alone, so stopping and starting again
 * picks up where it was. */
export async function readScanned(d: Doc): Promise<void> {
  if (ocr() && !ocr()!.error) return;
  const { readPicture, shrink } = await import("./tutor/vision");
  ocrStop = false;
  const stored = await api.docPages(d.id, 1, d.pages);
  const todo = stored.filter((p) => p.text.trim().length < SCANNED_PAGE).map((p) => p.page_start);
  setOcr({ doc: d.id, done: 0, of: todo.length });
  try {
    const pdf = await loadDoc(d.id);
    for (const [i, n] of todo.entries()) {
      if (ocrStop) break;
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: OCR_WIDTH / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      await page.render({ canvas, viewport: vp }).promise;
      page.cleanup();
      const text = await readPicture(await shrink(canvas, OCR_WIDTH), "page");
      await api.docPageSet(d.id, n, text);
      setOcr({ doc: d.id, done: i + 1, of: todo.length });
    }
    await api.docReindex(d.id);
    setOcr(null);
  } catch (e) {
    // What was read is kept and searchable; the rest waits for another go.
    await api.docReindex(d.id).catch((e) => console.warn("reindexing a document", e));
    setOcr({ ...ocr()!, error: e instanceof Error ? e.message : String(e) });
  } finally {
    releaseDoc(d.id);
  }
}
