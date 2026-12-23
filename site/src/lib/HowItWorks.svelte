<!--
  How the tutor teaches, in the order it happens: it probes, it plans, it
  teaches. Each step shows the piece of the app where it happens, drawn in HTML
  rather than as a screenshot.
-->
<script lang="ts">
  import Icon from "./Icon.svelte";
  import { useI18n } from "./i18n";

  const { t } = useI18n();
  const STATUS = ["known", "done", "done", "current", "todo", "todo"] as const;
  const PLAN = t.how.plan.map((label, i) => ({ label, status: STATUS[i] }));
  const PASSED = Math.round((STATUS.filter((s) => s === "known" || s === "done").length / STATUS.length) * 100);
</script>

<section class="how" id="como-funciona">
  <div class="wrap">
    <header class="head">
      <p class="eyebrow">{t.how.eyebrow}</p>
      <h2 class="display">{@html t.how.title}</h2>
      <p class="sub">{t.how.sub}</p>
    </header>

    <ol class="steps">
      <li class="step">
        <div class="text">
          <span class="n">1</span>
          <h3>{t.how.steps[0].title}</h3>
          <p>{t.how.steps[0].text}</p>
        </div>
        <!-- The answers come back with how sure the learner was: a right answer given unsure
             doesn't count as knowing it. -->
        <div class="mock q" aria-hidden="true">
          <span class="q-kind"><Icon name="target" size={13} /> {t.how.diag.tag}</span>
          <ul class="diag">
            {#each t.how.diag.rows as r, i}
              <li>
                <span class="mark" class:right={r.right}><Icon name={r.right ? "check" : "x"} size={12} /></span>
                <span class="topic">{r.topic}</span>
                <span class="level">{t.how.confidence}: {t.how.levels[r.level]}</span>
                <em class={(["mint", "sun", "rose"] as const)[i]}>{r.verdict}</em>
              </li>
            {/each}
          </ul>
        </div>
      </li>

      <li class="step">
        <div class="text">
          <span class="n">2</span>
          <h3>{t.how.steps[1].title}</h3>
          <p>{t.how.steps[1].text}</p>
        </div>
        <!-- The app's lesson map (src/screens/session/LessonMap.tsx): one rail, a stop per idea. -->
        <div class="mock map" aria-hidden="true">
          <span class="map-head">
            {t.how.map}
            <span class="track"><i style="width:{PASSED}%"></i></span>
            {PASSED}%
          </span>
          <ol class="rail">
            {#each PLAN as n, i}
              <li class="stop {n.status}" class:lead={(n.status === "known" || n.status === "done") && i < PLAN.length - 1}>
                <span class="dot">
                  {#if n.status === "known" || n.status === "done"}<Icon name="check" size={11} />{/if}
                </span>
                <span class="label">{n.label}</span>
                <span class="tag">{t.how.legend[n.status]}</span>
              </li>
            {/each}
          </ol>
        </div>
      </li>

      <li class="step">
        <div class="text">
          <span class="n">3</span>
          <h3>{t.how.steps[2].title}</h3>
          <p>{t.how.steps[2].text}</p>
        </div>
        <div class="mock teach" aria-hidden="true">
          <p class="tutor">{@html t.how.tutor}</p>
          <div class="ink">
            <span class="ink-tag"><Icon name="pen" size={12} /> {t.how.board}</span>
            <svg viewBox="0 0 320 80" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <!-- f'(x) = cos(x²) · 2x, written by hand -->
              <path d="M18 52c4-14 6-28 12-34 3-3 7-2 6 3M14 34h18" />
              <path d="M40 20l-2 8" />
              <path d="M52 22c-6 8-6 26 0 34M58 30l12 20M70 30l-12 20M76 22c6 8 6 26 0 34" />
              <path d="M90 36h16M90 44h16" />
              <path d="M132 34c-8-4-14 4-12 12 2 6 9 6 12 2M140 38c-6 0-8 10-2 12 6 2 9-8 3-12M156 34c-4-2-8 2-5 6s3 9-3 9" />
              <path d="M170 24c-6 8-6 24 0 32M176 32l10 16M186 32l-10 16M190 24c2-3 7-3 7 1 0 3-6 7-7 9h8" />
              <path d="M204 24c6 8 6 24 0 32" />
              <circle cx="218" cy="41" r="1.6" fill="currentColor" />
              <path d="M232 34c2-4 10-4 10 1 0 5-10 10-11 14h13M252 34l10 16M262 34l-10 16" />
            </svg>
          </div>
          <p class="verdict"><Icon name="check" size={14} /><span>{@html t.how.verdict}</span></p>
        </div>
      </li>
    </ol>
  </div>
</section>

<style>
  .how {
    padding: 72px 0 40px;
  }
  .head {
    max-width: 720px;
  }
  h2 {
    margin-top: 14px;
    font-size: clamp(34px, 5vw, 60px);
  }
  .sub {
    margin-top: 18px;
    font-size: 16.5px;
    color: var(--muted);
  }
  .steps {
    list-style: none;
    margin: 64px 0 0;
    padding: 0;
    display: grid;
    gap: 96px;
  }
  /* No card around each step: the words on the page, the app's piece beside them, sides
     alternating so the eye zigzags down the sequence. */
  .step {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
    gap: 64px;
    align-items: center;
  }
  .step:nth-child(even) {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  }
  .step:nth-child(even) .text {
    order: 2;
  }
  .text {
    max-width: 440px;
  }
  .n {
    display: inline-grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    font: 650 13px var(--mono);
    color: #111;
    background: var(--fg);
  }
  h3 {
    margin-top: 18px;
    font-size: 24px;
    font-weight: 720;
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .text p {
    margin-top: 12px;
    font-size: 15.5px;
    color: var(--muted);
  }

  /* Pieces of the app. */
  .mock {
    padding: 20px;
    border-radius: 16px;
    border: 1px solid var(--line-2);
    background: var(--surface);
    box-shadow: 0 24px 60px #00000080;
    font-size: 14px;
  }
  .mock i {
    font-family: "Times New Roman", serif;
    font-size: 1.08em;
  }
  .q-kind {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font: 650 11px var(--mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }
  /* Each quick question: right or wrong, how sure, and what the tutor makes of the two. */
  .diag {
    list-style: none;
    margin: 14px 0 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .diag li {
    display: grid;
    grid-template-columns: 22px 1fr auto;
    grid-template-areas: "mark topic verdict" ". level verdict";
    align-items: center;
    column-gap: 12px;
    padding: 11px 12px;
    border-radius: 11px;
    border: 1px solid var(--line);
    background: var(--bg);
  }
  .diag .mark {
    grid-area: mark;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    color: var(--on-hl);
    background: var(--rose);
  }
  .diag .mark.right {
    background: var(--mint);
  }
  .topic {
    grid-area: topic;
    font-weight: 650;
    color: var(--fg);
  }
  .level {
    grid-area: level;
    margin-top: 2px;
    font-size: 12.5px;
    color: var(--muted);
  }
  .diag em {
    grid-area: verdict;
    padding: 3px 8px;
    border-radius: 6px;
    font: 600 10px var(--mono);
    font-style: normal;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
    color: var(--on-hl);
  }
  .diag em.mint {
    background: var(--mint);
  }
  .diag em.sun {
    background: var(--sun);
  }
  .diag em.rose {
    background: var(--rose);
  }

  .map-head {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 13px;
    font-weight: 650;
    color: var(--fg-2);
  }
  .map-head .track i {
    background: var(--good);
  }
  /* The rail, as in the app: struck through when already known, a solid check when learned,
     an amber halo on the idea now, hollow for what's ahead. */
  .rail {
    margin: 16px 0 0;
    padding: 0;
    list-style: none;
  }
  .stop {
    --dot: 20px;
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 0;
    font-size: 13.5px;
  }
  .stop:not(:last-child)::before {
    content: "";
    position: absolute;
    left: calc(var(--dot) / 2 - 1px);
    top: calc(50% + var(--dot) / 2);
    height: calc(100% - var(--dot) + 12px);
    width: 2px;
    background: var(--line-2);
  }
  .stop.lead::before {
    background: var(--good);
  }
  .dot {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--dot);
    height: var(--dot);
    border-radius: 50%;
    border: 2px solid var(--line-2);
    background: var(--surface);
    color: #0c0c0d;
  }
  .label {
    flex: 1;
    min-width: 0;
    color: var(--muted);
  }
  .tag {
    flex: none;
    padding: 2px 8px;
    border-radius: 6px;
    font: 600 10.5px var(--mono);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
    background: #ffffff08;
  }
  .stop.known .dot {
    border-color: var(--good);
    color: var(--good);
  }
  .stop.known .label {
    text-decoration: line-through;
    text-decoration-color: var(--muted);
  }
  .stop.known .tag {
    color: var(--good);
    background: #8fe0bd14;
  }
  .stop.done .dot {
    border-color: var(--good);
    background: var(--good);
  }
  .stop.done .label {
    color: var(--fg-2);
  }
  .stop.done .tag {
    color: var(--good);
    background: #8fe0bd14;
  }
  .stop.current .dot {
    border-color: var(--now);
    background: var(--now);
    box-shadow: 0 0 0 5px #f3dc5526;
  }
  .stop.current .label {
    color: var(--fg);
    font-weight: 650;
  }
  .stop.current .tag {
    color: var(--now);
    background: #f3dc551c;
  }

  .tutor {
    font-size: 15px;
    color: var(--fg-2);
  }
  .ink {
    position: relative;
    margin: 16px 0 0 auto;
    width: min(100%, 380px);
    padding: 12px 14px 8px;
    border-radius: 14px;
    border: 1px solid var(--line-2);
    background:
      radial-gradient(#ffffff0d 1px, transparent 1px) 0 0 / 14px 14px,
      #101012;
    color: #f0efeb;
  }
  .ink-tag {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font: 600 10.5px var(--mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .ink svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .verdict {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 14px;
    font-size: 14px;
    color: var(--fg-2);
  }
  .verdict :global(svg) {
    color: var(--good);
  }

  @media (max-width: 860px) {
    .steps {
      gap: 64px;
    }
    .step,
    .step:nth-child(even) {
      grid-template-columns: 1fr;
      gap: 24px;
    }
    .step:nth-child(even) .text {
      order: 0;
    }
  }
</style>
