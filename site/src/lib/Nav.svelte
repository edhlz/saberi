<!-- The bar across the top: the mark, the page's sections, the code and the download. -->
<script lang="ts">
  import Icon from "./Icon.svelte";
  import { useI18n } from "./i18n";
  import Languages from "./Languages.svelte";
  import { REPO } from "./site";

  const { t, home } = useI18n();

  let scrolled = $state(false);
</script>

<svelte:window onscroll={() => (scrolled = window.scrollY > 8)} />

<!-- For the keyboard: the first Tab lands here, and Enter skips the bar to the page's <main>. -->
<a class="skip" href="#content">{t.nav.skip}</a>

<header class="nav" class:scrolled>
  <div class="wrap nav-in">
    <a class="brand" href={home} aria-label={t.nav.home}>
      <img src="/logo.svg" alt="" width="28" height="28" />
      Saberi
    </a>
    <nav aria-label={t.nav.sections}>
      <a href="{home}#who">{t.nav.who}</a>
      <a href="{home}#how">{t.nav.how}</a>
      <a href="{home}#compare">{t.nav.compare}</a>
      <a href="{home}#open">{t.nav.open}</a>
      <a href="{home}#faq">{t.nav.faq}</a>
    </nav>
    <Languages />
    <a class="sign-in" href={REPO}>{t.nav.github}</a>
    <a class="btn primary small" href="{home}#download">
      {t.nav.download}
      <Icon name="download" size={14} />
    </a>
  </div>
</header>

<style>
  .skip {
    position: fixed;
    top: 10px;
    left: 10px;
    z-index: 100;
    padding: 10px 14px;
    border-radius: 8px;
    background: var(--fg);
    color: var(--bg);
    font-weight: 650;
    text-decoration: none;
    transform: translateY(-200%);
  }
  .skip:focus {
    transform: none;
  }
  .nav {
    position: sticky;
    top: 0;
    z-index: 20;
    border-bottom: 1px solid transparent;
    transition: background 0.2s, border-color 0.2s;
  }
  .nav.scrolled {
    border-color: var(--line);
    background: #0e0e10d9;
    backdrop-filter: blur(12px);
  }
  .nav-in {
    display: flex;
    align-items: center;
    gap: 28px;
    height: 64px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 16px;
    font-weight: 750;
    letter-spacing: -0.01em;
    text-decoration: none;
  }
  .brand img {
    border-radius: 8px;
  }
  nav {
    display: flex;
    gap: 4px;
    margin-left: auto;
  }
  nav a {
    padding: 6px 12px;
    border-radius: 8px;
    font-size: 13.5px;
    color: var(--muted);
    text-decoration: none;
    transition: color 0.15s, background 0.15s;
  }
  nav a:hover {
    color: var(--fg);
    background: var(--surface);
  }
  /* For whoever already has an account: quieter than the way in for newcomers. */
  .sign-in {
    margin-right: -16px;
    padding: 8px 12px;
    border-radius: 8px;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--fg-2);
    text-decoration: none;
    transition: color 0.15s, background 0.15s;
  }
  .sign-in:hover {
    color: var(--fg);
    background: var(--surface);
  }
  nav a {
    white-space: nowrap;
  }
  /* The languages sit between the sections and the code, a little closer to both. */
  .nav-in > :global(.langs) {
    margin: 0 -18px;
  }
  @media (max-width: 1020px) {
    nav {
      display: none;
    }
    .nav-in > :global(.langs) {
      margin-left: auto;
    }
  }
  /* On a phone the code is one scroll away (hero and footer). */
  @media (max-width: 520px) {
    .nav-in {
      gap: 12px;
    }
    .nav-in > :global(.langs) {
      margin-right: 0;
    }
    .sign-in {
      display: none;
    }
  }
  @media (max-width: 360px) {
    .btn :global(svg) {
      display: none;
    }
  }
</style>
