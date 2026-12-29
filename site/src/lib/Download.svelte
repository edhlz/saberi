<!-- The close: the tutor again, standing in the light it had at the top, and the way to get the
     app on each system, from the project's releases on GitHub. -->
<script lang="ts">
  import Icon from "./Icon.svelte";
  import Mascot, { type Mood } from "./Mascot.svelte";
  import { useI18n } from "./i18n";
  import { RELEASES } from "./site";

  const { t } = useI18n();
  const d = t.download;
  let mood = $state<Mood>("happy");
</script>

<section class="download" id="download">
  <div class="wrap box">
    <Mascot size={112} {mood} />
    <i class="pool" aria-hidden="true"></i>
    <h2 class="display">{@html d.title}</h2>
    <p class="sub">{d.sub}</p>
    <div class="systems">
      {#each d.systems as sys}
        <a class="system" href={RELEASES} onpointerenter={() => (mood = "excited")} onpointerleave={() => (mood = "happy")}>
          <b>{sys.name}</b>
          <span>{sys.detail}</span>
          <Icon name="download" size={16} />
        </a>
      {/each}
    </div>
    <a class="all" href={RELEASES}>{d.all} <Icon name="arrowRight" size={13} /></a>
    <p class="note">{d.note}</p>
  </div>
</section>

<style>
  .download {
    padding: 72px 0 56px;
  }
  .box {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 40px 0 24px;
    text-align: center;
  }
  .pool {
    width: 200px;
    height: 30px;
    margin-top: -14px;
    border-radius: 50%;
    background: radial-gradient(closest-side, #ffffff1a, #ffffff07 60%, transparent);
  }
  h2 {
    margin-top: 20px;
    font-size: clamp(32px, 5vw, 58px);
  }
  .sub {
    max-width: 520px;
    margin-top: 18px;
    font-size: 16px;
    color: var(--muted);
  }
  .systems {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    width: min(760px, 100%);
    margin-top: 32px;
  }
  .system {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    padding: 18px 20px;
    border-radius: 16px;
    border: 1px solid var(--line-2);
    background: var(--surface);
    color: var(--fg);
    text-align: left;
    text-decoration: none;
    transition:
      border-color 0.15s,
      transform 0.15s;
  }
  .system:hover {
    border-color: #525258;
    transform: translateY(-2px);
  }
  .system b {
    font-size: 17px;
    font-weight: 720;
  }
  .system span {
    font-size: 12.5px;
    color: var(--muted);
  }
  .system :global(svg) {
    position: absolute;
    top: 18px;
    right: 18px;
    color: var(--muted);
  }
  .all {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 18px;
    font-size: 14px;
    color: var(--fg-2);
    text-decoration: none;
  }
  .all:hover {
    color: var(--fg);
  }
  @media (max-width: 720px) {
    .systems {
      grid-template-columns: 1fr;
    }
  }
  .note {
    margin-top: 14px;
    font: 500 12px var(--mono);
    color: var(--faint);
  }
</style>
