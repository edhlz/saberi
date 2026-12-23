<!-- What else comes with the tutor, each with the bit of the app that does it. -->
<script lang="ts">
  import Icon from "./Icon.svelte";
  import { useI18n } from "./i18n";

  const { t } = useI18n();
  const f = t.features;

  // A few weeks of study days for the review panel: 0 none … 4 a big day.
  const DAYS = Array.from({ length: 14 * 7 }, (_, i) => {
    const n = (i * 7919) % 13;
    return i > 88 ? 2 + (i % 3) : n > 6 ? (n % 4) + 1 : 0;
  });

  // The knowledge graph: ideas placed by hand, coloured by how well they're held.
  const NODES = [
    { x: 70, y: 70, s: "firm" },
    { x: 190, y: 40, s: "firm" },
    { x: 200, y: 130, s: "fading" },
    { x: 330, y: 88, s: "firm" },
    { x: 460, y: 46, s: "weak" },
    { x: 470, y: 140, s: "firm" },
    { x: 600, y: 92, s: "fading" },
  ].map((n, i) => ({ ...n, l: f.graph.nodes[i] }));
  /** The idea being learned now, drawn larger. */
  const NOW = 3;
  const EDGES = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
    [3, 4],
    [3, 5],
    [5, 6],
    [2, 6],
  ];
</script>

