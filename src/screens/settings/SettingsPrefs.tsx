// The tutor, reading, pen and voice tabs of the settings screen.
import { For, Show, createSignal, onMount, type JSX } from "solid-js";
import { Presence, glide } from "../../lib/motion";
import type { TutorArea, TutorLang, TutorPrefs } from "../../lib/ipc";
import { AREAS } from "../../lib/study/onboarding";
import { remindReviews, setRemindReviews } from "../../lib/study/reminder";
import {
  INK_SIZES,
  READ_FONTS,
  READ_SIZES,
  fontFamily,
  inkAutoOpen,
  inkGrid,
  inkPenOnly,
  inkPressure,
  inkSide,
  inkSize,
  loadFont,
  motion,
  readFont,
  readSize,
  readSpacing,
  readWidth,
  setInkAutoOpen,
  setInkGrid,
  setInkPenOnly,
  setInkPressure,
  setInkSide,
  setInkSize,
  setMotion,
  setReadFont,
  setReadSize,
  setReadSpacing,
  setReadWidth,
} from "../../lib/prefs";
import { ABOUT_MAX } from "../../lib/tutor/protocol";
import { VOICE_MODELS, downloadVoiceModel, downloads, refreshVoiceModels, setVoiceModel, voiceModel, voiceModels, voiceNeeds, voiceSetup } from "../../lib/dictation";
import { api, type VoiceModel } from "../../lib/ipc";
import { openSettings } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { createPopover } from "../../components/Popover";
import { UI_LANGS, lang, setLang, t, tx } from "../../lib/i18n";
import { REOPEN_SETTINGS } from "../../lib/store";

// ---------- controls ----------

interface Opt<T> {
  id: T;
  label: JSX.Element;
  /** Shown under the setting's name while this option is picked. */
  hint?: string;
  aria?: string;
}

function Choice<T extends string | number>(props: { value: T; options: Opt<T>[]; onChange(v: T): void; class?: string }) {
  return (
    <div class={`seg full ${props.class ?? ""}`} ref={glide} role="radiogroup">
      <For each={props.options}>
        {(o) => (
          <button role="radio" aria-checked={props.value === o.id} aria-label={o.aria} classList={{ on: props.value === o.id }} onClick={() => props.onChange(o.id)}>
            {o.label}
          </button>
        )}
      </For>
    </div>
  );
}

function Toggle(props: { on: boolean; label: string; onChange(v: boolean): void }) {
  return (
    <button class="switch" role="switch" aria-checked={props.on} aria-label={props.label} classList={{ on: props.on }} onClick={() => props.onChange(!props.on)}>
      <i />
    </button>
  );
}

function Row(props: { title: string; hint?: string; stack?: boolean; children: JSX.Element }) {
  return (
    <div class="set-row" classList={{ stack: props.stack }}>
      <div class="set-text">
        <b>{props.title}</b>
        <Show when={props.hint}>
          <p>{props.hint}</p>
        </Show>
      </div>
      <div class="set-ctl">{props.children}</div>
    </div>
  );
}

const hintOf = <T,>(opts: Opt<T>[], v: T) => opts.find((o) => o.id === v)?.hint;

// ---------- language ----------

/** The app's language. Changing it reloads the app, which comes back to this tab (App.tsx). */
export function LanguagePane() {
  const pick = (l: (typeof UI_LANGS)[number]["id"]) => {
    if (l === lang) return;
    try {
      sessionStorage.setItem(REOPEN_SETTINGS, "1");
    } catch {}
    setLang(l);
  };
  return (
    <section class="card">
      <div class="card-head">
        <div>
          <h2>{t("Idioma do app")}</h2>
          <p>{t("Menus, botões e mensagens. Ao trocar, o Saberi recarrega e volta para esta tela.")}</p>
        </div>
      </div>
      <Row title={t("Idioma")} hint={t("O idioma em que o tutor responde se escolhe em Tutor.")}>
        <Choice value={lang} options={UI_LANGS.map((l) => ({ id: l.id, label: <span lang={l.id}>{l.name}</span> }))} onChange={pick} />
      </Row>
    </section>
  );
}

// ---------- tutor ----------

