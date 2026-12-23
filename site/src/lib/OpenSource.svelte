<!--
  What Saberi is now: free software that runs on the learner's computer, with the model they
  pick, made to be changed. Four cards and the way to the code.
-->
<script lang="ts">
  import Icon from "./Icon.svelte";
  import { reveal } from "./motion";
  import { useI18n } from "./i18n";
  import { REPO } from "./site";

  const { t } = useI18n();
  const o = t.open;
</script>

<section class="open" id="codigo-aberto">
  <div class="wrap">
    <header class="head" use:reveal>
      <p class="eyebrow">{o.eyebrow}</p>
      <h2 class="display">{@html o.title}</h2>
      <p class="sub">{o.sub}</p>
    </header>

    <div class="cards">
      {#each o.cards as card}
        <article class="card" use:reveal>
          <span class="icon"><Icon name={card.icon} size={18} /></span>
          <h3>{card.title}</h3>
          <p>{card.text}</p>
        </article>
      {/each}
    </div>

    <div class="more" use:reveal>
      <a class="btn" href={REPO}>
        {o.repo}
        <Icon name="arrowRight" size={15} />
      </a>
    </div>
  </div>
</section>

<style>
  .open {
    padding: 72px 0 40px;
  }
  .head {
    max-width: 680px;
    margin: 0 auto;
    text-align: center;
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
  .cards {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    max-width: 960px;
    margin: 40px auto 0;
  }
  .card {
    padding: 26px;
    border-radius: 20px;
    border: 1px solid var(--line-2);
    background: linear-gradient(180deg, #ffffff0a, transparent 50%), var(--surface);
  }
  .icon {
    display: inline-grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border-radius: 11px;
    border: 1px solid var(--line-2);
    color: var(--fg);
  }
  h3 {
    margin-top: 16px;
    font-size: 18px;
    font-weight: 720;
  }
  .card p {
    margin-top: 8px;
    font-size: 14.5px;
    line-height: 1.6;
    color: var(--muted);
  }
  .more {
    display: flex;
    justify-content: center;
    margin-top: 28px;
  }
  @media (max-width: 720px) {
    .cards {
      grid-template-columns: 1fr;
    }
  }
</style>
