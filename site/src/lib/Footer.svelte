<!-- The foot of the page: the mark, the sections again, the code, and who made it. -->
<script lang="ts">
  import { useI18n } from "./i18n";
  import Languages from "./Languages.svelte";
  import { AUTHOR, RELEASES, REPO } from "./site";

  const { t, home } = useI18n();
</script>

<footer class="footer">
  <div class="wrap row">
    <span class="brand"><img src="/logo.svg" alt="" width="22" height="22" /> Saberi</span>
    <nav aria-label={t.footer.label}>
      <a href="{home}#how">{t.nav.how}</a>
      <a href="{home}#open">{t.nav.open}</a>
      <a href="{home}#faq">{t.nav.faq}</a>
      <a href={RELEASES}>{t.footer.releases}</a>
      <a href={REPO}>{t.footer.github}</a>
      <a href="{REPO}/blob/main/LICENSE">{t.footer.license}</a>
    </nav>
    <Languages full />
    <span class="copy">{t.footer.by} <a class="by" href={AUTHOR.url}>{AUTHOR.name}</a></span>
  </div>
</footer>

<style>
  .footer {
    border-top: 1px solid var(--line);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 24px;
    padding: 28px 0 36px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    font-weight: 750;
  }
  .brand img {
    border-radius: 6px;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 18px;
  }
  nav a {
    font-size: 13.5px;
    color: var(--muted);
    text-decoration: none;
  }
  nav a:hover {
    color: var(--fg);
  }
  .copy {
    margin-left: auto;
    font: 500 12px var(--mono);
    color: var(--faint);
  }
  .by {
    color: var(--fg-2);
    font-weight: 650;
    text-decoration: none;
  }
  .by:hover {
    color: var(--fg);
    text-decoration: underline;
  }
</style>