const LANGS: { id: TutorLang; label: string; hint?: string }[] = [
  { id: "auto", label: t("Automático"), hint: t("o idioma em que você escreve") },
  { id: "pt-BR", label: t("Português (Brasil)") },
  { id: "pt-PT", label: t("Português (Portugal)") },
  { id: "en", label: t("English") },
  { id: "es", label: t("Español") },
  { id: "fr", label: t("Français") },
  { id: "de", label: t("Deutsch") },
  { id: "it", label: t("Italiano") },
];

/** A dropdown of a few named choices, the same box as the model picker. */
function Select<T extends string>(props: { value: T; options: { id: T; label: string; hint?: string }[]; onChange(v: T): void }) {
  const pop = createPopover();
  const cur = () => props.options.find((l) => l.id === props.value) ?? props.options[0];
  return (
    <div class="msel" ref={pop.ref}>
      <button class="msel-trigger" classList={{ open: pop.open() }} onClick={pop.toggle} aria-haspopup="listbox" aria-expanded={pop.open()}>
        <span class="msel-empty">{cur().label}</span>
        <Show when={cur().hint}>
          <span class="msel-hint">{cur().hint}</span>
        </Show>
        <Icon name="chevronDown" size={15} class="msel-chev" />
      </button>
      <Presence when={pop.open()}>
        <div class="menu lang-menu" role="listbox">
          <For each={props.options}>
            {(l) => (
              <button
                role="option"
                aria-selected={l.id === props.value}
                classList={{ on: l.id === props.value }}
                onClick={() => {
                  props.onChange(l.id);
                  pop.setOpen(false);
                }}
              >
                <span>{l.label}</span>
                <Show when={l.id === props.value} fallback={<Show when={l.hint}><span class="faint">{l.hint}</span></Show>}>
                  <Icon name="check" size={14} />
                </Show>
              </button>
            )}
          </For>
        </div>
      </Presence>
    </div>
  );
}

const LEVELS: Opt<TutorPrefs["level"]>[] = [
  { id: "simple", label: t("Simples"), hint: t("Linguagem do dia a dia, termos técnicos sempre explicados, mais analogias.") },
  { id: "standard", label: t("Padrão"), hint: t("Apresenta cada termo técnico com uma definição curta e depois usa.") },
  { id: "technical", label: t("Técnico"), hint: t("Vocabulário preciso e notação formal; pula o básico se você não mostrar dúvida.") },
];
const STYLES: Opt<TutorPrefs["style"]>[] = [
  { id: "socratic", label: t("Socrático"), hint: t("Conduz com perguntas: você dá cada passo e ele só confirma ou completa.") },
  { id: "balanced", label: t("Equilibrado"), hint: t("Pede um palpite, explica o passo e confere com uma pergunta.") },
  { id: "direct", label: t("Direto"), hint: t("Explica cada passo com um exemplo primeiro e depois confere com uma pergunta.") },
];
const LENGTHS: Opt<TutorPrefs["length"]>[] = [
  { id: "short", label: t("Curtas"), hint: t("Duas a quatro frases por mensagem.") },
  { id: "medium", label: t("Médias"), hint: t("Uma ideia por mensagem, em parágrafos curtos.") },
  { id: "long", label: t("Detalhadas"), hint: t("Alguns parágrafos com um exemplo resolvido.") },
];