<section class="features" id="recursos">
  <div class="wrap">
    <header class="head">
      <p class="eyebrow">{f.eyebrow}</p>
      <h2 class="display">{@html f.title}</h2>
    </header>

    <div class="grid">
      <article class="card wide">
        <div class="copy">
          <span class="tile grey"><Icon name="target" size={15} /></span>
          <h3>{f.practice.title}</h3>
          <p>{f.practice.text}</p>
        </div>
        <div class="practice" aria-hidden="true">
          <span class="idea"><i class="state"></i>{f.practice.idea}<small>{f.practice.state}</small></span>
          <p class="q">{@html f.practice.question}</p>
          <span class="sheet">{#each ["A", "B", "C", "D"] as o}<i>{o}</i>{/each}</span>
        </div>
      </article>

      <article class="card">
        <div class="copy">
          <span class="tile grey"><Icon name="book" size={15} /></span>
          <h3>{f.pdf.title}</h3>
          <p>{f.pdf.text}</p>
        </div>
        <div class="pdf" aria-hidden="true">
          <span class="page-lines"><i></i><i></i><i class="hl"></i><i></i><i class="short"></i></span>
          <p>{f.pdf.quote} <span class="cite">p. 112</span></p>
        </div>
      </article>

      <article class="card">
        <div class="copy">
          <span class="tile grey"><Icon name="repeat" size={15} /></span>
          <h3>{f.review.title}</h3>
          <p>{f.review.text}</p>
        </div>
        <div class="today" aria-hidden="true">
          <span class="streak"><span class="flame"><Icon name="flame" size={15} /></span><b>{f.review.streak}</b></span>
          <span class="heat">
            {#each Array(14) as _, w}
              <span>{#each Array(7) as _, d}<i class="l{DAYS[w * 7 + d]}"></i>{/each}</span>
            {/each}
          </span>
        </div>
      </article>

      <article class="card wide">
        <div class="copy">
          <span class="tile grey"><Icon name="graph" size={15} /></span>
          <h3>{f.graph.title}</h3>
          <p>{f.graph.text}</p>
        </div>
        <svg class="graph" viewBox="0 0 680 180" aria-hidden="true">
          {#each EDGES as [a, b]}
            <line x1={NODES[a].x} y1={NODES[a].y} x2={NODES[b].x} y2={NODES[b].y} />
          {/each}
          {#each NODES as n, i}
            <circle class={n.s} cx={n.x} cy={n.y} r={i === NOW ? 8 : 6} />
            <text x={n.x} y={n.y - 14}>{n.l}</text>
          {/each}
        </svg>
      </article>
    </div>

    <p class="also">{@html f.also}</p>
  </div>
</section>

<style>
  .features {
    padding: 72px 0 40px;
  }
  h2 {
    margin-top: 14px;
    font-size: clamp(34px, 5vw, 60px);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin-top: 48px;
  }
  .card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 24px;
    min-height: 260px;
    padding: 26px;
    border-radius: 20px;
    border: 1px solid var(--line);
    background: var(--surface);
    overflow: hidden;
  }
  .card.wide {
    grid-column: span 2;
  }
  h3 {
    margin-top: 16px;
    font-size: 20px;
    font-weight: 720;
    letter-spacing: -0.015em;
  }
  .copy p {
    max-width: 460px;
    margin-top: 8px;
    font-size: 14.5px;
    color: var(--muted);
  }

  /* A practice question picked from what's fading: the idea on top in its graph colour, the
     options as an empty cartão-resposta. */
  .practice {
    display: grid;
    gap: 12px;
    padding: 16px 18px;
    border-radius: 14px;
    border: 1px solid var(--line-2);
    background: var(--bg);
  }
  .idea {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13.5px;
    color: var(--fg-2);
  }
  .state {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--now);
  }
  .idea small {
    font: 500 11px var(--mono);
    color: var(--faint);
  }
  .q {
    font-size: 15px;
    color: var(--fg);
  }
  .sheet {
    display: flex;
    gap: 8px;
  }
  .sheet i {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    border: 1px solid var(--line-2);
    font: 600 11px var(--mono);
    font-style: normal;
    color: var(--muted);
  }

  .pdf {
    padding: 16px 18px;
    border-radius: 14px;
    border: 1px solid var(--line-2);
    background: var(--bg);
    font-size: 13.5px;
    color: var(--fg-2);
  }
  .page-lines {
    display: grid;
    gap: 7px;
    margin-bottom: 14px;
  }
  .page-lines i {
    height: 6px;
    border-radius: 3px;
    background: var(--surface-3);
  }
  .page-lines i.hl {
    background: #ffffff40;
  }
  .page-lines i.short {
    width: 55%;
  }
  .cite {
    padding: 1px 7px;
    border-radius: 6px;
    font: 600 11.5px var(--mono);
    color: var(--fg);
    border: 1px solid var(--line-2);
    background: var(--surface-2);
    white-space: nowrap;
  }

  .today {
    padding: 16px 18px;
    border-radius: 14px;
    border: 1px solid var(--line-2);
    background: var(--bg);
  }
  .streak {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 14px;
  }
  .flame {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    color: #111;
    background: var(--fg);
  }
  .heat {
    display: flex;
    gap: 3px;
    margin-top: 14px;
  }
  .heat span {
    display: grid;
    gap: 3px;
  }
  .heat i {
    width: 9px;
    height: 9px;
    border-radius: 2px;
    background: var(--surface-3);
  }
  .heat .l1 {
    background: #ffffff30;
  }
  .heat .l2 {
    background: #ffffff5c;
  }
  .heat .l3 {
    background: #ffffff9c;
  }
  .heat .l4 {
    background: #ffffffe6;
  }

  .graph {
    width: 100%;
    height: auto;
  }
  .graph line {
    stroke: var(--line-2);
    stroke-width: 1.2;
  }
  .graph circle.firm {
    fill: #e9e8e4;
  }
  .graph circle.fading {
    fill: var(--now);
  }
  .graph circle.weak {
    fill: var(--bad);
  }
  .graph text {
    fill: var(--fg-2);
    font: 500 12px var(--font);
    text-anchor: middle;
  }

  /* The rest, in one line instead of three more cards. */
  .also {
    max-width: 760px;
    margin-top: 28px;
    font-size: 15px;
    color: var(--muted);
  }

  @media (max-width: 900px) {
    .grid {
      grid-template-columns: 1fr;
    }
    .card.wide {
      grid-column: auto;
    }
    .card {
      min-height: 0;
    }
    .dictation {
      flex-wrap: wrap;
    }
  }
</style>
