<!--
  The page's opening. On the left, the question and the goal box, drawn like the app's: the
  examples type themselves, and sending one leads to the download. On the right, the tutor
  stands under a light, and in front of it lies the lesson it's about to give, drawn as the app
  draws it: the board and the lesson map behind, and in front the question it asks before
  explaining. That one is real too: pick an answer and the tutor reacts and replies.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import Icon from "./Icon.svelte";
  import Pen from "./Pen.svelte";
  import Mascot, { type Mood } from "./Mascot.svelte";
  import { useI18n } from "./i18n";
  import { REPO } from "./site";

  const { t, home } = useI18n();
  const h = t.hero;
  const GOALS = h.goals;

  type Tone = "green" | "red" | "sun";
  /** Right, nearly, and not yet: the colour the bubble fills with and the face the tutor makes. */
  const ANSWERS = h.ask.answers.map((a, i) => ({ ...a, key: "ABC"[i], ...([
    { tone: "green", mood: "happy" },
    { tone: "red", mood: "worried" },
    { tone: "sun", mood: "love" },
  ] as { tone: Tone; mood: Mood }[])[i] }));
  type Answer = (typeof ANSWERS)[number];
  /** Held, held, being learned now (white, as on the app's map), and asking for review. */
  const MAP = h.map.rows.map(([name, state], i) => ({ name, state, tone: (["green", "green", "now", "red"] as const)[i] }));

  let look = $state<[number, number]>([0, 0]);
  let mood = $state<Mood>("idle");
  let picked = $state.raw<Answer | null>(null);
  let typed = $state("");
  let goal = $state("");
  let focused = $state(false);
  let face: HTMLDivElement;

  const pick = (a: Answer) => {
    picked = a;
    mood = a.mood;
  };
  const unpick = () => {
    picked = null;
    mood = "idle";
  };
  /** The tutor's face follows the way in while nothing has been answered. */
  const hover = (m: Mood) => {
    if (!picked) mood = m;
  };

  /** The app runs on the learner's computer: the box leads to where to get it. */
  const start = (e?: SubmitEvent) => {
    e?.preventDefault();
    document.getElementById("download")?.scrollIntoView({ behavior: "smooth" });
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) start();
  };

  onMount(() => {
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const move = (e: PointerEvent) => {
      const r = face.getBoundingClientRect();
      look = [clamp((e.clientX - r.left - r.width / 2) / 420), clamp(-(e.clientY - r.top - r.height / 2) / 320)];
    };
    window.addEventListener("pointermove", move);

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      typed = GOALS[0];
      return () => window.removeEventListener("pointermove", move);
    }
    // Types a goal, holds it, erases it, then the next.
    let goal = 0;
    let i = 0;
    let erasing = false;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const g = GOALS[goal];
      if (!erasing) {
        typed = g.slice(0, ++i);
        if (i === g.length) {
          erasing = true;
          timer = setTimeout(step, 1900);
          return;
        }
        timer = setTimeout(step, 38 + Math.random() * 50);
      } else {
        typed = g.slice(0, --i);
        if (i === 0) {
          erasing = false;
          goal = (goal + 1) % GOALS.length;
          timer = setTimeout(step, 450);
          return;
        }
        timer = setTimeout(step, 14);
      }
    };
    timer = setTimeout(step, 900);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
    };
  });
</script>