export function TutorPane(props: { value: TutorPrefs; set(patch: Partial<TutorPrefs>): void }) {
  const v = () => props.value;
  return (
    <>
      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Como o tutor fala")}</h2>
            <p>{t("Vale para as próximas mensagens, inclusive nas sessões já abertas.")}</p>
          </div>
        </div>
        <Row title={t("Idioma das respostas")} hint={t("Independe do idioma do material: um livro em inglês pode ser ensinado em português.")}>
          <Select value={v().language} options={LANGS} onChange={(language) => props.set({ language })} />
        </Row>
        <Row title={t("Nível da explicação")} hint={hintOf(LEVELS, v().level)}>
          <Choice value={v().level} options={LEVELS} onChange={(level) => props.set({ level })} />
        </Row>
        <Row title={t("Jeito de ensinar")} hint={hintOf(STYLES, v().style)}>
          <Choice value={v().style} options={STYLES} onChange={(style) => props.set({ style })} />
        </Row>
        <Row title={t("Tamanho das mensagens")} hint={hintOf(LENGTHS, v().length)}>
          <Choice value={v().length} options={LENGTHS} onChange={(length) => props.set({ length })} />
        </Row>
        <Row title={t("Imagens da internet")} hint={t("Fotos e ilustrações livres do Wikimedia Commons nas explicações. Só o termo buscado sai do computador.")}>
          <Toggle on={v().images} label={t("Imagens da internet")} onChange={(images) => props.set({ images })} />
        </Row>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Sobre você")}</h2>
            <p>{t("O que você estuda, para quê e do que gosta. O tutor usa isso para escolher exemplos e o ponto de partida.")}</p>
          </div>
        </div>
        <Row title={t("Estudo para")} hint={t("Escolhe as ideias de objetivo da tela inicial.")}>
          <Select
            value={v().area}
            options={[{ id: "" as TutorArea, label: t("Não escolhido") }, ...AREAS]}
            onChange={(area) => props.set({ area })}
          />
        </Row>
        <Row title={t("O que o tutor deve saber")} stack>
          <div class="about-field">
            <textarea
              rows="4"
              maxLength={ABOUT_MAX}
              aria-label={t("O que o tutor deve saber")}
              placeholder={t("Ex.: Faço engenharia elétrica, 3º semestre. Tenho prova de cálculo em dezembro. Entendo melhor com exemplos de circuitos e de música.")}
              value={v().about}
              onInput={(e) => props.set({ about: e.currentTarget.value })}
            />
            <span class="about-count" classList={{ full: v().about.length >= ABOUT_MAX }}>
              {v().about.length}/{ABOUT_MAX}
            </span>
          </div>
        </Row>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Lembretes")}</h2>
          </div>
        </div>
        <Row title={t("Avisar das revisões")} hint={t("Uma notificação por dia, a partir das 9h, quando houver ideias para revisar e o Saberi estiver em segundo plano.")}>
          <Toggle on={remindReviews()} label={t("Avisar das revisões")} onChange={setRemindReviews} />
        </Row>
      </section>
    </>
  );
}

// ---------- reading ----------

const WIDTHS: Opt<ReturnType<typeof readWidth>>[] = [
  { id: "narrow", label: t("Estreita"), hint: t("Linhas curtas, mais fáceis de acompanhar.") },
  { id: "normal", label: t("Normal"), hint: t("Cerca de 70 caracteres por linha.") },
  { id: "wide", label: t("Larga"), hint: t("Mais texto por linha; bom para tabelas e fórmulas longas.") },
];
const SPACINGS: Opt<ReturnType<typeof readSpacing>>[] = [
  { id: "compact", label: t("Compacto") },
  { id: "normal", label: t("Normal") },
  { id: "airy", label: t("Amplo") },
];
const MOTIONS: Opt<ReturnType<typeof motion>>[] = [
  { id: "system", label: t("Como o sistema"), hint: t("Reduz só se o sistema operacional pedir.") },
  { id: "reduce", label: t("Reduzir"), hint: t("Para o orb e tira as transições do app.") },
];

