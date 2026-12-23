<!-- Stroke icons on a 24px grid, the same set as the app's. -->
<script lang="ts" module>
  export const PATHS = {
    pen: "M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3",
    flame: "M12 3c1 3.5 5 5.6 5 10.2a5 5 0 01-10 0c0-2.6 1.4-4.2 2.6-5.2.2 1.9 1.1 2.9 2.4 3.1-.6-3.1-.2-5.6 0-8.1z",
    repeat: "M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3",
    send: "M5 12h14M13 6l6 6-6 6",
    graph: "M6 6m-2 0a2 2 0 104 0 2 2 0 10-4 0M18 8m-2 0a2 2 0 104 0 2 2 0 10-4 0M9 18m-2 0a2 2 0 104 0 2 2 0 10-4 0M8 6.5l8 1.2M7.5 7.5L8.6 16M16.4 9.4L10.5 16.8",
    plus: "M12 5v14M5 12h14",
    check: "M5 12l5 5 9-10",
    x: "M6 6l12 12M18 6L6 18",
    book: "M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 5v16M8 7h7",
    attach: "M16 7l-7.5 7.5a2 2 0 003 3L19 10a4 4 0 00-6-6l-7.5 7.5a6 6 0 008.5 8.5L20 14",
    sparkle: "M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8z",
    folder: "M3.5 7.5a2 2 0 012-2h3.8l2 2h7.2a2 2 0 012 2v7.5a2 2 0 01-2 2h-13a2 2 0 01-2-2z",
    arrowRight: "M5 12h14M13 6l6 6-6 6",
    download: "M12 4v11M7 10l5 5 5-5M5 20h14",
    target: "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 9a3 3 0 100 6 3 3 0 000-6z",
    layers: "M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 13L12 17.5l8.5-4.5",
    dumbbell: "M6.5 7.5v9M3.5 10v4M17.5 7.5v9M20.5 10v4M6.5 12h11",
    flag: "M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11",
    clock: "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 7.5V12l3 2",
    chevronDown: "M6 9l6 6 6-6",
    key: "M14.5 3.5a6 6 0 00-5.7 7.9L3.5 16.7V20.5h3.8v-2h2v-2h2l1.2-1.2a6 6 0 102-11.8zM16 7.5h.01",
  };
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 16, class: cls = "" }: { name: IconName; size?: number; class?: string } = $props();
</script>

<svg
  class={cls}
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"><path d={PATHS[name]} /></svg>
