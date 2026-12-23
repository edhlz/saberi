// Inside the Oficina the app runs in a frame of the Oficina's own page (same origin): Tauri's
// bridge lives on that page, so the frame borrows it. Imported first, before anything calls it.
import { EMBED } from "./platform";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

if (EMBED && !window.__TAURI_INTERNALS__ && window.parent !== window) {
  window.__TAURI_INTERNALS__ = (window.parent as Window).__TAURI_INTERNALS__;
}

// The Oficina's look (its type, sentence case) over this app's, only here; see embed.css.
import "../embed.css";
if (EMBED) document.documentElement.classList.add("embed");
