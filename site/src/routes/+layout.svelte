<script lang="ts">
  import "@fontsource-variable/manrope";
  import "@fontsource-variable/jetbrains-mono";
  import "@fontsource-variable/familjen-grotesk";
  import "../app.css";
  import { page } from "$app/state";
  import { useI18n } from "$lib/i18n";
  import { ORIGIN } from "$lib/site";

  let { children } = $props();
  const { t } = useI18n();
</script>

<svelte:head>
  <link rel="canonical" href={ORIGIN + page.url.pathname} />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Saberi" />
  <meta property="og:url" content={ORIGIN + page.url.pathname} />
  <meta property="og:locale" content="pt_BR" />
  <meta property="og:image" content="{ORIGIN}/og-pt.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content={t.meta.ogDescription} />
  <meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{@render children()}
