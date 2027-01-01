// Ctrl+K: one box for everything. Finds sessions, what was said in them, the
// ideas learned and the PDFs' pages; runs the app's actions; and when nothing
// fits, takes the words to the tutor as a new goal.
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount, type JSX } from "solid-js";
import { Presence } from "../lib/motion";
import { api, type SearchHits } from "../lib/ipc";
import { ago, navigate, newGoal, openSettings, pickPdf, reviewStats, sessions, setGoalDraft } from "../lib/store";
import { Icon, type IconName } from "./Icon";
import { msgCount, phaseOf, phaseText } from "./SessionsDrawer";
import { t } from "../lib/i18n";

/** Lowercase, without accents, like the backend's search. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** The backend marks matched words between \u0002 and \u0003. */
function Snippet(props: { text: string }) {
  const parts = () => props.text.split(/(\u0002[^\u0003]*\u0003)/).filter(Boolean);
  return <For each={parts()}>{(p) => (p.startsWith("\u0002") ? <mark>{p.slice(1, -1)}</mark> : p)}</For>;
}

/** Marks where each typed word appears in a short text found on this side. */
function Hl(props: { text: string; words: string[] }) {
  const parts = () => {
    const f = fold(props.text);
    const marks = new Array(props.text.length).fill(false);
    // NFD-folding keeps one character per character for Latin text, so positions line up.
    if (f.length === props.text.length) {
      for (const w of props.words) for (let k = f.indexOf(w); w && k >= 0; k = f.indexOf(w, k + w.length)) marks.fill(true, k, k + w.length);
    }
    const out: { t: string; m: boolean }[] = [];
    for (let i = 0; i < props.text.length; i++) {
      const last = out[out.length - 1];
      if (last && last.m === marks[i]) last.t += props.text[i];
      else out.push({ t: props.text[i], m: marks[i] });
    }
    return out;
  };
  return <For each={parts()}>{(p) => (p.m ? <mark>{p.t}</mark> : p.t)}</For>;
}

interface Action {
  label: string;
  icon: IconName;
  /** Other words people would type for it. */
  also: string;
  hint?: () => string | undefined;
  when?: () => boolean;
  run: () => void;
}

const ACTIONS: Action[] = [
  { label: t("Novo objetivo"), icon: "plus", also: t("nova sessao aprender comecar estudar"), hint: () => "Ctrl N", run: newGoal },
  {
    label: t("Revisar agora"),
    icon: "repeat",
    also: t("revisao flashcards lembrar memoria"),
    hint: () => (reviewStats()?.due ? t("{n} para hoje", { n: reviewStats()!.due }) : undefined),
    run: () => navigate({ name: "review" }),
  },
  { label: t("Importar PDF"), icon: "attach", also: t("material livro apostila arquivo enviar"), run: pickPdf },
  { label: t("Biblioteca"), icon: "book", also: t("pdfs materiais livros"), run: () => navigate({ name: "library" }) },
  { label: t("Grafo de conhecimento"), icon: "graph", also: t("ideias mapa conceitos"), run: () => navigate({ name: "graph" }) },
  { label: t("Ditado e microfone"), icon: "mic", also: t("configuracoes voz falar whisper"), run: () => openSettings("voice") },
  { label: t("Jeito do tutor"), icon: "settings", also: t("configuracoes idioma nivel estilo tutor"), run: () => openSettings("tutor") },
  { label: t("Leitura e fonte"), icon: "settings", also: t("configuracoes texto tamanho dislexia"), run: () => openSettings("reading") },
];

interface Item {
  key: string;
  group: string;
  run: () => void;
  view: () => JSX.Element;
}

