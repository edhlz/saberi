/** Inside the Oficina (built with VITE_EMBED=1, `bun run build:embed`): the app with its engine
 * in the Oficina's binary, in a frame of its window. The tutor answers through the bridge the
 * Oficina keeps running; the window is the Oficina's, so its buttons are too. */
export const EMBED = import.meta.env.VITE_EMBED === "1";

/** On a Mac the window's buttons are the round ones its owner knows; elsewhere, symbols. */
export const MAC = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
