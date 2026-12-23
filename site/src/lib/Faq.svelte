<!-- What people ask before starting. -->
<script lang="ts">
  import Icon from "./Icon.svelte";
  import { useI18n } from "./i18n";

  const { t } = useI18n();
  const QA = t.faq.qa;
</script>

<section class="faq" id="perguntas">
  <div class="wrap grid">
    <header>
      <p class="eyebrow">{t.faq.eyebrow}</p>
      <h2 class="display">{@html t.faq.title}</h2>
    </header>
    <div class="list">
      {#each QA as item, i}
        <details open={i === 0}>
          <summary>
            {item.q}
            <Icon name="plus" size={16} />
          </summary>
          <p>{item.a}</p>
        </details>
      {/each}
    </div>
  </div>
</section>

<style>
  .faq {
    padding: 72px 0 40px;
  }
  .grid {
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.4fr);
    gap: 48px;
  }
  h2 {
    margin-top: 14px;
    font-size: clamp(34px, 5vw, 60px);
  }
  details {
    border-bottom: 1px solid var(--line);
  }
  details:first-child {
    border-top: 1px solid var(--line);
  }
  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 20px 4px;
    font-size: 16.5px;
    font-weight: 650;
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary :global(svg) {
    flex: none;
    color: var(--muted);
    transition: transform 0.2s;
  }
  details[open] summary :global(svg) {
    transform: rotate(45deg);
  }
  details p {
    max-width: 620px;
    padding: 0 4px 22px;
    font-size: 15px;
    color: var(--muted);
  }
  @media (max-width: 860px) {
    .grid {
      grid-template-columns: 1fr;
      gap: 28px;
    }
  }
</style>