export function QuickSearch() {
  const [q, setQ] = createSignal("");
  const [open, setOpen] = createSignal(false);
  const [sel, setSel] = createSignal(0);
  const [hits, setHits] = createSignal<SearchHits | null>(null);
  let input!: HTMLInputElement;
  let list: HTMLDivElement | undefined;

  const needle = () => q().trim();
  const words = () => fold(needle()).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  // Asks the backend shortly after typing stops; an answer to an older query is dropped.
  let asked = 0;
  createEffect(
    on(needle, (n) => {
      const mine = ++asked;
      if (!n) return setHits(null);
      const t = setTimeout(() => api.search(n).then((h) => mine === asked && setHits(h), () => {}), 90);
      onCleanup(() => clearTimeout(t));
    }),
  );

  const items = createMemo<Item[]>(() => {
    const n = needle();
    const w = words();
    const out: Item[] = [];
    const actions = ACTIONS.filter((a) => (a.when?.() ?? true) && w.every((x) => fold(`${a.label} ${a.also}`).includes(x)));

    if (!n) {
      for (const s of sessions().slice(0, 4))
        out.push({
          key: `s${s.id}`,
          group: t("Recentes"),
          run: () => navigate({ name: "session", id: s.id }),
          view: () => (
            <>
              <i class={`dot ${phaseOf(s)}`} />
              <span class="qs-main">
                <span class="qs-title">{s.title}</span>
                <span class="qs-sub">
                  {phaseText(s)} · {msgCount(s.message_count)} · {ago(s.updated_at)}
                </span>
              </span>
            </>
          ),
        });
    }
    for (const a of actions.slice(0, n ? 3 : ACTIONS.length))
      out.push({
        key: `a${a.label}`,
        group: t("Ações"),
        run: a.run,
        view: () => (
          <>
            <span class="qs-icon">
              <Icon name={a.icon} size={14} />
            </span>
            <span class="qs-main">
              <span class="qs-title">
                <Hl text={a.label} words={w} />
              </span>
            </span>
            <Show when={a.hint?.()}>{(h) => <span class="qs-hint">{h()}</span>}</Show>
          </>
        ),
      });

    const h = hits();
    if (n && h) {
      for (const s of h.sessions)
        out.push({
          key: `s${s.id}`,
          group: t("Sessões"),
          run: () => navigate({ name: "session", id: s.id }),
          view: () => (
            <>
              <span class="qs-icon">
                <Icon name="layers" size={14} />
              </span>
              <span class="qs-main">
                <span class="qs-title">
                  <Hl text={s.title} words={w} />
                </span>
                <span class="qs-sub">
                  <Hl text={s.goal} words={w} />
                </span>
              </span>
            </>
          ),
        });
      for (const m of h.messages)
        out.push({
          key: `m${m.id}`,
          group: t("Nas conversas"),
          run: () => navigate({ name: "session", id: m.session_id, focus: m.id }),
          view: () => (
            <>
              <span class="qs-icon">
                <Icon name={m.role === "user" ? "pen" : "thought"} size={14} />
              </span>
              <span class="qs-main">
                <span class="qs-snip">
                  <Snippet text={m.snippet} />
                </span>
                <span class="qs-sub">
                  {m.role === "user" ? t("Você") : t("Tutor")}{" "}{t("em {session_title}", { session_title: m.session_title })}
                </span>
              </span>
            </>
          ),
        });
      for (const i of h.ideas)
        out.push({
          key: `i${i.id}`,
          group: t("Ideias aprendidas"),
          run: () => navigate({ name: "graph", focus: i.id }),
          view: () => (
            <>
              <span class="qs-icon">
                <Icon name="graph" size={14} />
              </span>
              <span class="qs-main">
                <span class="qs-title">
                  <Hl text={i.label} words={w} />
                </span>
                <span class="qs-sub">
                  <Hl text={i.statement} words={w} />
                </span>
              </span>
            </>
          ),
        });
      for (const p of h.passages)
        out.push({
          key: `p${p.doc_id}:${p.page}:${p.snippet.length}`,
          group: t("Nos PDFs"),
          run: () => navigate({ name: "library", doc: p.doc_id, page: p.page }),
          view: () => (
            <>
              <span class="qs-icon">
                <Icon name="book" size={14} />
              </span>
              <span class="qs-main">
                <span class="qs-snip">
                  <Snippet text={p.snippet} />
                </span>
                <span class="qs-sub">
                  {t("{doc_title} · p. {page}", { doc_title: p.doc_title, page: p.page })}
                </span>
              </span>
            </>
          ),
        });
    }
    if (n)
      out.push({
        key: "ask",
        group: t("Tutor"),
        run: () => {
          setGoalDraft(n);
          newGoal();
        },
        view: () => (
          <>
            <span class="qs-icon ask">
              <Icon name="arrowRight" size={14} />
            </span>
            <span class="qs-main">
              <span class="qs-title">{t("Aprender sobre “{n}”", { n })}</span>
              <span class="qs-sub">{t("Começa uma sessão com o tutor")}</span>
            </span>
          </>
        ),
      });
    return out;
  });

  // A new list starts at the top; the selection follows the keys into view.
  createEffect(on(items, () => setSel(0)));
  createEffect(() => list?.querySelector(`[data-i="${sel()}"]`)?.scrollIntoView({ block: "nearest" }));

  function run(item: Item | undefined) {
    if (!item) return;
    setQ("");
    setOpen(false);
    input.blur();
    item.run();
  }

  onMount(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.focus();
        input.select();
      }
    };
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });

  const searching = () => !!needle() && hits() === null;
  const nothing = () => {
    const h = hits();
    return !!needle() && !!h && !h.sessions.length && !h.messages.length && !h.ideas.length && !h.passages.length;
  };

  return (
    <div class="qs">
      <label class="qs-field">
        <Icon name="search" size={15} />
        <input
          ref={input}
          placeholder={t("Buscar ou fazer algo")}
          aria-label={t("Buscar ou fazer algo")}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open()}
          aria-controls="qs-list"
          aria-activedescendant={open() && items().length ? `qs-${sel()}` : undefined}
          value={q()}
          onInput={(e) => {
            setQ(e.currentTarget.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel(Math.min(sel() + 1, items().length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel(Math.max(sel() - 1, 0));
            } else if (e.key === "Enter") run(items()[sel()]);
            else if (e.key === "Escape") e.currentTarget.blur();
          }}
        />
        <kbd aria-hidden="true">{t("Ctrl K")}</kbd>
      </label>
      <Presence when={open()}>
        <div class="qs-menu" ref={list} id="qs-list" role="listbox" tabindex="-1" aria-label={t("Buscar ou fazer algo")}>
          <For each={items()}>
            {(item, i) => (
              <>
                {/* What was searched comes before the way out to the tutor. */}
                <Show when={item.key === "ask"}>
                  <Show when={searching()}>
                    <p class="qs-empty">{t("Procurando…")}</p>
                  </Show>
                  <Show when={nothing()}>
                    <p class="qs-empty">{t("Nada nas sessões, nas conversas, nas ideias ou nos PDFs.")}</p>
                  </Show>
                </Show>
                <Show when={i() === 0 || items()[i() - 1].group !== item.group}>
                  <div class="qs-head" role="presentation">{item.group}</div>
                </Show>
                <button
                  role="option"
                  id={`qs-${i()}`}
                  // The arrows choose, from the field: Tab goes on to the screen.
                  tabindex="-1"
                  data-i={i()}
                  aria-selected={i() === sel()}
                  classList={{ on: i() === sel() }}
                  onMouseEnter={() => setSel(i())}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    run(item);
                  }}
                  // A click with no mouse behind it, from a screen reader.
                  onClick={(e) => e.detail === 0 && run(item)}
                >
                  {item.view()}
                </button>
              </>
            )}
          </For>
          <div class="qs-foot" aria-hidden="true">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd>{" "}{t("navegar")}
            </span>
            <span>
              <kbd>{t("Enter")}</kbd>{" "}{t("abrir")}
            </span>
            <span>
              <kbd>{t("Esc")}</kbd>{" "}{t("fechar")}
            </span>
          </div>
        </div>
      </Presence>
    </div>
  );
}
