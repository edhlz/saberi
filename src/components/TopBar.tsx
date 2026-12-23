import { getCurrentWindow } from "@tauri-apps/api/window";
import { For, Show, type JSX } from "solid-js";
import { back, canBack, canForward, forward, navigate } from "../lib/store";
import { EMBED, MAC } from "../lib/platform";
import { Icon, type IconName } from "./Icon";
import { QuickSearch } from "./QuickSearch";
import { t } from "../lib/i18n";

// Inside the Oficina, its window has the buttons.
const win = EMBED ? null : getCurrentWindow();

export interface Crumb {
  label: string;
  onClick?: () => void;
}

export function TopBar(props: { crumbs: Crumb[]; children?: JSX.Element }) {
  // Inside the Oficina, the screen's name, the arrows and the search are in the Oficina's bar:
  // only a screen's own tools (a session's) stay, in a row of their own.
  if (EMBED) return props.children ? <header class="topbar embed-tools">{props.children}</header> : null;
  return (
    <header class="topbar" data-tauri-drag-region>
      <div class="nav-arrows">
        <button disabled={!canBack()} onClick={back} title={t("Voltar")} aria-label={t("Voltar")}>
          <Icon name="chevronLeft" size={16} />
        </button>
        <button disabled={!canForward()} onClick={forward} title={t("Avançar")} aria-label={t("Avançar")}>
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
      <nav class="crumbs" aria-label={t("Você está em")}>
        <For each={props.crumbs}>
          {(c, i) => (
            <>
              <Show when={i() > 0}>
                <Icon name="chevronRight" size={12} class="crumb-sep" />
              </Show>
              <Show when={c.onClick} fallback={<span class="crumb current">{c.label}</span>}>
                <button class="crumb" onClick={c.onClick}>
                  {c.label}
                </button>
              </Show>
            </>
          )}
        </For>
      </nav>
      <span class="grow" data-tauri-drag-region />
      {props.children}
      <QuickSearch />
      <WindowControls />
    </header>
  );
}

/** The window has no system frame: these are its minimize, maximize and close. */
function WindowControls() {
  if (!win) return null;
  const Btn = (b: { kind: string; label: string; icon: IconName; onClick(): void }) => (
    <button class={b.kind} title={b.label} aria-label={b.label} onClick={b.onClick}>
      <Show when={!MAC}>
        <Icon name={b.icon} size={15} />
      </Show>
    </button>
  );
  return (
    <div class={MAC ? "traffic" : "win-btns"}>
      <Btn kind="min" label={t("Minimizar")} icon="minus" onClick={() => win.minimize()} />
      <Btn kind="max" label={t("Maximizar")} icon="square" onClick={() => win.toggleMaximize()} />
      <Btn kind="close" label={t("Fechar")} icon="x" onClick={() => win.close()} />
    </div>
  );
}

export const homeCrumb: Crumb = { label: t("Início"), onClick: () => navigate({ name: "home" }) };
