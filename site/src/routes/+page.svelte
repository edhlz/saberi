<script lang="ts">
  import Audiences from "$lib/Audiences.svelte";
  import Compare from "$lib/Compare.svelte";
  import Download from "$lib/Download.svelte";
  import Faq from "$lib/Faq.svelte";
  import Features from "$lib/Features.svelte";
  import Footer from "$lib/Footer.svelte";
  import Hero from "$lib/Hero.svelte";
  import HowItWorks from "$lib/HowItWorks.svelte";
  import Nav from "$lib/Nav.svelte";
  import OpenSource from "$lib/OpenSource.svelte";
  import { useI18n } from "$lib/i18n";

  const { t } = useI18n();
</script>

<svelte:head>
  <title>{t.meta.title}</title>
  <meta name="description" content={t.meta.description} />
  <meta property="og:title" content="Saberi" />
  <meta property="og:description" content={t.meta.ogDescription} />
</svelte:head>

<Nav />
<main id="conteudo" tabindex="-1">
  <Hero />
  <Audiences />
  <HowItWorks />
  <Features />
  <Compare />
  <OpenSource />
  <Faq />
  <Download />
</main>
<Footer />