export function ReadingPane() {
  // The picker shows each face in itself, so all of them load here.
  onMount(() => READ_FONTS.forEach((f) => loadFont(f.id)));
  const sizes: Opt<number>[] = READ_SIZES.map((n, i) => ({
    id: n,
    label: <span style={{ "font-size": `${11 + i * 1.6}px` }}>{t("A")}</span>,
    aria: `${n}%`,
  }));

  return (
    <>
      <section class="card read-preview" aria-label={t("Prévia")}>
        <span class="read-preview-tag">{t("Prévia")}</span>
        <div class="msg assistant">
          <div class="md">
            <p>
              {tx("A derivada de {f} em {a} é a inclinação da reta tangente ao gráfico nesse ponto {cite}. Se a reta sobe rápido, a função está crescendo rápido ali.", {
                f: <i>f</i>,
                a: <i>a</i>,
                cite: <span class="cite">{t("(p. 42)")}</span>,
              })}
            </p>
            <p>{t("Antes de continuar: o que você acha que acontece com a inclinação no topo de uma parábola?")}</p>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Texto das lições")}</h2>
            <p>{t("Muda as mensagens do tutor e as questões. O resto do app fica igual.")}</p>
          </div>
        </div>
        <Row title={t("Tamanho do texto")} hint={t("{readSize}% do tamanho normal.", { readSize: readSize() })}>
          <Choice class="sizes" value={readSize()} options={sizes} onChange={setReadSize} />
        </Row>
        <Row title={t("Fonte")} stack>
          <div class="font-grid" role="radiogroup">
            <For each={READ_FONTS}>
              {(f) => (
                <button role="radio" aria-checked={readFont() === f.id} classList={{ on: readFont() === f.id }} onClick={() => setReadFont(f.id)}>
                  <b style={{ "font-family": fontFamily(f.id) }}>{t("Aa Bb 123")}</b>
                  <span>{f.label}</span>
                  <small>{f.hint}</small>
                </button>
              )}
            </For>
          </div>
        </Row>
        <Row title={t("Largura da coluna")} hint={hintOf(WIDTHS, readWidth())}>
          <Choice value={readWidth()} options={WIDTHS} onChange={setReadWidth} />
        </Row>
        <Row title={t("Espaço entre linhas")}>
          <Choice value={readSpacing()} options={SPACINGS} onChange={setReadSpacing} />
        </Row>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Movimento")}</h2>
          </div>
        </div>
        <Row title={t("Animações")} hint={hintOf(MOTIONS, motion())}>
          <Choice value={motion()} options={MOTIONS} onChange={setMotion} />
        </Row>
      </section>
    </>
  );
}

// ---------- pen ----------

export function PenPane() {
  const sizes: Opt<number>[] = INK_SIZES.map((n, i) => ({
    id: n,
    label: <i class="size-dot" style={{ width: `${n * 2}px`, height: `${n * 2}px` }} />,
    aria: [t("Fina"), t("Média"), t("Grossa")][i],
  }));
  return (
    <>
      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Quadro")}</h2>
            <p>{t("O painel onde você resolve à mão. Essas escolhas ficam neste computador.")}</p>
          </div>
        </div>
        <Row
          title={t("Lado do quadro")}
          hint={
            inkSide() === "left"
              ? t("À esquerda: para quem escreve com a mão esquerda direto na tela, a mão não cobre a conversa.")
              : t("À direita da conversa.")
          }
        >
          <Choice
            value={inkSide()}
            options={[
              { id: "left", label: t("Esquerda") },
              { id: "right", label: t("Direita") },
            ]}
            onChange={setInkSide}
          />
        </Row>
        <Row title={t("Abrir sozinho")} hint={t("Abre o quadro quando o tutor pede uma resposta à mão.")}>
          <Toggle on={inkAutoOpen()} label={t("Abrir sozinho")} onChange={setInkAutoOpen} />
        </Row>
        <Row title={t("Grade")} hint={t("Quadriculado de fundo. Também dá para alternar com G no quadro.")}>
          <Toggle on={inkGrid()} label={t("Grade")} onChange={setInkGrid} />
        </Row>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Caneta")}</h2>
          </div>
        </div>
        <Row title={t("Espessura padrão")} hint={t("No quadro, [ e ] trocam a espessura.")}>
          <Choice class="sizes" value={inkSize()} options={sizes} onChange={setInkSize} />
        </Row>
        <Row title={t("Sensível à pressão")} hint={t("O traço engrossa quanto mais força você faz. Desligue se a caneta deixar traços falhados.")}>
          <Toggle on={inkPressure()} label={t("Sensível à pressão")} onChange={setInkPressure} />
        </Row>
        <Row
          title={t("Ignorar a palma da mão")}
          hint={t("O toque com dedo ou palma move o quadro em vez de riscar. Depois que você usa a caneta, isso já vale até sair da sessão; ligue para valer sempre.")}
        >
          <Toggle on={inkPenOnly()} label={t("Ignorar a palma da mão")} onChange={setInkPenOnly} />
        </Row>
      </section>
    </>
  );
}

// ---------- voice ----------

const mb = (b: number) => `${Math.round(b / 1_000_000)} MB`;

