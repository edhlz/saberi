<!-- An address that isn't a page (404.html), or a page that failed, with the way back home. -->
<script lang="ts">
  import { page } from "$app/state";
  import Mascot from "$lib/Mascot.svelte";
  import { useI18n } from "$lib/i18n";

  const { t, home } = useI18n();
  const missing = page.status === 404;
</script>

<svelte:head>
  <title>{missing ? t.missing.title : `${t.missing.failed} · Saberi`}</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<main class="lost">
  <Mascot size={112} mood={missing ? "dizzy" : "worried"} />
  <p class="code">{page.status}</p>
  <h1 class="display">{missing ? t.missing.heading : t.missing.failed}</h1>
  <p class="text">{missing ? t.missing.text : t.missing.failedText}</p>
  <a class="btn primary" href={home || "/"} data-sveltekit-reload>{t.missing.back}</a>
</main>

<style>
  .lost {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    min-height: 100vh;
    padding: 40px 16px;
    text-align: center;
  }
  .code {
    margin-top: 6px;
    font: 600 12px var(--mono);
    letter-spacing: 0.14em;
    color: var(--faint);
  }
  h1 {
    font-size: clamp(32px, 6vw, 56px);
  }
  .text {
    max-width: 440px;
    color: var(--muted);
  }
  .btn {
    margin-top: 10px;
  }
</style>
