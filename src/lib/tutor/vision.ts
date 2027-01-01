// Reading pictures: a photo the learner attached (a notebook page, a list of exercises) and the
// pages of a scanned PDF. The vision model reads them when one is set up apart; otherwise the
// tutor's own model does. Each picture is read once and the text kept, so later turns and the
// document search work from text.
import { api, llmComplete, type ModelRef } from "../ipc";
import { buildPrompt } from "./prompts";
import { note, settings } from "../store";
import { t } from "../i18n";

/** Photos one message may carry. */
export const MAX_PHOTOS = 4;
/** The longest side a photo is sent at: enough for handwriting, a fraction of a phone's pixels. */
const PHOTO_SIDE = 1600;

/** The model that reads pictures: the vision model when one is chosen, else the tutor's. */
export function visionModel(): ModelRef | null {
  const s = settings();
  if (s?.vision.model) return s.vision;
  return s?.teacher.model ? s.teacher : null;
}

const imageFile = (f: File) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name);
export const imageFiles = (files: File[]) => files.filter(imageFile);

/** A file decoded as an image. Through <img>: createImageBitmap isn't everywhere (older WebKitGTK). */
export function decode(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => (URL.revokeObjectURL(url), resolve(img));
    img.onerror = () => (URL.revokeObjectURL(url), reject(new Error(t("A imagem não pôde ser lida."))));
    img.src = url;
  });
}

/** A picture as a JPEG data URL, its longest side at most `side`. */
export async function shrink(src: Blob | HTMLCanvasElement, side = PHOTO_SIDE): Promise<string> {
  const img = src instanceof HTMLCanvasElement ? src : await decode(src);
  const bitmap = { width: img instanceof HTMLImageElement ? img.naturalWidth : img.width, height: img instanceof HTMLImageElement ? img.naturalHeight : img.height };
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  // Transparent PNGs (screenshots of a page) on white, as on paper.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Photos from files the learner picked, pasted or dropped; those that can't be read are skipped. */
export async function photosFrom(files: File[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of imageFiles(files).slice(0, MAX_PHOTOS)) {
    try {
      out.push(await shrink(f));
    } catch (e) {
      console.warn("photo", f.name, e);
    }
  }
  return out;
}

/** Opens the system picker for photos. */
export function pickPhotos(onPicked: (photos: string[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  // In the page while the picker is open: WebKitGTK doesn't report a detached input's files.
  input.hidden = true;
  document.body.append(input);
  input.oncancel = () => input.remove();
  input.onchange = async () => {
    input.remove();
    const photos = await photosFrom([...(input.files ?? [])]);
    if (photos.length) onPicked(photos);
  };
  input.click();
}

/** Reads the text of one picture: a photo of study material, or a scanned page. */
export async function readPicture(dataUrl: string, kind: "photo" | "page", sessionId: string | null = null): Promise<string> {
  const m = visionModel();
  if (!m) throw new Error(t("Escolha um modelo professor em Configurações."));
  const img = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  if (!img) throw new Error(t("A imagem não pôde ser lida."));
  const r = await llmComplete({
    provider_id: m.provider_id,
    model: m.model,
    system: buildPrompt({ id: kind }),
    messages: [{ role: "user", content: [{ type: "image", media_type: img[1], data: img[2] }] }],
    // Generous: a dense page is long, and models that reason first spend part of it before.
    max_tokens: 8000,
  });
  api.usageAdd(sessionId, m.model, r.usage).catch(note("usage"));
  return r.text.trim();
}
