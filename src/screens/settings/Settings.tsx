import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { Presence, glide } from "../../lib/motion";
import { createStore, produce, reconcile, unwrap } from "solid-js/store";
import { api, tutorPrefs, TUTOR_DEFAULTS, type BackupManifest, type BackupSnapshot, type UsageStats, type ModelRef, type Provider, type ProviderKind, type Settings, type TutorPrefs } from "../../lib/ipc";
import { dateLong, formatCost, formatSpent, note, reloadSettings, restorePrefs, setSettingsTab as setTab, settings, settingsTab as tab, type SettingsTab as Tab } from "../../lib/store";
import { Icon, type IconName } from "../../components/Icon";
import { createPopover } from "../../components/Popover";
import { getVersion } from "@tauri-apps/api/app";
import {
  checkUpdate,
  installUpdate,
  setUpdateChannel,
  updateChannel,
  updateChecking,
  updateError,
  updateFound,
  updateProgress,
  updateSupport,
  versionLabel,
} from "../../lib/update";
import { PLAN, isLocal, modelName, newestFirst, picks, unpriced, type Role } from "../../lib/tutor/models";
import { LanguagePane, PenPane, ReadingPane, TutorPane, VoicePane } from "./SettingsPrefs";
import { TopBar, homeCrumb } from "../../components/TopBar";
import { UI_LANGS, locale, t } from "../../lib/i18n";

