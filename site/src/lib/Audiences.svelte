<!--
  Who it's for, by the exam ahead: pick one and the page answers for it, in one
  sentence and the piece of the app where it shows.
  The exams are each language's own (i18n/exams.ts).
  Each exam keeps one highlighter colour: the word is written in it, and the tabs are an
  answer sheet whose picked bubble is filled with it.
-->
<script lang="ts">
  import { animate, stagger } from "motion";
  import { tick } from "svelte";
  import Icon from "./Icon.svelte";
  import { useI18n } from "./i18n";
  import { EASE, reveal, still } from "./motion";

  const { t } = useI18n();
  // Each language brings its own exams (i18n/exams.ts): the ENEM here, the SAT there.
  const EXAMS = t.who.exams;

  let current = $state(EXAMS[0].id);
  const exam = $derived(EXAMS.find((e) => e.id === current)!);
  const mock = $derived(exam.mock);
  let word: HTMLElement;
  let panel: HTMLElement;
  const tabs: HTMLButtonElement[] = [];

  async function pick(id: string) {
    if (id === current) return;
    current = id;
    if (still()) return;
    // Once the new word is in: its letters rise in, and the panel follows.
    await tick();
    animate([...word.querySelectorAll("span")], { y: ["0.5em", 0], opacity: [0, 1] }, { duration: 0.5, ease: EASE, delay: stagger(0.025) });
    animate(panel, { opacity: [0, 1], y: [10, 0] }, { duration: 0.45, ease: EASE, delay: 0.08 });
  }

  /** Arrows move between the tabs, as in any tab list. */
  function keys(e: KeyboardEvent, i: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + EXAMS.length) % EXAMS.length;
    pick(EXAMS[next].id);
    tabs[next].focus();
  }
</script>

