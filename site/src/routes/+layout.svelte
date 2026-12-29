<script lang="ts">
  import "@fontsource-variable/manrope";
  import "@fontsource-variable/jetbrains-mono";
  import "@fontsource-variable/familjen-grotesk";
  import "../app.css";
  import { page } from "$app/state";
  import { onMount } from "svelte";
  import { homeOf, LANGS, useI18n } from "$lib/i18n";
  import { ORIGIN } from "$lib/site";

  let { children } = $props();
  const { t, lang } = useI18n();
  // 404.html is one file for every language: it learns its own from the address.
  onMount(() => void (document.documentElement.lang = lang.tag));
</script>

<svelte:head>
  <link rel="canonical" href={ORIGIN + page.url.pathname} />
  {#each LANGS as l}
    <link rel="alternate" hreflang={l.tag} href={ORIGIN + homeOf(l)} />
  {/each}
  <link rel="alternate" hreflang="x-default" href="{ORIGIN}/" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Saberi" />
  <meta property="og:url" content={ORIGIN + page.url.pathname} />
  <meta property="og:locale" content={lang.og} />
  <meta property="og:image" content={ORIGIN + lang.image} />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content={t.meta.ogDescription} />
  <meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{@render children()}
