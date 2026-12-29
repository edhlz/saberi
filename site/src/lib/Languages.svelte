<!-- The other languages of the page, each a link to the same page in it. -->
<script lang="ts">
  import { homeOf, LANGS, useI18n } from "./i18n";

  let { full = false }: { full?: boolean } = $props();
  const { t, lang } = useI18n();
</script>

<ul class="langs" class:full aria-label={t.lang.label}>
  {#each LANGS as l}
    <li>
      <a href={homeOf(l)} lang={l.tag} hreflang={l.tag} title={l.name} aria-label={l.name} aria-current={l === lang ? "true" : undefined} data-sveltekit-reload>
        {full ? l.name : l.short}
      </a>
    </li>
  {/each}
</ul>

<style>
  .langs {
    display: flex;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  a {
    display: block;
    padding: 8px 7px;
    border-radius: 7px;
    font: 600 12px var(--mono);
    color: var(--faint);
    text-decoration: none;
    transition: color 0.15s, background 0.15s;
  }
  a:hover {
    color: var(--fg);
    background: var(--surface);
  }
  a[aria-current] {
    color: var(--fg);
  }
  .full {
    gap: 6px;
    margin-left: -7px;
  }
  .full a {
    font: 500 13.5px var(--font);
  }
</style>