<section class="who" id="para-quem">
  <div class="wrap">
    <header class="head" use:reveal>
      <p class="eyebrow">{t.who.eyebrow}</p>
      <h2 class="display">
        <span class="lead-in">{t.who.leadIn}</span>
        <span class="word {exam.color}" bind:this={word} aria-live="polite">
          {#each exam.word.split("") as ch, i (current + i)}<span>{ch}</span>{/each}
        </span>
      </h2>
    </header>

    <div class="tabs" role="tablist" aria-label={t.who.tabs} use:reveal>
      {#each EXAMS as e, i}
        <button
          role="tab"
          id="tab-{e.id}"
          aria-selected={current === e.id}
          aria-controls="panel"
          tabindex={current === e.id ? 0 : -1}
          class="{e.color}"
          class:on={current === e.id}
          bind:this={tabs[i]}
          onclick={() => pick(e.id)}
          onkeydown={(ev) => keys(ev, i)}
        >
          <i class="bub">{"ABCD"[i]}</i>
          {e.word}
        </button>
      {/each}
    </div>

    <div class="panel" id="panel" role="tabpanel" aria-labelledby="tab-{current}" bind:this={panel}>
      <div class="text">
        <p class="lead">{exam.lead}</p>
      </div>

      <div class="mock" aria-hidden="true">
        {#if mock.kind === "essay"}
          <span class="kind"><Icon name="pen" size={12} /> {mock.label}</span>
          <p class="essay">{@html mock.text}</p>
        {:else if mock.kind === "board"}
          <span class="kind"><Icon name="pen" size={12} /> {mock.label}</span>
          <ol class="work">
            {#each mock.steps as s}
              <li class={s.state}>
                <span>{@html s.html}</span>
                {#if s.state !== "dim"}<Icon name={s.state === "ok" ? "check" : "x"} size={13} />{/if}
              </li>
            {/each}
          </ol>
        {:else if mock.kind === "pdf"}
          <span class="kind"><Icon name="book" size={12} /> {mock.label}</span>
          <div class="page">
            <i style="width:92%"></i><i style="width:78%"></i>
            <p>{@html mock.text}</p>
            <i style="width:64%"></i>
          </div>
        {:else}
          <span class="kind"><Icon name="repeat" size={12} /> {mock.label}</span>
          <p class="ask">{mock.ask}</p>
          <p class="answer">{mock.answer}</p>
        {/if}
        <div class="reply">
          <span class="by">{t.who.tutor} {#if mock.kind === "pdf"}<span class="cite">{mock.page}</span>{/if}</span>
          <p>{@html mock.reply}</p>
        </div>
        {#if mock.kind === "card"}
          <!-- As in the app's review (src/screens/review/Review.tsx): each choice says when the idea comes back. -->
          <div class="rate">
            {#each mock.rates as [r, when], i}
              <span class:on={i === 2}><b>{r}</b><small>{when}</small>{#if i === 2}<em>{mock.suggested}</em>{/if}</span>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>
</section>

<style>
  .who {
    padding: 72px 0 40px;
  }
  h2 {
    margin-top: 14px;
    font-size: clamp(34px, 5vw, 60px);
  }
  .lead-in {
    display: block;
    color: var(--faint);
  }
  /* The exam's word, big, in its colour: what the section turns on. */
  .word {
    display: block;
    font-size: 1.7em;
    line-height: 0.92;
    padding-bottom: 0.04em;
    white-space: nowrap;
  }
  .word span {
    display: inline-block;
  }
  .word.sky,
  .tabs .sky {
    --c: var(--sky);
  }
  .word.lilac,
  .tabs .lilac {
    --c: var(--lilac);
  }
  .word.mint,
  .tabs .mint {
    --c: var(--mint);
  }
  .word.peach,
  .tabs .peach {
    --c: var(--peach);
  }
  .word {
    color: var(--c);
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 34px;
  }
  .tabs button {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    height: 42px;
    padding: 0 16px 0 7px;
    border-radius: 999px;
    border: 1px solid var(--line-2);
    background: var(--surface);
    color: var(--muted);
    font-size: 14px;
    font-weight: 650;
    transition: color 0.15s, border-color 0.15s;
  }
  .tabs button:hover {
    color: var(--fg-2);
    border-color: #4a4a50;
  }
  .tabs button.on {
    color: var(--fg);
    border-color: #55555b;
  }
  /* The cartão-resposta bubble: empty until picked, then filled in the exam's colour. */
  .bub {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    font: normal 700 11.5px var(--mono);
    color: var(--muted);
    border: 1.5px solid #5a5a60;
    transition: background 0.2s, color 0.2s, border-color 0.2s;
  }
  .tabs button:hover .bub {
    border-color: var(--c);
  }
  .on .bub {
    color: var(--on-hl);
    border-color: transparent;
    background: var(--c);
  }

  /* No card around it: the sentence on the page, the app's piece beside it. */
  .panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 56px;
    align-items: center;
    margin-top: 36px;
  }
  .lead {
    max-width: 24ch;
    font-size: clamp(22px, 2.4vw, 30px);
    font-weight: 650;
    line-height: 1.3;
    letter-spacing: -0.01em;
    color: var(--fg);
  }

  .mock {
    padding: 20px;
    border-radius: 16px;
    border: 1px solid var(--line-2);
    background: var(--surface-2);
    box-shadow: 0 24px 60px #00000080;
    font-size: 14px;
  }
  .mock :global(i) {
    font-family: "Times New Roman", serif;
    font-size: 1.08em;
  }
  .kind {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font: 650 11px var(--mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .reply {
    margin-top: 14px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--surface-3);
  }
  .by {
    display: flex;
    align-items: center;
    gap: 8px;
    font: 650 11px var(--mono);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .reply p {
    margin-top: 4px;
    color: var(--fg-2);
  }
  .reply :global(b) {
    color: var(--fg);
  }
  .cite {
    padding: 1px 6px;
    border-radius: 5px;
    border: 1px solid var(--line-2);
    color: var(--muted);
    letter-spacing: 0;
  }

  .essay {
    margin-top: 12px;
    font-size: 15px;
    line-height: 1.65;
    color: var(--fg-2);
  }
  .essay :global(mark) {
    color: var(--fg);
    background: none;
    text-decoration: underline wavy var(--now);
    text-underline-offset: 4px;
  }

  .work {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .work li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 12px;
    border-radius: 10px;
    border: 1px solid var(--line);
    font-size: 16px;
    color: var(--fg);
  }
  .work .ok :global(svg) {
    color: var(--good);
  }
  .work .bad {
    border-color: #f59ac055;
  }
  .work .bad :global(svg) {
    color: var(--bad);
  }
  .work .dim {
    color: var(--faint);
  }

  .page {
    display: grid;
    gap: 8px;
    margin-top: 12px;
    padding: 14px;
    border-radius: 10px;
    background: #e9e7e1;
    color: #2a2a2e;
  }
  .page > i {
    height: 6px;
    border-radius: 3px;
    background: #c9c6be;
  }
  .page p {
    font-size: 13.5px;
    line-height: 1.55;
  }

  .ask {
    margin-top: 12px;
    font-size: 15.5px;
    font-weight: 650;
    color: var(--fg);
  }
  .answer {
    margin-top: 10px;
    padding: 9px 12px;
    border-radius: 10px;
    border: 1px solid var(--line-2);
    color: var(--fg-2);
  }
  .rate {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    margin-top: 16px;
  }
  .rate span {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 8px 4px 7px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--surface);
  }
  .rate b {
    font-size: 12.5px;
    font-weight: 650;
    color: var(--fg-2);
  }
  .rate small {
    font: 500 10px var(--mono);
    white-space: nowrap;
    color: var(--muted);
  }
  .rate span.on {
    border-color: #75757b;
    background: var(--surface-2);
  }
  .rate em {
    position: absolute;
    top: -8px;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--fg);
    color: #111;
    font: normal 700 9px var(--font);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  @media (max-width: 860px) {
    .panel {
      grid-template-columns: 1fr;
      gap: 24px;
    }
    .word {
      font-size: 1.35em;
    }
  }
  /* Four exams, two by two, instead of three and one left over. */
  @media (max-width: 560px) {
    .tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
    .tabs button {
      justify-content: flex-start;
    }
  }
</style>