export function VoicePane() {
  const [error, setError] = createSignal<string | null>(null);
  onMount(refreshVoiceModels);
  const status = (id: VoiceModel) => voiceModels().find((m) => m.id === id);

  async function get(id: VoiceModel) {
    setError(null);
    try {
      await downloadVoiceModel(id);
    } catch (e) {
      setError(String(e));
    }
  }

  async function pick(id: VoiceModel) {
    setVoiceModel(id);
    for (const need of voiceNeeds(id)) if (!status(need)?.installed) get(need);
  }

  async function remove(id: VoiceModel) {
    await api.dictationRemove(id).catch((e) => setError(String(e)));
    refreshVoiceModels();
  }

  return (
    <>
      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Modelo de voz")}</h2>
            <p>{t("O ditado transforma sua fala em texto com o Whisper, rodando neste computador. O áudio não sai daqui e não fica guardado.")}</p>
            <Show
              when={voiceSetup()?.gpu}
              fallback={
                <p>
                  {t("Roda no processador. O texto aparece enquanto você fala, escrito pelo Rápido, e a cada pausa o modelo escolhido revisa o trecho. Por isso o Rápido é baixado junto.")}
                </p>
              }
            >
              {(gpu) => <p>{t("Roda na placa de vídeo ({gpu}): o modelo escolhido escreve o texto enquanto você fala.", { gpu: gpu() })}</p>}
            </Show>
          </div>
        </div>
        <div class="voice-models" role="radiogroup" aria-label={t("Modelo de voz")}>
          <For each={VOICE_MODELS}>
            {(m) => {
              const st = () => status(m.id);
              const got = () => downloads()[m.id];
              return (
                <div class="voice-model" classList={{ on: voiceModel() === m.id }}>
                  <button class="voice-pick" role="radio" aria-checked={voiceModel() === m.id} onClick={() => pick(m.id)}>
                    <i class="radio" />
                    <span>
                      <b>
                        {m.label}
                        <Show when={st()}>{(x) => <em>{mb(x().bytes)}</em>}</Show>
                        <Show when={voiceSetup()?.recommended === m.id}>
                          <em class="voice-rec">{t("Recomendado aqui")}</em>
                        </Show>
                      </b>
                      <span>{m.hint}</span>
                    </span>
                  </button>
                  <div class="voice-state">
                    <Show
                      when={got() === undefined}
                      fallback={
                        <span class="voice-progress" aria-label={t("Baixando")}>
                          <span class="bar">
                            <i style={{ width: `${st() ? ((got() ?? 0) / st()!.bytes) * 100 : 0}%` }} />
                          </span>
                          {st() ? Math.floor(((got() ?? 0) / st()!.bytes) * 100) : 0}%
                        </span>
                      }
                    >
                      <Show
                        when={st()?.installed}
                        fallback={
                          <button class="btn" onClick={() => get(m.id)}>
                            {t("Baixar")}
                          </button>
                        }
                      >
                        <span class="voice-ok">
                          <Icon name="check" size={14} />
                          {t("Baixado")}
                        </span>
                        <button class="icon-btn" title={t("Apagar do computador")} aria-label={t("Apagar o modelo {label}", { label: m.label })} onClick={() => remove(m.id)}>
                          <Icon name="trash" size={14} />
                        </button>
                      </Show>
                    </Show>
                  </div>
                </div>
              );
            }}
          </For>
        </div>
        <Show when={error()}>
          <p class="set-warn">{error()}</p>
        </Show>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2>{t("Como ditar")}</h2>
            <p>{t("Use o botão de microfone ao lado de cada campo de texto. O texto entra onde está o cursor, enquanto você fala.")}</p>
          </div>
        </div>
        <Row title={t("Atalho")} hint={t("Com o cursor no campo, Ctrl+M começa e termina o ditado. Esc cancela.")}>
          <kbd>{t("Ctrl M")}</kbd>
        </Row>
        <Row title={t("Idioma")} hint={t("O mesmo das respostas do tutor. Em automático, o do sistema.")}>
          <button class="btn" onClick={() => openSettings("tutor")}>
            {t("Mudar no Tutor")}
          </button>
        </Row>
      </section>
    </>
  );
}
