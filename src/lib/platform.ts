/** On a Mac the window's buttons are the round ones its owner knows; elsewhere, symbols. */
export const MAC = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