<section class="hero">
  <div class="hero-in wrap">
    <div class="copy">
      <h1>
        {@html h.title.before}
        <span class="nb"><span class="hl" data-word={h.title.word}>{h.title.word}</span>{h.title.after}</span>
      </h1>
      <p class="lede">{h.lede}</p>

      <form class="prompt" class:focused onsubmit={start}>
        <div class="field">
          <textarea
            bind:value={goal}
            rows="2"
            maxlength="500"
            aria-label={h.goalLabel}
            onkeydown={key}
            onfocus={() => (focused = true)}
            onblur={() => (focused = false)}
          ></textarea>
          {#if !goal}
            <span class="ghost" aria-hidden="true">{typed}{#if !focused}<i class="caret"></i>{/if}</span>
          {/if}
        </div>
        <div class="prompt-bar">
          <span class="chip" aria-hidden="true"><Icon name="book" size={13} /> {h.pdfs}</span>
          <span class="grow"></span>
          <button class="send" type="submit" aria-label={h.send}><Icon name="send" size={15} /></button>
        </div>
      </form>

      <div class="cta">
        <div class="cta-row">
          <a class="btn primary key" href="{home}#download" onpointerenter={() => hover("excited")} onpointerleave={() => hover("idle")}>
            {h.start}
            <Icon name="download" size={15} />
          </a>
          <a class="btn ghost-btn" href={REPO}>{h.github}</a>
        </div>
        <p class="note">{h.note}</p>
      </div>
    </div>

    <div class="stage">
      <div class="beam" aria-hidden="true"></div>
      <div class="face" bind:this={face}>
        <Mascot size={208} {mood} {look} />
      </div>
      <div class="pool" aria-hidden="true"></div>

      <div class="deck">
        <!-- Behind: what comes later in the lesson. -->
        <div class="card board" aria-hidden="true">
          <span class="tag"><Icon name="pen" size={12} /> {h.board}</span>
          <svg viewBox="0 0 270 80" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <!-- f'(x) = cos(x²) · 2x, written by hand, with the inner derivative's part circled -->
            <path d="M18 52c4-14 6-28 12-34 3-3 7-2 6 3M14 34h18" />
            <path d="M40 20l-2 8" />
            <path d="M52 22c-6 8-6 26 0 34M58 30l12 20M70 30l-12 20M76 22c6 8 6 26 0 34" />
            <path d="M90 36h16M90 44h16" />
            <path d="M132 34c-8-4-14 4-12 12 2 6 9 6 12 2M140 38c-6 0-8 10-2 12 6 2 9-8 3-12M156 34c-4-2-8 2-5 6s3 9-3 9" />
            <path d="M170 24c-6 8-6 24 0 32M176 32l10 16M186 32l-10 16M190 24c2-3 7-3 7 1 0 3-6 7-7 9h8" />
            <path d="M204 24c6 8 6 24 0 32" />
            <circle cx="218" cy="41" r="1.6" fill="currentColor" />
            <path d="M232 34c2-4 10-4 10 1 0 5-10 10-11 14h13M252 34l10 16M262 34l-10 16" />
            <path class="circled" d="M126 22c22-8 76-8 84 6 6 14-40 24-70 20-20-3-26-14-14-22" />
          </svg>
        </div>
        <div class="card map" aria-hidden="true">
          <span class="tag"><Icon name="graph" size={12} /> {h.map.tag}</span>
          <ul>
            {#each MAP as m}
              <li><i class="pip {m.tone}"></i>{m.name}<em class={m.tone}>{m.state}</em></li>
            {/each}
          </ul>
        </div>

        <!-- In front: the question it asks first. -->
        <div class="card ask" role="group" aria-label={h.ask.label}>
          <span class="tag"><Icon name="target" size={12} /> {h.ask.tag}</span>
          <p class="q">{@html h.ask.question}</p>
          <div class="opts">
            {#each ANSWERS as a}
              <button
                class="opt {a.tone}"
                class:on={picked === a}
                class:off={picked && picked !== a}
                aria-pressed={picked === a}
                onclick={() => pick(a)}
              >
                <span class="dot">{a.key}</span>
                <span>{@html a.text}</span>
                {#if picked === a && a.tone !== "sun"}<Pen kind={a.tone === "green" ? "right" : "wrong"} />{/if}
              </button>
            {/each}
          </div>
          <p class="reply" class:shown={picked} aria-live="polite">
            {#if picked}
              <span>{picked.reply}</span>
              <button class="again" onclick={unpick}>{h.ask.again}</button>
            {/if}
          </p>
        </div>
      </div>
    </div>
  </div>
</section>

<style>
  .hero {
    overflow: hidden;
  }
  .hero-in {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    gap: 48px;
    min-height: min(780px, calc(100svh - 64px));
    padding: 8px 0 72px;
  }

  h1 {
    font: 700 clamp(44px, 6vw, 86px) / 0.94 var(--display);
    letter-spacing: -0.035em;
    text-transform: uppercase;
    text-wrap: initial;
  }
  .nb {
    white-space: nowrap;
  }
  /* The marca-texto: a yellow bar slides under the word while a dark copy of the word is
     uncovered at the same pace, so the letters turn to ink exactly where the yellow has passed.
     (Not background-clip: text, which some browsers ignore per layer, leaving a dark block.) */
  .hl {
    position: relative;
    display: inline-block;
    isolation: isolate;
    padding: 0 0.14em;
    margin: 0 0.04em;
    /* Once the ink covers it, the chalk copy goes, so no light edge shows around the letters. */
    animation: covered 0s 1.05s forwards;
  }
  @keyframes covered {
    to {
      color: transparent;
    }
  }
  .hl::before,
  .hl::after {
    animation: 0.7s 0.35s cubic-bezier(0.6, 0, 0.2, 1) both;
  }
  .hl::before {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 0.06em 0 -0.03em;
    border-radius: 0.06em 0.18em 0.08em 0.2em;
    background: var(--sun);
    transform-origin: left;
    animation-name: bar;
  }
  .hl::after {
    content: attr(data-word);
    position: absolute;
    inset: 0;
    padding: inherit;
    color: var(--on-hl);
    animation-name: ink;
  }
  @keyframes bar {
    from {
      transform: scaleX(0);
    }
  }
  @keyframes ink {
    from {
      clip-path: inset(0 100% 0 0);
    }
    to {
      clip-path: inset(0 0 0 0);
    }
  }
  .lede {
    margin-top: 22px;
    max-width: 30ch;
    font-size: 19px;
    line-height: 1.45;
    color: var(--fg-2);
  }

  /* The goal box, drawn like the app's, and as real. */
  .prompt {
    display: block;
    width: min(520px, 100%);
    margin-top: 34px;
    border-radius: 8px;
    border: 1px solid var(--edge);
    background: var(--surface);
    box-shadow: 0 24px 60px #0000008a;
    transition:
      border-color 0.2s,
      box-shadow 0.2s;
  }
  .prompt:hover {
    border-color: #4a4a55;
  }
  .prompt.focused {
    border-color: var(--edge-on);
    box-shadow:
      0 24px 60px #0000008a,
      0 0 0 4px #ffffff0a;
  }
  .field {
    position: relative;
  }
  textarea,
  .ghost {
    display: block;
    width: 100%;
    min-height: 58px;
    padding: 16px 18px 2px;
    font: inherit;
    font-size: 16px;
    line-height: 1.5;
  }
  textarea {
    position: relative;
    z-index: 1;
    resize: none;
    border: 0;
    outline: 0;
    color: var(--fg);
    background: transparent;
    caret-color: var(--fg);
  }
  /* The examples typing themselves, until there's something real; quieter while the box has the cursor. */
  .ghost {
    position: absolute;
    inset: 0;
    color: var(--fg-2);
    pointer-events: none;
    transition: color 0.2s;
  }
  .focused .ghost {
    color: var(--faint);
  }
  .caret {
    display: inline-block;
    width: 2px;
    height: 1.1em;
    margin-left: 1px;
    vertical-align: -3px;
    background: var(--fg-2);
    animation: blink 1s steps(1) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0;
    }
  }
  .prompt-bar {
    display: flex;
    align-items: center;
    padding: 8px 10px 10px 12px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 10px;
    border-radius: 5px;
    font-size: 12.5px;
    color: var(--muted);
    border: 1px solid var(--line-2);
  }
  .grow {
    flex: 1;
  }
  .send {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: 6px;
    color: var(--on-hl);
    background: var(--fg);
    transition: transform 0.15s;
  }
  .send:hover {
    transform: translateX(2px);
  }
  .send:focus-visible {
    outline: 2px solid var(--fg);
    outline-offset: 3px;
  }

  .cta {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
    margin-top: 26px;
  }
  /* The way in, as a key you press: a lip underneath that it sinks into. */
  .key {
    height: 50px;
    padding: 0 22px;
    border-radius: 6px;
    font-size: 15px;
    font-weight: 700;
    box-shadow:
      inset 0 -4px 0 #b7b5ad,
      0 6px 18px #00000066;
    transition:
      transform 0.12s,
      box-shadow 0.12s,
      background 0.15s;
  }
  .key:hover {
    transform: none;
  }
  .key:active {
    transform: translateY(2px);
    box-shadow:
      inset 0 -2px 0 #b7b5ad,
      0 3px 10px #00000066;
  }
  .note {
    font: 500 12px/1.5 var(--mono);
    color: var(--faint);
  }
  .cta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .ghost-btn {
    height: 50px;
    padding: 0 20px;
    border-radius: 6px;
    border: 1px solid var(--line-2);
    color: var(--fg-2);
  }
  .ghost-btn:hover {
    border-color: #525258;
    color: var(--fg);
  }

  /* ---- the stage: one light from above, the tutor standing in it ---- */
  .stage {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: 12px;
  }
  /* Blurred as a whole so the cone's edges go soft; the cone itself is the ::before, with fine
     noise so the faint gradient doesn't band. */
  .beam {
    position: absolute;
    top: -150px;
    left: 50%;
    width: 600px;
    height: 540px;
    transform: translateX(-50%);
    filter: blur(18px);
    pointer-events: none;
  }
  .beam::before {
    content: "";
    position: absolute;
    inset: 0;
    background:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.06'/%3E%3C/svg%3E"),
      linear-gradient(transparent, #ffffff16 22%, #ffffff09 70%, transparent);
    clip-path: polygon(42% 0, 58% 0, 90% 100%, 10% 100%);
  }
  .face {
    position: relative;
    z-index: 1;
  }
  .pool {
    width: 300px;
    height: 46px;
    margin-top: -26px;
    border-radius: 50%;
    background: radial-gradient(closest-side, #ffffff1c, #ffffff08 60%, transparent);
  }

  /* The lesson in front of it, fanned like cards on a desk. */
  .deck {
    position: relative;
    width: min(400px, 100%);
    margin-top: 4px;
  }
  .card {
    border-radius: 8px;
    background: var(--surface);
    box-shadow: var(--slip);
  }
  .card :global(i) {
    font-family: "Times New Roman", serif;
    font-size: 1.08em;
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    color: var(--faint);
  }
  .board,
  .map {
    position: absolute;
    top: -34px;
    width: 240px;
    padding: 12px 14px 10px;
  }
  .board {
    left: -150px;
    transform: rotate(-7deg);
    background:
      radial-gradient(#ffffff0d 1px, transparent 1px) 0 0 / 14px 14px,
      #0b0b0d;
    color: #f0efeb;
  }
  .board svg {
    display: block;
    width: 100%;
    margin-top: 4px;
  }
  .circled {
    stroke: var(--sun);
    stroke-width: 2;
    opacity: 0.9;
  }
  .map {
    right: -150px;
    transform: rotate(6deg);
  }
  .map ul {
    margin: 10px 0 2px;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 7px;
  }
  .map li {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12.5px;
    color: var(--fg-2);
  }
  .pip {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .map em {
    margin-left: auto;
    font-size: 12px;
    font-style: normal;
  }
  .map em::first-letter {
    text-transform: uppercase;
  }
  .pip.green {
    background: var(--green);
  }
  .pip.now {
    background: var(--fg);
  }
  .pip.red {
    background: var(--red);
  }
  .map em.green {
    color: var(--green);
  }
  .map em.now {
    color: var(--fg);
  }
  .map em.red {
    color: var(--red);
  }

  .ask {
    position: relative;
    z-index: 2;
    margin-top: 78px;
    padding: 16px 16px 14px;
    box-shadow: var(--slip), 0 30px 70px #000000a0;
  }
  .q {
    margin: 8px 0 12px;
    font-size: 17px;
    font-weight: 700;
  }
  .opts {
    display: grid;
    gap: 9px;
  }
  /* Answers as the app's: keys with a cartão-resposta bubble, which fills in the colour of what it
     means, and the teacher's pen beside the one picked. */
  .opt {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 44px;
    padding: 0 12px 0 8px;
    border-radius: 6px;
    font-size: 14.5px;
    font-weight: 600;
    text-align: left;
    color: var(--fg-2);
    background: var(--surface-2);
    box-shadow: var(--key);
    transition:
      color 0.15s,
      background 0.15s,
      opacity 0.2s;
  }
  .opt:hover {
    color: var(--fg);
    background: var(--surface-3);
  }
  .opt:active,
  .opt.on {
    box-shadow: var(--key-down);
  }
  .opt :global(.pen) {
    margin-left: auto;
  }
  .opt :global(.pen.right) {
    width: 56px;
  }
  .opt :global(.pen.wrong) {
    width: 26px;
    margin-right: 12px;
  }
  .dot {
    display: grid;
    place-items: center;
    flex: none;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    font: 700 13px var(--font);
    color: var(--muted);
    border: 1.5px solid #5a5a60;
    transition:
      background 0.2s,
      color 0.2s,
      border-color 0.2s;
  }
  .opt.on {
    color: var(--fg);
  }
  .opt.on .dot {
    color: var(--on-hl);
    border-color: transparent;
  }
  .opt.on.green .dot {
    background: var(--green);
  }
  .opt.on.red .dot {
    background: var(--red);
  }
  .opt.on.sun .dot {
    background: var(--sun);
  }
  .opt.off {
    opacity: 0.45;
  }
  .reply {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--fg-2);
  }
  .reply.shown {
    margin-top: 12px;
  }
  .again {
    flex: none;
    margin-left: auto;
    font-size: 12.5px;
    color: var(--muted);
    text-decoration: underline;
    text-decoration-color: #ffffff33;
    text-underline-offset: 3px;
  }
  .again:hover {
    color: var(--fg);
  }

  @media (max-width: 1100px) {
    .board {
      left: -70px;
    }
    .map {
      right: -70px;
    }
  }
  /* Stacked: the question and the way in first, the tutor and its lesson under them. */
  @media (max-width: 900px) {
    .hero-in {
      grid-template-columns: 1fr;
      gap: 32px;
      padding-top: 24px;
    }
  }
  @media (max-width: 560px) {
    .lede {
      font-size: 17px;
    }
    .key {
      width: 100%;
    }
    .board,
    .map {
      width: 200px;
    }
    .board {
      left: -24px;
    }
    .map {
      right: -24px;
    }
    .map li:nth-child(n + 4) {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .send:hover {
      transform: none;
    }
    .hl {
      color: transparent;
    }
  }
</style>
