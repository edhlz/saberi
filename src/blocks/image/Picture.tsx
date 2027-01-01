// A picture from Wikimedia Commons in the tutor's message, with its credit and a way to another
// of the results when the search brought up the wrong thing.
import { Match, Show, Switch, createEffect, createResource, createSignal, onCleanup } from "solid-js";
import { api, type PicturesFound } from "../../lib/ipc";
import { note } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { Frame } from "../Frame";
import { t } from "../../lib/i18n";
import { pictureFor } from "./choose";
import type { ImageSpec } from "./parse";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Picture(props: { spec: ImageSpec }) {
  const query = () => props.spec.query;
  const [found, { mutate, refetch }] = createResource(query, () => pictureFor(props.spec));
  const list = (): PicturesFound | null | undefined => (found.error ? undefined : found());
  const shown = () => list()?.items[list()!.picked];
  const [file, { refetch: again }] = createResource(
    () => shown() && { q: query(), i: list()!.picked },
    async ({ q, i }) => URL.createObjectURL(new Blob([await api.imageFile(q, i)])),
  );
  const [broken, setBroken] = createSignal(false);
  // The card takes the picture's shape; it keeps the last one's while the next loads.
  const [size, setSize] = createSignal<{ w: number; h: number }>();
  // Each picture's address is let go when the next one takes its place.
  createEffect(() => {
    const url = file.error ? undefined : file();
    setBroken(false);
    if (url) onCleanup(() => URL.revokeObjectURL(url));
  });

  const next = () => {
    const l = list()!;
    // From none (nothing fitted) it starts at the first.
    const picked = l.picked >= l.items.length ? 0 : (l.picked + 1) % l.items.length;
    mutate({ ...l, picked });
    api.imagePick(query(), picked).catch(note("picture"));
  };
  const failed = () => found.error ?? file.error;

  return (
    <Frame
      icon="image"
      kind={t("Imagem")}
      title={props.spec.title}
      class={`picture ${size() ? "fit" : ""} ${size() && size()!.w / size()!.h < 0.48 ? "tall" : ""}`}
      style={size() && { "--w": size()!.w, "--ratio": size()!.w / size()!.h }}
      note={props.spec.note}
      actions={
        <Show when={(list()?.items.length ?? 0) > 1}>
          <button class="btn small ghost" disabled={file.loading} onClick={next}>
            <Icon name="refresh" size={14} />
            {t("Outra imagem")}
          </button>
        </Show>
      }
    >
      <div class="picture-stage">
        <Switch>
          <Match when={found.loading || file.loading}>
            <p role="status">{t("Buscando a melhor imagem…")}</p>
          </Match>
          <Match when={failed()}>
            <p role="alert">{said(failed())}</p>
            <button class="btn small" onClick={() => void (found.error ? refetch() : again())}>
              {t("Tentar de novo")}
            </button>
          </Match>
          <Match when={list() === null}>
            <p>{t("As imagens da internet estão desligadas. Ligue em Configurações › Tutor.")}</p>
          </Match>
          <Match when={!shown()}>
            <p>{t("Nenhuma imagem encontrada para “{query}”.", { query: query() })}</p>
          </Match>
          <Match when={broken()}>
            <p>{t("Imagem não encontrada.")}</p>
          </Match>
          <Match when={file()}>
            <img src={file()} alt={shown()!.title} onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} onError={() => setBroken(true)} />
          </Match>
        </Switch>
      </div>
      <Show when={shown()}>
        {(p) => (
          <button class="picture-credit" title={t("Ver no Wikimedia Commons")} onClick={() => api.openUrl(p().page).catch(note("open"))}>
            {[p().author, p().license, "Wikimedia Commons", p().title].filter(Boolean).join(" · ")}
          </button>
        )}
      </Show>
    </Frame>
  );
}
