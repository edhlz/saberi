<!--
  Next to what people already use for this: a plain AI chat. Honest both ways,
  including the row the chat wins. Video lessons and handouts aren't rivals, and
  the footnote says so. The marks are answer-sheet bubbles: filled, half filled, empty.
-->
<script lang="ts">
  import { reveal } from "./motion";
  import { useI18n } from "./i18n";

  type Mark = "yes" | "part" | "no";
  type Col = "saberi" | "chat";
  type Cell = [Mark, string?];

  const { t } = useI18n();
  const c = t.compare;

  // The marks are the facts; the notes beside them come from the dictionary, row by row.
  const MARKS: Record<Col, Mark>[] = [
    { saberi: "yes", chat: "part" },
    { saberi: "yes", chat: "part" },
    { saberi: "yes", chat: "part" },
    { saberi: "yes", chat: "part" },
    { saberi: "yes", chat: "no" },
    { saberi: "yes", chat: "no" },
    { saberi: "no", chat: "yes" },
  ];
  const ROWS = MARKS.map((m, i) => {
    const notes = c.rows[i];
    return { what: notes.what, saberi: [m.saberi, notes.saberi] as Cell, chat: [m.chat, notes.chat] as Cell };
  });

  const SAY: Record<Mark, string> = c.say;
</script>

{#snippet cell(c: Cell, col: Col)}
  <td class="c-{col}">
    <span class="mark {c[0]}">
      <i class="bub"></i>
      <span class="say">{SAY[c[0]]}</span>
    </span>
    {#if c[1]}<small>{c[1]}</small>{/if}
  </td>
{/snippet}

<section class="compare" id="comparar">
  <div class="wrap">
    <header class="head" use:reveal>
      <p class="eyebrow">{c.eyebrow}</p>
      <h2 class="display">{@html c.title}</h2>
      <p class="sub">{c.sub}</p>
    </header>

    <div class="frame" use:reveal={{ children: "tbody tr" }}>
      <table>
        <thead>
          <tr>
            <th scope="col"><span class="sr">{c.whatCol}</span></th>
            <th scope="col" class="c-saberi"><span class="brand"><img src="/logo.svg" alt="" width="20" height="20" />Saberi</span></th>
            <th scope="col" class="c-chat">{c.chat}</th>
          </tr>
        </thead>
        <tbody>
          {#each ROWS as r}
            <tr>
              <th scope="row">{r.what}</th>
              {@render cell(r.saberi, "saberi")}
              {@render cell(r.chat, "chat")}
            </tr>
          {/each}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{c.price}</th>
            <td class="c-saberi"><b>{c.prices.saberi}</b></td>
            <td class="c-chat">{c.prices.chat}</td>
          </tr>
        </tfoot>
      </table>
    </div>

    <p class="fine">{c.fine}</p>
  </div>
</section>

<style>
  .compare {
    padding: 72px 0 40px;
  }
  /* The title on the left and its point on the right: the table below is wide, the header too. */
  .head {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    grid-template-areas: "eyebrow eyebrow" "title sub";
    align-items: end;
    column-gap: 48px;
  }
  .head .eyebrow {
    grid-area: eyebrow;
  }
  .head h2 {
    grid-area: title;
  }
  .head .sub {
    grid-area: sub;
    margin: 0 0 6px;
  }
  @media (max-width: 860px) {
    .head {
      display: block;
    }
    .head .sub {
      margin-top: 18px;
    }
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

  /* Two columns don't need the page's full width. */
  .frame {
    max-width: 900px;
    margin-top: 44px;
    border-radius: 20px;
    border: 1px solid var(--line);
    background: var(--surface);
    overflow: hidden;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  th,
  td {
    padding: 15px 18px;
    text-align: left;
    vertical-align: top;
    border-top: 1px solid var(--line);
    font-size: 14px;
  }
  thead th {
    border-top: 0;
    padding-top: 20px;
    padding-bottom: 16px;
    font: 650 11.5px/1.3 var(--mono);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
    vertical-align: bottom;
  }
  thead th:first-child {
    width: 40%;
  }
  tbody th,
  tfoot th {
    font-weight: 600;
    color: var(--fg-2);
  }
  /* Saberi's column, lifted: one flat tint, since each cell is painted on
     its own and a gradient would start over on every row, in bands. */
  .c-saberi {
    background: #ffffff09;
    border-left: 1px solid var(--line-2);
    border-right: 1px solid var(--line-2);
  }
  thead .c-saberi {
    color: var(--fg);
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font: 750 15px var(--font);
    letter-spacing: -0.01em;
    text-transform: none;
  }
  .brand img {
    border-radius: 5px;
  }

  .mark {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 650;
  }
  .bub {
    flex: none;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 1.5px solid #5a5a60;
  }
  .mark.yes {
    color: var(--fg);
  }
  .mark.yes .bub {
    border-color: var(--mint);
    background: var(--mint);
  }
  .mark.part {
    color: var(--fg-2);
  }
  .mark.part .bub {
    border-color: var(--sun);
    background: linear-gradient(90deg, var(--sun) 50%, transparent 50%);
  }
  .mark.no {
    color: var(--faint);
  }
  td small {
    display: block;
    margin: 4px 0 0 28px;
    font-size: 12.5px;
    color: var(--muted);
  }
  tfoot td {
    color: var(--muted);
    font-size: 13.5px;
  }
  tfoot b {
    color: var(--fg);
    font-weight: 650;
  }

  .fine {
    max-width: 900px;
    margin-top: 18px;
    font-size: 13.5px;
    color: var(--faint);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @media (max-width: 760px) {
    .frame {
      margin-top: 28px;
    }
    thead th:first-child {
      width: 38%;
    }
    th,
    td {
      padding: 13px 12px;
      font-size: 13.5px;
    }
    td small {
      margin-left: 0;
    }
    .say {
      font-size: 12.5px;
    }
  }
</style>