const PRESETS: { name: string; kind: ProviderKind; base_url: string }[] = [
  { name: t("Anthropic"), kind: "anthropic", base_url: "https://api.anthropic.com" },
  { name: "OpenAI", kind: "openai", base_url: "https://api.openai.com/v1" },
  { name: "OpenRouter", kind: "openai", base_url: "https://openrouter.ai/api/v1" },
  { name: t("Google Gemini"), kind: "openai", base_url: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { name: "DeepSeek", kind: "openai", base_url: "https://api.deepseek.com/v1" },
  { name: t("Groq"), kind: "openai", base_url: "https://api.groq.com/openai/v1" },
  { name: t("Ollama"), kind: "openai", base_url: "http://localhost:11434/v1" },
  { name: t("LM Studio"), kind: "openai", base_url: "http://localhost:1234/v1" },
  { name: t("Outro servidor"), kind: "openai", base_url: "http://localhost:8080/v1" },
];

const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
/** Scheme, host and port: what a key is kept for. */
const server = (url: string) => {
  try {
    return new URL(url.trim()).origin;
  } catch {
    return "";
  }
};
const hasKey = (p: Provider) => p.api_key === "-" ? false : !!(p.has_key || p.api_key);
const needsKey = (p: Provider) => !isLocal(p) && !hasKey(p);

// ---------- model listings, shared by every picker and provider row ----------

interface Listing {
  state: "loading" | "ok" | "error";
  models: string[];
  error?: string;
}
const [listings, setListings] = createStore<Record<string, Listing | undefined>>({});

function friendly(e: unknown, p: Provider) {
  const m = String(e);
  if (/\b(401|403)\b/.test(m)) return t("O provedor recusou a chave de API.");
  if (/\b404\b/.test(m)) return t("Nada encontrado nesse endereço. Confira o endereço base.");
  if (/sending request|connect|dns|refused|timed out/i.test(m))
    return isLocal(p) ? t("{host} não respondeu. O servidor local está aberto?", { host: host(p.base_url) }) : t("{host} não respondeu.", { host: host(p.base_url) });
  return m;
}

/** Fetches a provider's models, saving pending edits first so the backend sees them. */
async function fetchModels(p: Provider, flush: () => Promise<void>, force = false) {
  const cur = listings[p.id];
  if (!force && cur && cur.state !== "error") return;
  if (needsKey(p)) {
    const error = t("Adicione a chave de API para ver os modelos.");
    setListings(p.id, { state: "error", models: [], error });
    return;
  }
  setListings(p.id, { state: "loading", models: cur?.models ?? [] });
  try {
    await flush();
    setListings(p.id, { state: "ok", models: await api.listModels(p.id) });
  } catch (e) {
    setListings(p.id, { state: "error", models: [], error: friendly(e, p) });
  }
}

function status(p: Provider): { tone: "good" | "now" | "faint" | "bad"; text: string } {
  if (p.id === PLAN) return { tone: "good", text: t("Claude Code") };
  const l = listings[p.id];
  if (l?.state === "error" && hasKey(p)) return { tone: "bad", text: t("Sem conexão") };
  if (needsKey(p)) return { tone: "now", text: t("Falta a chave") };
  if (isLocal(p)) return { tone: "faint", text: t("Local") };
  return { tone: "good", text: t("Chave salva") };
}

// ---------- model picker ----------

function ModelSelect(props: {
  value: ModelRef;
  providers: Provider[];
  /** Offers "same as the teacher" as the empty choice. */
  inherit?: boolean;
  flush: () => Promise<void>;
  onChange: (v: ModelRef) => void;
  onConfigure: (providerId: string) => void;
}) {
  const pop = createPopover();
  const [tab, setTab] = createSignal("");
  const [q, setQ] = createSignal("");
  const [hi, setHi] = createSignal(0);
  let search: HTMLInputElement | undefined;

  const provider = (id: string) => props.providers.find((p) => p.id === id);
  const current = () => provider(props.value.provider_id);
  const tabProvider = () => provider(tab());
  const listing = () => listings[tab()];

  const items = createMemo(() => {
    const n = q().trim();
    const listed = listing()?.models ?? [];
    // Keep the current choice visible even when the provider can't be listed.
    const own = tab() === props.value.provider_id && props.value.model;
    const all = own && !listed.includes(own) ? [own, ...listed] : listed;
    const hits = n ? all.filter((m) => m.toLowerCase().includes(n.toLowerCase())) : all;
    return n && !all.includes(n) ? [{ id: n, custom: true }, ...hits.map((id) => ({ id, custom: false }))] : hits.map((id) => ({ id, custom: false }));
  });

  function openTab(id: string) {
    setTab(id);
    setHi(0);
    const p = provider(id);
    if (p) fetchModels(p, props.flush);
    queueMicrotask(() => search?.focus());
  }

  function show() {
    if (pop.open()) return pop.setOpen(false);
    setQ("");
    pop.setOpen(true);
    openTab(current()?.id ?? props.providers[0]?.id ?? "");
  }

  function pick(model: string) {
    props.onChange({ provider_id: tab(), model });
    pop.setOpen(false);
  }

  return (
    <div class="msel" ref={pop.ref}>
      <button class="msel-trigger" classList={{ open: pop.open() }} onClick={show} aria-haspopup="listbox" aria-expanded={pop.open()}>
        <Show
          when={props.value.provider_id}
          fallback={<span class="msel-empty">{props.inherit ? t("Mesmo do professor") : t("Escolha um modelo")}</span>}
        >
          <span class="msel-prov">{current()?.name ?? t("Provedor removido")}</span>
          <span class="msel-model">{props.value.model || t("escolha um modelo")}</span>
        </Show>
        <Icon name="chevronDown" size={15} class="msel-chev" />
      </button>

      <Presence when={pop.open()}>
        <div class="msel-pop" role="dialog" aria-label={t("Escolher modelo")}>
          <div class="msel-provs">
            <h6>{t("Provedor")}</h6>
            <Show when={props.inherit}>
              <button
                class="msel-tab inherit"
                classList={{ on: !props.value.provider_id }}
                onClick={() => {
                  props.onChange({ provider_id: "", model: "" });
                  pop.setOpen(false);
                }}
              >
                <span>{t("Mesmo do professor")}</span>
                <small>{t("envia a imagem do quadro")}</small>
              </button>
            </Show>
            <For each={props.providers}>
              {(p) => (
                <button class="msel-tab" classList={{ on: tab() === p.id }} onClick={() => openTab(p.id)}>
                  <i class={`dot ${status(p).tone}`} />
                  <span>{p.name}</span>
                </button>
              )}
            </For>
          </div>

          <div class="msel-list">
            <label class="msel-search">
              <Icon name="search" size={14} />
              <input
                ref={search}
                placeholder={t("Buscar ou digitar o id do modelo")}
                value={q()}
                onInput={(e) => {
                  setQ(e.currentTarget.value);
                  setHi(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setHi(Math.min(hi() + 1, items().length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setHi(Math.max(hi() - 1, 0));
                  } else if (e.key === "Enter" && items()[hi()]) pick(items()[hi()].id);
                }}
              />
              <Show when={listing()?.state === "ok"}>
                <button class="msel-refresh" title={t("Atualizar lista")} onClick={() => tabProvider() && fetchModels(tabProvider()!, props.flush, true)}>
                  <Icon name="refresh" size={13} />
                </button>
              </Show>
            </label>

            <div class="msel-items" role="listbox">
              <For each={items()}>
                {(m, i) => (
                  <button
                    role="option"
                    aria-selected={props.value.provider_id === tab() && props.value.model === m.id}
                    classList={{ hi: hi() === i(), custom: m.custom }}
                    onMouseEnter={() => setHi(i())}
                    onClick={() => pick(m.id)}
                  >
                    <Show when={m.custom} fallback={<span class="mono">{m.id}</span>}>
                      <span>
                        {t("Usar")}{" "}<span class="mono">{m.id}</span>
                      </span>
                    </Show>
                    <Show when={props.value.provider_id === tab() && props.value.model === m.id}>
                      <Icon name="check" size={14} />
                    </Show>
                  </button>
                )}
              </For>

              <Show when={listing()?.state === "loading"}>
                <p class="msel-note">{t("Buscando modelos em {host}…", { host: host(tabProvider()?.base_url ?? "") })}</p>
              </Show>
              <Show when={listing()?.state === "error"}>
                <div class="msel-note">
                  <p>{listing()!.error}</p>
                  <p class="faint">{t("Você ainda pode digitar o id do modelo acima.")}</p>
                  <button
                    class="link"
                    onClick={() => {
                      pop.setOpen(false);
                      props.onConfigure(tab());
                    }}
                  >
                    {t("Configurar {name}", { name: tabProvider()?.name })}
                  </button>
                </div>
              </Show>
              <Show when={listing()?.state === "ok" && !items().length}>
                <p class="msel-note">{t("Nenhum modelo nesse provedor. Digite o id acima.")}</p>
              </Show>
            </div>
          </div>
        </div>
      </Presence>
    </div>
  );
}

// ---------- provider row ----------

function ProviderRow(props: {
  p: Provider;
  open: boolean;
  onToggle: () => void;
  set: (patch: Partial<Provider>) => void;
  onRemove: () => void;
  flush: () => Promise<void>;
}) {
  const [reveal, setReveal] = createSignal(false);
  const st = () => status(props.p);
  const listing = () => listings[props.p.id];
  const edit = (patch: Partial<Provider>) => {
    setListings(props.p.id, undefined);
    // A saved key stays with its server: pointed at another one, it's dropped (settings_save).
    if (patch.base_url !== undefined && props.p.has_key && server(patch.base_url) !== server(props.p.base_url)) patch = { ...patch, has_key: false };
    props.set(patch);
  };

  return (
    <div class="prov" id={`prov-${props.p.id}`} classList={{ open: props.open }}>
      <button class="prov-head" onClick={props.onToggle} aria-expanded={props.open}>
        <span class="prov-mono">{props.p.name.trim().charAt(0).toUpperCase() || "?"}</span>
        <span class="prov-id">
          <b>{props.p.name || t("Sem nome")}</b>
          <span class="mono">{host(props.p.base_url)}</span>
        </span>
        <span class={`prov-status ${st().tone}`}>
          <i class={`dot ${st().tone}`} />
          {st().text}
        </span>
        <Icon name="chevronDown" size={16} class="prov-chev" />
      </button>

      <Show when={props.open}>
        <div class="prov-body">
          <div class="prov-grid">
            <label class="fld">
              <span>{t("Nome")}</span>
              <input value={props.p.name} onInput={(e) => props.set({ name: e.currentTarget.value })} />
            </label>
            <div class="fld">
              <span>{t("Formato da API")}</span>
              <div class="seg full" ref={glide}>
                <button classList={{ on: props.p.kind === "anthropic" }} onClick={() => edit({ kind: "anthropic" })}>
                  {t("Anthropic")}
                </button>
                <button classList={{ on: props.p.kind === "openai" }} onClick={() => edit({ kind: "openai" })}>
                  {t("Compatível com OpenAI")}
                </button>
              </div>
            </div>
            <label class="fld wide">
              <span>{t("Endereço base")}</span>
              <input class="mono" value={props.p.base_url} onInput={(e) => edit({ base_url: e.currentTarget.value.trim() })} />
            </label>
            <div class="fld wide">
              <span>{t("Chave de API")}</span>
              <div class="key-row">
                <label class="key-input">
                  <Icon name="key" size={14} />
                  <input
                    type={reveal() ? "text" : "password"}
                    autocomplete="off"
                    spellcheck={false}
                    placeholder={
                      hasKey(props.p) ? t("Chave salva. Digite outra para substituir.") : isLocal(props.p) ? t("Opcional para servidores locais") : t("Cole sua chave aqui")
                    }
                    value={props.p.api_key === "-" ? "" : props.p.api_key}
                    onInput={(e) => edit({ api_key: e.currentTarget.value })}
                  />
                  <Show when={props.p.api_key && props.p.api_key !== "-"}>
                    <button class="key-eye" onClick={() => setReveal(!reveal())} title={reveal() ? t("Ocultar") : t("Mostrar")}>
                      <Icon name={reveal() ? "eyeOff" : "eye"} size={14} />
                    </button>
                  </Show>
                </label>
                <Show when={hasKey(props.p)}>
                  <button class="btn" onClick={() => edit({ api_key: "-", has_key: false })}>
                    {t("Apagar chave")}
                  </button>
                </Show>
              </div>
            </div>
          </div>

          <div class="prov-foot">
            <button class="btn" onClick={() => fetchModels(props.p, props.flush, true)} disabled={listing()?.state === "loading"}>
              <Icon name="refresh" size={14} />
              {t("Testar conexão")}
            </button>
            <Show when={listing()}>
              {(l) => (
                <span class={`prov-test ${l().state}`}>
                  {l().state === "loading"
                    ? t("Conectando…")
                    : l().state === "ok"
                      ? t("Conectado · {length} {x}", { length: l().models.length, x: l().models.length === 1 ? t("modelo") : t("modelos") })
                      : l().error}
                </span>
              )}
            </Show>
            <span class="grow" />
            <button class="btn danger-text" onClick={props.onRemove}>
              <Icon name="trash" size={14} />
              {t("Remover")}
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
}

function AddProvider(props: { onAdd: (i: number) => void }) {
  const pop = createPopover();
  return (
    <div class="add-prov" ref={pop.ref}>
      <button class="btn" onClick={pop.toggle} aria-expanded={pop.open()}>
        <Icon name="plus" size={14} />
        {t("Adicionar provedor")}
      </button>
      <Presence when={pop.open()}>
        <div class="menu">
          <For each={PRESETS}>
            {(p, i) => (
              <button
                onClick={() => {
                  props.onAdd(i());
                  pop.setOpen(false);
                }}
              >
                <span>{p.name}</span>
                <span class="mono">{isLocal(p) ? "neste computador" : host(p.base_url)}</span>
              </button>
            )}
          </For>
        </div>
      </Presence>
    </div>
  );
}

// ---------- spend ----------

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

/** What the tutor has cost, and what the prompt cache took off it. */
function SpendCard(props: { stats: UsageStats; unpriced: boolean }) {
  const st = () => props.stats;
  const fresh = () => Math.max(0, st().prompt - st().cache_read - st().cache_write);
  const parts = () => [
    { key: "read", label: t("Lido do cache"), n: st().cache_read },
    { key: "write", label: t("Gravado no cache"), n: st().cache_write },
    { key: "fresh", label: t("Sem cache"), n: fresh() },
  ];
  return (
    <section class="card">
      <div class="card-head">
        <div>
          <h3>{t("Gasto")}</h3>
          <p>{t("O cache guarda o começo da conversa na Anthropic. Reler o que já foi mandado custa um décimo do preço normal.")}</p>
        </div>
      </div>
      <div class="spend">
        <div>
          <b>{formatSpent(st().total_cost, props.unpriced)}</b>
          <span>{t("gasto no total")}</span>
        </div>
        <div classList={{ bad: st().saved < 0 }}>
          <b>{props.unpriced && !st().saved ? "—" : formatCost(Math.abs(st().saved))}</b>
          <span>{st().saved < 0 ? t("a mais por causa do cache") : t("poupado pelo cache")}</span>
        </div>
        <div>
          <b>{pct(st().cache_read, st().prompt)}%</b>
          <span>{t("do texto enviado veio do cache")}</span>
        </div>
      </div>
      <Show
        when={st().prompt}
        fallback={<p class="spend-note">{t("O cache passa a ser medido a partir de agora. Os números aparecem depois das próximas mensagens.")}</p>}
      >
        <div class="spend-bar" role="img" aria-label={parts().map((p) => `${p.label}: ${pct(p.n, st().prompt)}%`).join(", ")}>
          <For each={parts()}>{(p) => <i class={p.key} style={{ "flex-grow": p.n }} />}</For>
        </div>
        <div class="spend-legend">
          <For each={parts()}>
            {(p) => (
              <span>
                <i class={p.key} />
                {p.label} <b>{pct(p.n, st().prompt)}%</b>
              </span>
            )}
          </For>
        </div>
        <p class="spend-note">
          <Show when={st().total_cost} fallback={t("Defina abaixo o preço de entrada do modelo para ver os valores em dólar.") + " "}>
            {t("Sem o cache, teria custado {cost}.", { cost: formatCost(st().total_cost + st().saved) }) + " "}
          </Show>
          {(() => {
            const calls = st().calls === 1 ? t("1 chamada") : t("{n} chamadas", { n: st().calls });
            return st().since
              ? t("Cache medido desde {date}, em {calls}. O gasto total inclui as anteriores.", { date: dateLong(st().since!), calls })
              : t("Cache medido em {calls}. O gasto total inclui as anteriores.", { calls });
          })()}
        </p>
      </Show>
    </section>
  );
}

// ---------- Claude Code's models ----------

const ROLE: Record<Role, { tag: string; says: string }> = {
  fast: { tag: t("Mais rápido"), says: t("Responde depressa e gasta menos do seu limite.") },
  balanced: { tag: t("Recomendado"), says: t("O equilíbrio para o dia a dia: explica bem sem gastar demais.") },
  careful: { tag: t("Mais cuidadoso"), says: t("Para assuntos difíceis. Demora mais e gasta mais do seu limite.") },
};

/** The tutor's model on the owner's plan: three to choose between, and the others Claude Code
 * offers behind a button. The one in use always shows. */
function ClaudeModels(props: { value: ModelRef; flush: () => Promise<void>; onChange: (model: string) => void }) {
  const [models, setModels] = createSignal<string[] | null>(null);
  const [error, setError] = createSignal("");
  const [all, setAll] = createSignal(false);
  const load = async () => {
    setError("");
    try {
      await props.flush();
      setModels(await api.listModels(PLAN));
    } catch (e) {
      setModels([]);
      setError(String(e));
    }
  };
  onMount(load);
  const inUse = () => (props.value.provider_id === PLAN ? props.value.model : "");
  const few = createMemo(() => picks(models() ?? []));
  const picked = (id: string) => few().some((p) => p.id === id);
  /** In use, but not among the three: an older one, say. */
  const other = () => (inUse() && !picked(inUse()) ? inUse() : "");
  const rest = createMemo(() => newestFirst((models() ?? []).filter((id) => !picked(id) && id !== other())));
  const Option = (o: { id: string; tag?: string; says?: string; main?: boolean }) => (
    <button
      type="button"
      role="radio"
      class="model-opt"
      aria-checked={inUse() === o.id}
      classList={{ on: inUse() === o.id }}
      onClick={() => props.onChange(o.id)}
    >
      <i class="plan-radio" aria-hidden="true" />
      <span>
        <b>{modelName(o.id)}</b>
        <Show when={o.says} fallback={<small class="mono">{o.id}</small>}>
          <small>{o.says}</small>
        </Show>
      </span>
      <Show when={o.tag}>
        <em classList={{ main: o.main }}>{o.tag}</em>
      </Show>
    </button>
  );
  return (
    <section class="card">
      <div class="card-head">
        <div>
          <h3>{t("Modelo do tutor")}</h3>
          <p>{t("Quem dá a aula, pelo Claude Code no seu plano. Dá para trocar quando quiser, até no meio de uma sessão.")}</p>
        </div>
        <button class="msel-refresh" title={t("Atualizar lista")} aria-label={t("Atualizar lista")} onClick={load}>
          <Icon name="refresh" size={13} />
        </button>
      </div>
      <Show when={models()} fallback={<p class="empty-note">{t("Perguntando ao Claude Code…")}</p>}>
        <Show when={!error()} fallback={<p class="set-warn"><i class="dot bad" />{error()}</p>}>
          <div class="model-pick" role="radiogroup" aria-label={t("Modelo do tutor")}>
            <For each={few()}>{(p) => <Option id={p.id} tag={ROLE[p.role].tag} says={ROLE[p.role].says} main={p.role === "balanced"} />}</For>
            <Show when={other()}>{(id) => <Option id={id()} tag={t("Em uso")} says={t("O modelo que você escolheu antes.")} />}</Show>
            <Show when={rest().length}>
              <Show when={few().length}>
                <button class="model-more" aria-expanded={all()} onClick={() => setAll(!all())}>
                  <Icon name={all() ? "minus" : "plus"} size={14} />
                  {all() ? t("Mostrar menos") : t("Ver os outros {n} modelos", { n: rest().length })}
                </button>
              </Show>
              <Show when={all() || !few().length}>
                <div class="model-rest">
                  <For each={rest()}>{(id) => <Option id={id} />}</For>
                </div>
              </Show>
            </Show>
          </div>
        </Show>
      </Show>
    </section>
  );
}

// ---------- about ----------

const REPO = "https://github.com/edhlz/saberi";

/** The update channel, and a way to look for a new version now. */
function UpdateRows() {
  const [looked, setLooked] = createSignal(false);
  const look = async () => {
    await checkUpdate();
    setLooked(true);
  };
  const status = () => {
    if (updateChecking()) return t("Procurando…");
    if (updateError()) return updateError()!;
    const f = updateFound();
    if (f) return t("{version} está pronta para instalar.", { version: versionLabel(f.version) });
    return looked() ? t("Você está na versão mais recente.") : "";
  };
  return (
    <>
      <div class="set-row">
        <div class="set-text">
          <b>{t("Canal de atualização")}</b>
          <p>
            {updateChannel() === "rolling"
              ? t("Rolling: cada mudança no código vira uma versão nova, assim que é compilada. Chega antes, e pode vir com defeitos.")
              : t("Estável: só as versões lançadas, testadas antes de sair.")}
          </p>
        </div>
        <div class="seg" ref={glide}>
          <button classList={{ on: updateChannel() === "stable" }} onClick={() => setUpdateChannel("stable")}>
            {t("Estável")}
          </button>
          <button classList={{ on: updateChannel() === "rolling" }} onClick={() => setUpdateChannel("rolling")}>
            {t("Rolling")}
          </button>
        </div>
      </div>
      <div class="set-row">
        <div class="set-text">
          <b>{t("Atualizações")}</b>
          <p>
            <Switch fallback={status() || t("O Saberi procura sozinho ao abrir e a cada poucas horas.")}>
              <Match when={updateSupport() === "dev"}>{t("Esta é uma versão de desenvolvimento: ela não se atualiza.")}</Match>
              <Match when={updateSupport() === "package"}>{t("Instalado por um gerenciador de pacotes: atualize por ele (o AppImage se atualiza sozinho).")}</Match>
            </Switch>
          </p>
        </div>
        <div class="acct-actions">
          <Show
            when={updateFound()}
            fallback={
              <button class="btn" disabled={updateSupport() !== "ok" || updateChecking()} onClick={look}>
                <Icon name="repeat" size={14} />
                {t("Procurar agora")}
              </button>
            }
          >
            <button class="btn primary" disabled={!!updateProgress()} onClick={installUpdate}>
              {updateProgress() ? t("Baixando…") : t("Atualizar e reiniciar")}
            </button>
          </Show>
        </div>
      </div>
    </>
  );
}

/** The version, where the studies are kept, and the project: open source under the AGPL. */
function AboutPane() {
  const [version, setVersion] = createSignal("");
  onMount(() => getVersion().then(setVersion).catch(() => {}));
  return (
    <section class="card">
      <div class="card-head">
        <div>
          <h3>{t("Saberi")}</h3>
          <p>{t("Versão {x}", { x: version() ? `${version()}${versionLabel(version()) !== version() ? ` (${versionLabel(version())})` : ""}` : "…" })}</p>
        </div>
      </div>
      <UpdateRows />
      <div class="set-row">
        <div class="set-text">
          <b>{t("Código aberto")}</b>
          <p>{t("O Saberi é software livre, sob a licença AGPL-3.0. Você pode ler o código, mudar e contribuir.")}</p>
        </div>
        <div class="acct-actions">
          <button class="btn" onClick={() => api.openUrl(REPO)}>
            <Icon name="globe" size={14} />
            {t("Ver no GitHub")}
          </button>
        </div>
      </div>
    </section>
  );
}

// ---------- backups ----------

const oneDecimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const megabytes = (b: number) => `${oneDecimal.format(Math.max(0.1, b / 1_000_000))} MB`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const whenFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const when = (ms: number) => whenFmt.format(new Date(ms));

/** "14 sessões, 1 ideia, 3 PDFs": what a copy holds. */
const holds = (m: BackupManifest) =>
  [
    m.sessions === 1 ? t("1 sessão") : t("{n} sessões", { n: m.sessions }),
    m.ideas === 1 ? t("1 ideia") : t("{n} ideias", { n: m.ideas }),
    m.docs === 1 ? t("1 PDF") : t("{n} PDFs", { n: m.docs }),
  ].join(", ");

/** Everything studied in one file, saved anywhere and put back from there; and the automatic copies. */
function BackupPane() {
  const [info, setInfo] = createSignal<{ bytes: number; snapshots: BackupSnapshot[] } | null>(null);
  const [busy, setBusy] = createSignal<"" | "save" | "pick" | "restore">("");
  const [saved, setSaved] = createSignal("");
  const [error, setError] = createSignal("");
  /** A copy waiting for a yes: the one picked, or an automatic one by name. */
  const [asking, setAsking] = createSignal<{ label: string; manifest?: BackupManifest; snapshot?: string } | null>(null);
  const load = () => api.backupInfo().then(setInfo).catch(note("backup info"));
  onMount(load);
  const fail = (e: unknown) => setError(String(e instanceof Error ? e.message : e));

  async function save() {
    setError("");
    setBusy("save");
    try {
      const r = await api.backupSave(today());
      if (r) setSaved(r.path);
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  }

  async function pick() {
    setError("");
    setBusy("pick");
    try {
      const r = await api.backupPick();
      if (r) setAsking({ label: r.name, manifest: r.manifest });
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  }

  async function restore() {
    const a = asking();
    if (!a) return;
    setError("");
    setBusy("restore");
    try {
      await api.backupRestore(a.snapshot);
      // The copy's reading, pen and language preferences, then everything on screen is from
      // before: start again from the restored data.
      await restorePrefs();
      location.reload();
    } catch (e) {
      fail(e);
      setBusy("");
    }
  }

  return (
    <section class="card">
      <div class="card-head">
        <div>
          <h3>{t("Cópias de segurança")}</h3>
          <p>{t("Tudo o que você estuda fica neste computador: sessões, ideias, revisões, erros e PDFs. Guarde uma cópia fora dele, num pendrive ou numa pasta do Drive.")}</p>
        </div>
      </div>
      <div class="set-row">
        <div class="set-text">
          <b>{t("Salvar uma cópia")}</b>
          <p>
            {t("Um arquivo .saberi com tudo, menos as chaves de API e os modelos de voz.")}
            <Show when={info()}>{(i) => " " + t("{size} hoje.", { size: megabytes(i().bytes) })}</Show>
          </p>
        </div>
        <div class="acct-actions">
          <button class="btn primary" disabled={!!busy()} onClick={save}>
            <Icon name="download" size={14} />
            {busy() === "save" ? t("Salvando…") : t("Salvar cópia…")}
          </button>
        </div>
      </div>
      <Show when={saved()}>
        <div class="set-warn backup-saved">
          <Icon name="check" size={14} />
          <span>
            {t("Cópia salva em")} <code>{saved()}</code>
          </span>
          <button class="link" onClick={() => api.backupReveal().catch(fail)}>
            {t("Mostrar na pasta")}
          </button>
        </div>
      </Show>
      <div class="set-row">
        <div class="set-text">
          <b>{t("Restaurar de uma cópia")}</b>
          <p>{t("Troca o que está aqui pelo conteúdo do arquivo. Antes, o Saberi guarda uma cópia automática do estado atual.")}</p>
        </div>
        <div class="acct-actions">
          <button class="btn" disabled={!!busy()} onClick={pick}>
            <Icon name="folder" size={14} />
            {t("Escolher arquivo…")}
          </button>
        </div>
      </div>
      <Show when={asking()}>
        {(a) => (
          <div class="backup-confirm" role="alertdialog" aria-label={t("Restaurar cópia")}>
            <p>
              <b>{t("Restaurar \"{name}\"?", { name: a().label })}</b>{" "}
              {a().manifest ? t("Cópia de {date}: {what}.", { date: dateLong(a().manifest!.created_at), what: holds(a().manifest!) }) : ""}{" "}
              {t("O que você estudou depois disso sai daqui (fica na cópia automática de agora).")}
            </p>
            <div class="acct-actions backup-confirm-actions">
              <button class="btn primary" disabled={busy() === "restore"} onClick={restore}>
                {busy() === "restore" ? t("Restaurando…") : t("Restaurar")}
              </button>
              <button class="btn ghost" disabled={busy() === "restore"} onClick={() => setAsking(null)}>
                {t("Cancelar")}
              </button>
            </div>
          </div>
        )}
      </Show>
      <Show when={error()}>
        <p class="backup-error" role="alert">
          {error()}
        </p>
      </Show>
      <div class="set-row backup-auto">
        <div class="set-text">
          <b>{t("Cópias automáticas")}</b>
          <p>{t("Uma por dia ao abrir o app, as últimas 7, na pasta de dados do Saberi. Protegem contra um erro, não contra perder o computador.")}</p>
          <Show when={info()?.snapshots.length} fallback={<p class="backup-none">{t("Ainda nenhuma: a primeira sai hoje, depois que você estudar.")}</p>}>
            <ul class="backup-list">
              <For each={info()!.snapshots}>
                {(s) => (
                  <li>
                    <span>
                      {when(s.created_at)}
                      <Show when={s.name.includes("antes de restaurar")}>
                        <em> · {t("antes de restaurar")}</em>
                      </Show>
                    </span>
                    <span>
                      {megabytes(s.bytes)} ·{" "}
                      <button class="link" disabled={!!busy()} onClick={() => setAsking({ label: when(s.created_at), snapshot: s.name })}>
                        {t("Restaurar")}
                      </button>
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </div>
      </div>
    </section>
  );
}

// ---------- screen ----------

const TABS: { id: Tab; icon: IconName; label: string; blurb: string }[] = [
  { id: "tutor", icon: "sparkle", label: t("Tutor"), blurb: t("Idioma, nível e jeito de ensinar do tutor.") },
  { id: "reading", icon: "book", label: t("Leitura"), blurb: t("Tamanho, fonte e espaçamento do texto das lições.") },
  { id: "pen", icon: "pen", label: t("Caneta"), blurb: t("Como o quadro e a caneta se comportam.") },
  { id: "voice", icon: "mic", label: t("Voz"), blurb: t("Ditado: fale e o texto aparece no campo. Tudo roda neste computador.") },
  { id: "models", icon: "layers", label: t("Modelos"), blurb: t("Escolha quem ensina e conecte os provedores. As chaves ficam só neste computador.") },
  ...(UI_LANGS.length > 1 ? [{ id: "language" as Tab, icon: "globe" as IconName, label: t("Idioma"), blurb: t("A língua dos menus, botões e mensagens do Saberi.") }] : []),
  { id: "about", icon: "info", label: t("Sobre"), blurb: t("A versão, as cópias de segurança dos seus dados e o código do Saberi.") },
];

/** What gets compared to decide whether anything changed since the last save. */
const payload = (s: Settings) => JSON.stringify({ ...s, providers: s.providers.map(({ has_key: _, ...p }) => p) });

export function SettingsView() {
  // A tab remembered from an older version that this one doesn't have opens the tutor.
  if (!TABS.some((x) => x.id === tab())) setTab("tutor");
  const [s, setS] = createStore<Settings & { tutor: TutorPrefs }>({
    providers: [],
    teacher: { provider_id: "", model: "" },
    vision: { provider_id: "", model: "" },
    prices: {},
    tutor: { ...TUTOR_DEFAULTS },
  });
  const [saveState, setSaveState] = createSignal<"idle" | "saving" | "saved" | { error: string }>("idle");
  const [expanded, setExpanded] = createSignal<Set<string>>(new Set());
  const [stats, setStats] = createSignal<UsageStats | null>(null);
  let ready = false;
  let last = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saving: Promise<void> = Promise.resolve();

  onMount(async () => {
    api.usageStats().then(setStats, () => {});
    await reloadSettings();
    setS(reconcile({ ...structuredClone(settings()!), tutor: tutorPrefs(settings()) }));
    setExpanded(new Set(s.providers.filter(needsKey).map((p) => p.id)));
    last = payload(unwrap(s));
    ready = true;
  });

  async function write() {
    const out = structuredClone(unwrap(s));
    if (!out.vision.provider_id) out.vision = { provider_id: "", model: "" };
    last = payload(out);
    setSaveState("saving");
    try {
      await api.settingsSave(out);
      // A cleared key is gone now; stop sending the clear marker.
      setS("providers", (p) => p.api_key === "-", { api_key: "", has_key: false });
      await reloadSettings();
      setSaveState("saved");
    } catch (e) {
      setSaveState({ error: String(e) });
    }
  }

  /** Saves now if anything changed, and resolves once the backend has it. */
  function flush() {
    clearTimeout(timer);
    if (ready && payload(unwrap(s)) !== last) saving = saving.then(write);
    return saving;
  }

  createEffect(
    on(
      () => payload(s),
      (now) => {
        if (!ready || now === last) return;
        clearTimeout(timer);
        timer = setTimeout(flush, 500);
      },
    ),
  );
  onCleanup(() => void flush());

  const toggle = (id: string) => {
    const next = new Set(expanded());
    next.has(id) ? next.delete(id) : next.add(id);
    setExpanded(next);
  };

  function configure(id: string) {
    setTab("models");
    setExpanded(new Set([...expanded(), id]));
    requestAnimationFrame(() => {
      const el = document.getElementById(`prov-${id}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.querySelector<HTMLInputElement>(".key-input input")?.focus({ preventScroll: true });
    });
  }

  function addProvider(i: number) {
    const p = PRESETS[i];
    let id = p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
    while (s.providers.some((x) => x.id === id)) id += "-2";
    setS("providers", (ps) => [...ps, { id, kind: p.kind, name: p.name, base_url: p.base_url, api_key: "", has_key: false }]);
    configure(id);
  }

  function removeProvider(i: number) {
    setListings(s.providers[i].id, undefined);
    setS("providers", produce((ps) => ps.splice(i, 1)));
  }

  const pickable = () => s.providers;
  const teacherProvider = () => pickable().find((p) => p.id === s.teacher.provider_id);

  const inUse = () => new Set([s.teacher.model, s.vision.model].filter(Boolean));
  const priced = () => [...new Set([s.teacher.model, s.vision.model, ...Object.keys(s.prices)].filter(Boolean))];

  return (
    <div class="screen settings">
      <TopBar crumbs={[homeCrumb, { label: t("Configurações") }]} />
      <div class="scroll">
        <div class="settings-inner">
          {/* The index, as a binder's dividers: where each group of settings is. */}
          <nav class="set-nav" role="tablist" aria-orientation="vertical" aria-label={t("Configurações")}>
            <span class="set-nav-title">{t("Configurações")}</span>
            <For each={TABS}>
              {(x) => (
                <button role="tab" aria-selected={tab() === x.id} classList={{ on: tab() === x.id }} onClick={() => setTab(x.id)}>
                  <Icon name={x.icon} size={16} />
                  {x.label}
                </button>
              )}
            </For>
            <span class="set-nav-note">{t("Tudo aqui salva sozinho.")}</span>
          </nav>

          <div class="set-main">
          {/* Keyed, so the marca-texto passes again under each tab's name. */}
          <Show when={TABS.find((x) => x.id === tab())} keyed>
            {(cur) => (
              <header class="settings-head">
                <div>
                  <h1>
                    <span class="hl" data-word={cur.label}>
                      {cur.label}
                    </span>
                  </h1>
                  <p>{cur.blurb}</p>
                </div>
                <Show when={tab() === "tutor" || tab() === "models"}>
                  <span class="save-state" classList={{ bad: typeof saveState() === "object" }} aria-live="polite">
                    {(() => {
                      const v = saveState();
                      if (typeof v === "object") return t("Não salvou: {error}", { error: v.error });
                      return v === "saving" ? t("Salvando…") : v === "saved" ? t("Salvo") : "";
                    })()}
                  </span>
                </Show>
              </header>
            )}
          </Show>

          <Show when={tab() === "language"}>
            <LanguagePane />
          </Show>
          <Show when={tab() === "tutor"}>
            <TutorPane value={s.tutor} set={(patch) => setS("tutor", patch)} />
          </Show>
          <Show when={tab() === "reading"}>
            <ReadingPane />
          </Show>
          <Show when={tab() === "pen"}>
            <PenPane />
          </Show>
          <Show when={tab() === "voice"}>
            <VoicePane />
          </Show>

          <Show when={tab() === "about"}>
            <AboutPane />
            <BackupPane />
          </Show>
          <Show when={tab() === "models"}>
            <ClaudeModels value={s.teacher} flush={flush} onChange={(model) => setS("teacher", { provider_id: PLAN, model })} />
          </Show>
          <Show when={tab() === "models"}>
            <section class="card">
              <div class="card-head">
                <h3>{t("Quem ensina")}</h3>
              </div>
              <div class="set-row">
                <div class="set-text">
                  <b>{t("Professor")}</b>
                  <p>{t("Faz o diagnóstico, monta o plano, ensina e corrige.")}</p>
                </div>
                <ModelSelect
                  value={s.teacher}
                  providers={pickable()}
                  flush={flush}
                  onChange={(v) => setS("teacher", v)}
                  onConfigure={configure}
                />
              </div>
              <Show when={teacherProvider() && needsKey(teacherProvider()!)}>
                <p class="set-warn">
                  <i class="dot now" />
                  {t("{name} ainda não tem chave de API.", { name: teacherProvider()!.name })}
                  <button class="link" onClick={() => configure(teacherProvider()!.id)}>
                    {t("Adicionar chave")}
                  </button>
                </p>
              </Show>
              <div class="set-row">
                <div class="set-text">
                  <b>{t("Leitura do quadro")}</b>
                  <p>{t("Transforma o que você escreve à mão em texto. Use quando o professor não lê imagens, como modelos locais.")}</p>
                </div>
                <ModelSelect
                  value={s.vision}
                  providers={pickable()}
                  inherit
                  flush={flush}
                  onChange={(v) => setS("vision", v)}
                  onConfigure={configure}
                />
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <div>
                  <h3>{t("Provedores")}</h3>
                  <p>{t("Onde os modelos rodam: na nuvem, com chave, ou no seu computador.")}</p>
                </div>
                <AddProvider onAdd={addProvider} />
              </div>
              <div class="prov-list">
                <For each={s.providers} fallback={<p class="empty-note">{t("Nenhum provedor. Adicione um para escolher modelos.")}</p>}>
                  {(p, i) => (
                    <ProviderRow
                      p={p}
                      open={expanded().has(p.id)}
                      onToggle={() => toggle(p.id)}
                      set={(patch) => setS("providers", i(), patch)}
                      onRemove={() => removeProvider(i())}
                      flush={flush}
                    />
                  )}
                </For>
              </div>
            </section>

            <Show when={stats()}>{(st) => <SpendCard stats={st()} unpriced={unpriced(s).length > 0} />}</Show>

            <section class="card">
              <div class="card-head">
                <div>
                  <h3>{t("Custos")}</h3>
                  <p>{t("Preço em dólares por milhão de tokens, usado para estimar o gasto de cada sessão. Modelos locais custam zero.")}</p>
                </div>
              </div>
              <div class="price-table">
                <div class="price-row head">
                  <span>{t("Modelo")}</span>
                  <span>{t("Entrada")}</span>
                  <span>{t("Saída")}</span>
                  <span />
                </div>
                <For each={priced()}>
                  {(m) => (
                    <div class="price-row">
                      <span class="mono">
                        {m}
                        <Show when={inUse().has(m)}>
                          <em>{t("em uso")}</em>
                        </Show>
                        <Show when={unpriced(s).includes(m)}>
                          <em class="missing">{t("sem preço definido")}</em>
                        </Show>
                      </span>
                      <For each={[0, 1]}>
                        {(k) => (
                          <label class="money">
                            <span>$</span>
                            <input
                              inputmode="decimal"
                              placeholder="—"
                              value={s.prices[m]?.[k] ?? (unpriced(s).includes(m) ? "" : 0)}
                              onInput={(e) => {
                                const cur = s.prices[m] ?? [0, 0];
                                const next: [number, number] = [cur[0], cur[1]];
                                next[k] = +e.currentTarget.value.replace(",", ".") || 0;
                                setS("prices", m, next);
                              }}
                            />
                          </label>
                        )}
                      </For>
                      <Show when={!inUse().has(m)} fallback={<span />}>
                        <button
                          class="icon-btn"
                          title={t("Remover preço")}
                          aria-label={t("Remover preço de {m}", { m })}
                          onClick={() => setS("prices", produce((p) => delete p[m]))}
                        >
                          <Icon name="x" size={14} />
                        </button>
                      </Show>
                    </div>
                  )}
                </For>
              </div>
            </section>
          </Show>
          </div>
        </div>
      </div>
    </div>
  );
}
