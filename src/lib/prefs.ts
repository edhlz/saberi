// Per-device preferences: how lessons read and how the pen behaves. They live in
// localStorage so they apply before the first frame; tutor preferences are app
// settings instead (see TutorPrefs), since they change what the model is told.
import { createEffect } from "solid-js";
import { pref } from "./store";
import { t } from "./i18n";

// ---------- reading ----------

export type ReadFont = "sans" | "serif" | "legible" | "dyslexic";
export type ReadWidth = "narrow" | "normal" | "wide";
export type ReadSpacing = "compact" | "normal" | "airy";
export type Motion = "system" | "reduce";

export const READ_SIZES = [90, 100, 110, 120, 135];

export const READ_FONTS: { id: ReadFont; label: string; hint: string; family: string }[] = [
  { id: "sans", label: t("Padrão"), hint: t("Manrope, a fonte do app"), family: "var(--font)" },
  { id: "serif", label: t("Serifada"), hint: t("Literata, feita para leitura longa"), family: '"Literata Variable", Georgia, serif' },
  {
    id: "legible",
    label: t("Alta legibilidade"),
    hint: t("Atkinson Hyperlegible: letras que não se confundem"),
    family: '"Atkinson Hyperlegible", var(--font)',
  },
  { id: "dyslexic", label: t("Dislexia"), hint: t("OpenDyslexic: base pesada que ancora cada letra"), family: '"OpenDyslexic", var(--font)' },
];

const WIDTHS: Record<ReadWidth, number> = { narrow: 620, normal: 720, wide: 880 };
const SPACING: Record<ReadSpacing, number> = { compact: 1.5, normal: 1.7, airy: 1.95 };

export const [readSize, setReadSize] = pref("read.size", 100);
export const [readFont, setReadFont] = pref<ReadFont>("read.font", "sans");
export const [readWidth, setReadWidth] = pref<ReadWidth>("read.width", "normal");
export const [readSpacing, setReadSpacing] = pref<ReadSpacing>("read.spacing", "normal");
export const [motion, setMotion] = pref<Motion>("read.motion", "system");

// Font files load only once a face is picked.
const FONT_CSS: Partial<Record<ReadFont, () => Promise<unknown>>> = {
  serif: () => import("@fontsource-variable/literata"),
  legible: () => Promise.all([import("@fontsource/atkinson-hyperlegible/400.css"), import("@fontsource/atkinson-hyperlegible/700.css")]),
  dyslexic: () => Promise.all([import("@fontsource/opendyslexic/400.css"), import("@fontsource/opendyslexic/700.css")]),
};
export const loadFont = (f: ReadFont) => FONT_CSS[f]?.().catch(() => {});

export const fontFamily = (f: ReadFont) => READ_FONTS.find((x) => x.id === f)!.family;

/** True when animations should stop, by the app's choice or the system's. */
export const reducedMotion = () => motion() === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Mirrors the reading preferences onto the root as CSS variables. Call once. */
export function applyReading() {
  const root = document.documentElement;
  createEffect(() => {
    loadFont(readFont());
    root.style.setProperty("--read-scale", String(readSize() / 100));
    root.style.setProperty("--read-font", fontFamily(readFont()));
    root.style.setProperty("--read-w", `${WIDTHS[readWidth()]}px`);
    root.style.setProperty("--read-lh", String(SPACING[readSpacing()]));
    root.toggleAttribute("data-reduce-motion", motion() === "reduce");
  });
}

// ---------- pen ----------

export const INK_SIZES = [2.5, 4, 7];

export const [inkSize, setInkSize] = pref("ink.size", INK_SIZES[1]);
export const [inkGrid, setInkGrid] = pref("ink.grid", true);
/** Palm rejection: touches pan the board instead of drawing. */
export const [inkPenOnly, setInkPenOnly] = pref("ink.penOnly", false);
export const [inkPressure, setInkPressure] = pref("ink.pressure", true);
export const [inkSide, setInkSide] = pref<"right" | "left">("ink.side", "right");
/** Opens the board by itself when the tutor asks for a handwritten answer. */
export const [inkAutoOpen, setInkAutoOpen] = pref("ink.autoOpen", true);
