// Inside the Oficina: the Oficina's top bar is this app's. It shows which screen is open and
// sends where to go; this side says where it is. Same origin, so plain window messages.
import { createEffect, createRoot } from "solid-js";
import { drawerOpen, navigate, newGoal, openSettings, reviewStats, route, sessions, setDrawerOpen, type Route } from "./store";

export type ToSaberi =
  | { saberi: "go"; to: "home" | "library" | "review" | "graph" | "progress" | "settings" }
  | { saberi: "drawer" }
  | { saberi: "search" };

export interface FromSaberi {
  saberi: "state";
  screen: Route["name"];
  /** The open session's title. */
  title: string;
  due: number;
  drawer: boolean;
}

export function startEmbedBridge() {
  const parent = window.parent;
  const onMessage = (e: MessageEvent) => {
    if (e.source !== parent || e.origin !== location.origin) return;
    const m = e.data as ToSaberi;
    if (m?.saberi === "go") {
      if (m.to === "home") newGoal();
      else if (m.to === "settings") openSettings();
      else navigate({ name: m.to });
    } else if (m?.saberi === "drawer") setDrawerOpen(!drawerOpen());
    else if (m?.saberi === "search") {
      const input = document.querySelector<HTMLInputElement>(".embed-qs input");
      window.focus();
      input?.focus();
      input?.select();
    }
  };
  window.addEventListener("message", onMessage);
  const dispose = createRoot((dispose) => {
    createEffect(() => {
      const r = route();
      const title = r.name === "session" ? (sessions().find((s) => s.id === r.id)?.title ?? "") : "";
      const state: FromSaberi = { saberi: "state", screen: r.name, title, due: reviewStats()?.due ?? 0, drawer: drawerOpen() };
      parent.postMessage(state, location.origin);
    });
    return dispose;
  });
  return () => {
    window.removeEventListener("message", onMessage);
    dispose();
  };
}
