// Connecting the tutor, in place of the home screen while it can't answer through Claude Code:
// installing it (Anthropic's own installer) and signing in on the browser, both from here, so no
// one needs a terminal. A key or a local model instead is in Settings › Models.
import { For, Match, Show, Switch, createSignal, onCleanup } from "solid-js";
import { api } from "../../lib/ipc";
import { claude, openSettings, refreshClaude } from "../../lib/store";
import { Icon } from "../../components/Icon";
import { t } from "../../lib/i18n";

type Step = "idle" | "checking" | "installing" | "login";

export function Connect() {
  const [step, setStep] = createSignal<Step>("idle");
  const [log, setLog] = createSignal<string[]>([]);
  const [url, setUrl] = createSignal("");
  const [code, setCode] = createSignal("");
  const [error, setError] = createSignal("");
  const [copied, setCopied] = createSignal(false);

  const found = () => !!claude()?.found;
  const say = (line: string) => setLog((l) => [...l, line].slice(-6));
  const fail = (e: unknown) => setError(String(e instanceof Error ? e.message : e));

  async function check() {
    setError("");
    setStep("checking");
    await refreshClaude();
    setStep("idle");
  }

  async function install() {
    setError("");
    setLog([]);
    setStep("installing");
    try {
      await api.claudeInstall(say);
      await refreshClaude();
      setStep("idle");
      // Installed: signing in is the next thing to do.
      if (claude()?.found && !claude()?.logged_in) login();
    } catch (e) {
      fail(e);
      setStep("idle");
    }
  }

  async function login() {
    setError("");
    setUrl("");
    setCode("");
    setLog([]);
    setStep("login");
    try {
      const ok = await api.claudeLogin((e) => (e.type === "url" ? setUrl(e.url) : say(e.text)));
      if (step() !== "login") return; // cancelled
      await refreshClaude();
      if (!ok) setError(t("O login não terminou. Tente de novo."));
    } catch (e) {
      fail(e);
    } finally {
      setStep("idle");
    }
  }

  function cancel() {
    setStep("idle");
    api.claudeLoginCancel();
  }
  onCleanup(() => step() === "login" && api.claudeLoginCancel());

  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* the address is on screen to select */
    }
  }

  return (
    <div class="welcome connect">
      <h1>{t("Conecte o tutor")}</h1>
      <p class="lede">{t("O Saberi ensina usando o Claude do seu plano. São dois passos, e os dois acontecem aqui.")}</p>

      <div class="connect-box">
        <ol class="connect-steps">
          <li classList={{ done: found() }}>
            <span class="connect-dot">{found() ? <Icon name="check" size={12} /> : "1"}</span>
            <div>
              <b>{found() ? t("Claude Code instalado") : t("Instalar o Claude Code")}</b>
              <p>
                {found()
                  ? [claude()?.version && t("Versão {x}", { x: claude()!.version }), claude()?.path].filter(Boolean).join(", ")
                  : t("Não achei o Claude Code neste computador. O Saberi roda o instalador oficial da Anthropic para você.")}
              </p>
            </div>
          </li>
          <li classList={{ now: found() }}>
            <span class="connect-dot">2</span>
            <div>
              <b>{step() === "login" ? t("Entre na sua conta no navegador") : t("Entrar com a sua conta Claude")}</b>
              <p>
                {step() === "login"
                  ? t("Abri a página de login. Quando você terminar lá, esta tela continua sozinha.")
                  : t("Abre o navegador para você entrar. Precisa de um plano Pro ou Max.")}
              </p>
            </div>
          </li>
        </ol>

        <Show when={step() === "installing" || (step() === "login" && log().length && !url())}>
          <pre class="connect-log" aria-live="polite">
            {step() === "installing" ? t("Instalando…") : t("Esperando o login…")}
            <For each={log()}>{(l) => "\n" + l}</For>
          </pre>
        </Show>

        <Show when={step() === "login" && url()}>
          <div class="connect-log">
            {t("O navegador não abriu? Abra este endereço e entre:")}
            <span class="connect-url">{url()}</span>
          </div>
          <div class="connect-code">
            <input
              id="connect-code"
              placeholder={t("Se a página mostrar um código, cole aqui")}
              value={code()}
              onInput={(e) => setCode(e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && code().trim() && api.claudeLoginCode(code()).catch(fail)}
            />
            <button class="btn small" disabled={!code().trim()} onClick={() => api.claudeLoginCode(code()).catch(fail)}>
              {t("Enviar código")}
            </button>
          </div>
        </Show>

        <Show when={error()}>
          <p class="connect-error" role="alert">
            {error()}
          </p>
        </Show>

        <div class="connect-actions">
          <Switch>
            <Match when={step() === "login"}>
              <Show when={url()}>
                <button class="btn" onClick={copy}>
                  <Icon name={copied() ? "check" : "fileText"} size={14} />
                  {copied() ? t("Copiado") : t("Copiar endereço")}
                </button>
              </Show>
              <button class="btn ghost" onClick={cancel}>
                {t("Cancelar")}
              </button>
            </Match>
            <Match when={!found()}>
              <button class="btn primary" disabled={step() !== "idle"} onClick={install}>
                <Icon name="download" size={14} />
                {step() === "installing" ? t("Instalando…") : t("Instalar o Claude Code")}
              </button>
              <button class="btn ghost" disabled={step() !== "idle"} onClick={check}>
                {step() === "checking" ? t("Verificando…") : t("Já instalei, verificar de novo")}
              </button>
            </Match>
            <Match when={found()}>
              <button class="btn primary" disabled={step() !== "idle"} onClick={login}>
                <Icon name="user" size={14} />
                {t("Entrar com a sua conta Claude")}
              </button>
              <button class="btn ghost" disabled={step() !== "idle"} onClick={check}>
                {step() === "checking" ? t("Verificando…") : t("Já entrei, verificar de novo")}
              </button>
            </Match>
          </Switch>
        </div>
      </div>

      <div class="connect-or">{t("ou")}</div>
      <div class="connect-alts">
        <button class="welcome-area" onClick={() => openSettings("models")}>
          <i class="tile">
            <Icon name="key" size={15} />
          </i>
          <span>
            <b>{t("Usar uma chave de API")}</b>
            <span>{t("Anthropic, OpenAI, OpenRouter, Gemini…")}</span>
          </span>
        </button>
        <button class="welcome-area" onClick={() => openSettings("models")}>
          <i class="tile">
            <Icon name="layers" size={15} />
          </i>
          <span>
            <b>{t("Usar um modelo local")}</b>
            <span>{t("Ollama ou LM Studio, nada sai do computador")}</span>
          </span>
        </button>
      </div>
      <p class="welcome-note">{t("As duas opções abrem Configurações › Modelos.")}</p>
    </div>
  );
}
