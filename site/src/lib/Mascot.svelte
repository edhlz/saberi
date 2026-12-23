<!--
  The tutor's face, the same as in the app: a round robot head with ear pods and
  a black capsule visor whose eyes are an LED matrix. A real 3D model, ray cast
  per pixel on a small canvas and shaded with 1-bit ordered dithering, drawn at
  ~15 fps and paused when the tab is hidden or motion is reduced.
-->
<script lang="ts" module>
export type Mood = "idle" | "thinking" | "talk" | "happy" | "worried" | "surprised" | "excited" | "love" | "dizzy";

// ---------- eyes ----------

// Authored on a 15×7 grid; the outer columns are always empty and get cropped.
const FACES: Record<Mood | "blink" | "wink", string[]> = {
  idle: [
    "...............",
    "...##.....##...",
    "...##.....##...",
    "...##.....##...",
    "...##.....##...",
    "...##.....##...",
    "...............",
  ],
  blink: [
    "...............",
    "...............",
    "...............",
    "...............",
    "..####...####..",
    "...............",
    "...............",
  ],
  wink: [
    "...............",
    "..........##...",
    "...##.....##...",
    "..#..#....##...",
    "..#..#....##...",
    "..........##...",
    "...............",
  ],
  thinking: [
    "...............",
    "...##.....##...",
    "...##.....##...",
    "...##.....##...",
    "...............",
    "...............",
    "...............",
  ],
  talk: [
    "...............",
    "...##.....##...",
    "...##.....##...",
    "...##.....##...",
    "...##.....##...",
    "...##.....##...",
    "...............",
  ],
  happy: [
    "...............",
    "...............",
    "...##.....##...",
    "..#..#...#..#..",
    "..#..#...#..#..",
    "...............",
    "...............",
  ],
  worried: [
    "...............",
    "....#.....#....",
    "...##.....##...",
    "...##.....##...",
    "...##.....##...",
    "...............",
    "...............",
  ],
  surprised: [
    "...............",
    "..####...####..",
    "..#..#...#..#..",
    "..#..#...#..#..",
    "..#..#...#..#..",
    "..####...####..",
    "...............",
  ],
  excited: [
    "...............",
    "..#.........#..",
    "...##.....##...",
    ".....#...#.....",
    "...##.....##...",
    "..#.........#..",
    "...............",
  ],
  love: [
    ".....##.##.....",
    "....#######....",
    "....#######....",
    ".....#####.....",
    "......###......",
    ".......#.......",
    "...............",
  ],
  dizzy: [
    "...............",
    ".#...#...#...#.",
    "..#.#.....#.#..",
    "...#.......#...",
    "..#.#.....#.#..",
    ".#...#...#...#.",
    "...............",
  ],
};
const COLS = 13;
const ROWS = 7;
const BITS = Object.fromEntries(
  Object.entries(FACES).map(([k, rows]) => [k, rows.map((r) => [...r.slice(1, 14)].map((c) => c === "#"))]),
) as Record<keyof typeof FACES, boolean[][]>;

// ---------- shading ----------

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const WHITE = "#f2f1ed";
const INK = "#0c0c0d";
const FRAME_MS = 1000 / 15;

type V3 = [number, number, number];
const norm = (v: V3): V3 => {
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Key light from the upper left, in front. World axes: x right, y up, z toward the viewer.
const LIGHT = norm([-0.5, 0.55, 0.72]);

interface Ellipsoid {
  c: V3;
  r: V3;
  kind: "head" | "pod";
}
// Head slightly wider than tall; ear pods are flattened discs on its sides.
const PARTS: Ellipsoid[] = [
  { c: [0, 0, 0], r: [1, 0.9, 0.93], kind: "head" },
  { c: [-0.97, -0.02, -0.03], r: [0.17, 0.36, 0.36], kind: "pod" },
  { c: [0.97, -0.02, -0.03], r: [0.17, 0.36, 0.36], kind: "pod" },
];
/** The visor's centre sits a little low, leaving a forehead. */
const VISOR_Y = -0.05;

/** Rotation matrix (object → world) from yaw (y), pitch (x) and roll (z), row-major. */
function rotation(yaw: number, pitch: number, roll: number): number[] {
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  // Rz · Ry · Rx
  return [
    cr * cy, cr * sy * sp - sr * cp, cr * sy * cp + sr * sp,
    sr * cy, sr * sy * sp + cr * cp, sr * sy * cp - cr * sp,
    -sy, cy * sp, cy * cp,
  ];
}
/** Applies the transpose (world → object). */
const toObject = (m: number[], v: V3): V3 => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];

</script>

<script lang="ts">
  import { onMount } from "svelte";

  let {
    size = 84,
    mood = "idle",
    look = [0, 0],
    class: cls = "",
  }: { size?: number; mood?: Mood; look?: [number, number]; class?: string } = $props();

  let canvas: HTMLCanvasElement;
  let redraw = () => {};

  onMount(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      const ctx = canvas.getContext("2d")!;

      // Pixel pitch in CSS px: 2 on big renders reads as pixel art, 1 keeps small ones legible.
      const cell = size >= 90 ? 2 : 1;
      const n = Math.floor(size / cell);
      const off = (size - n * cell) / 2;
      const R = size * 0.4; // head radius in CSS px

      // LED pitch: a whole number of cells when facing forward, so the eyes stay crisp.
      const unit = cell / R;
      const k = Math.max(1, Math.round(0.105 / unit));
      const pitch = k * unit > 0.125 || k * unit < 0.08 ? 0.105 : k * unit;
      // Big LEDs show the matrix: a one-cell gap between them.
      const gap = k >= 3 && pitch === k * unit;
      const vw = (COLS * pitch) / 2 / 0.88; // visor half extents
      const vh = (ROWS * pitch) / 2 / 0.88;

      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let raf = 0;
      let last = 0;
      let t = Math.random() * 10;

      // Smoothed head pose.
      let yaw = 0;
      let pitchA = 0;
      let roll = 0;

      // Eyes: blinks, winks and a blink between expressions.
      let shown: Mood = mood;
      let blinkUntil = 0;
      let winkUntil = 0;
      let nextBlink = t + 2 + Math.random() * 3;

      function face(): boolean[][] {
        if (t < blinkUntil) return BITS.blink;
        if (t < winkUntil) return BITS.wink;
        return BITS[shown];
      }

      function draw() {
        const mood = shown;
        const at = look;

        // Pose targets per mood, plus where it's asked to look.
        let ty = at[0] * 0.42;
        let tp = at[1] * 0.3;
        let tr = 0;
        let bob = Math.sin(t * 1.6) * 0.035;
        let dx = Math.round(at[0] * 1.6);
        let dy = Math.round(-at[1] * 1.2);
        switch (mood) {
          case "thinking": {
            const scan = Math.sin(t * 1.3);
            ty += scan * 0.22;
            tp += 0.12;
            tr = 0.1;
            dx += Math.round(scan * 1.6);
            break;
          }
          case "talk":
            tp += Math.sin(t * 7) * 0.05;
            bob = Math.sin(t * 3.2) * 0.04;
            break;
          case "happy":
          case "excited":
            bob = Math.abs(Math.sin(t * (mood === "excited" ? 6 : 3.4))) * 0.07 - 0.02;
            tr = Math.sin(t * 2.2) * 0.07;
            break;
          case "worried":
            tp -= 0.12;
            tr = -0.09;
            break;
          case "surprised":
            tp += 0.1;
            break;
          case "love":
            tr = Math.sin(t * 1.8) * 0.1;
            break;
          case "dizzy":
            tr = Math.sin(t * 3) * 0.16;
            ty += Math.cos(t * 3) * 0.12;
            break;
        }
        if (!reduced) {
          // A slow idle sway, so it never looks frozen.
          ty += Math.sin(t * 0.45) * 0.08;
        } else bob = 0;
        const ease = reduced ? 1 : 0.28;
        yaw += (ty - yaw) * ease;
        pitchA += (tp - pitchA) * ease;
        roll += (tr - roll) * ease;

        const m = rotation(yaw, -pitchA, roll);
        const dir = toObject(m, [0, 0, -1]);
        const L = toObject(m, LIGHT);
        const V = toObject(m, [0, 0, 1]);
        const bits = face();

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        const white = new Path2D();
        const ink = new Path2D();

        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const x = off + i * cell;
            const y = off + j * cell;
            const wx = (x + cell / 2 - size / 2) / R;
            const wy = -(y + cell / 2 - size / 2) / R - bob;
            const o = toObject(m, [wx, wy, 3]);

            // Nearest hit among the parts.
            let best = Infinity;
            let part: Ellipsoid | null = null;
            for (const e of PARTS) {
              const ox = (o[0] - e.c[0]) / e.r[0];
              const oy = (o[1] - e.c[1]) / e.r[1];
              const oz = (o[2] - e.c[2]) / e.r[2];
              const ddx = dir[0] / e.r[0];
              const ddy = dir[1] / e.r[1];
              const ddz = dir[2] / e.r[2];
              const a = ddx * ddx + ddy * ddy + ddz * ddz;
              const b = 2 * (ox * ddx + oy * ddy + oz * ddz);
              const c = ox * ox + oy * oy + oz * oz - 1;
              const disc = b * b - 4 * a * c;
              if (disc < 0) continue;
              const hit = (-b - Math.sqrt(disc)) / (2 * a);
              if (hit > 0 && hit < best) {
                best = hit;
                part = e;
              }
            }
            if (!part) continue;

            const p: V3 = [o[0] + dir[0] * best, o[1] + dir[1] * best, o[2] + dir[2] * best];
            let nrm = norm([
              (p[0] - part.c[0]) / (part.r[0] * part.r[0]),
              (p[1] - part.c[1]) / (part.r[1] * part.r[1]),
              (p[2] - part.c[2]) / (part.r[2] * part.r[2]),
            ]);
            const facing = Math.max(0, dot(nrm, V));
            const rim = Math.pow(1 - facing, 3);
            const threshold = BAYER[(j % 4) * 4 + (i % 4)];
            let lum: number;

            if (part.kind === "pod") {
              // Grey cushions with a dark speaker disc on the outer face.
              const outer = Math.sign(part.c[0]) * (p[0] - part.c[0]) > part.r[0] * 0.55;
              const disc = Math.hypot(p[1] - part.c[1], p[2] - part.c[2]) < 0.2;
              const albedo = outer && disc ? 0.12 : 0.55;
              lum = albedo * (0.2 + 0.9 * Math.max(0, dot(nrm, L))) + rim * 0.25;
            } else {
              const sx = Math.abs(p[0]) / vw;
              const sy = Math.abs(p[1] - VISOR_Y) / vh;
              const s = p[2] > 0 ? Math.pow(sx, 3.2) + Math.pow(sy, 3.2) : 9;
              if (s <= 1) {
                // Glass: black, eyes lit, a glossy highlight that slides as the head turns.
                const col = Math.floor(p[0] / pitch + COLS / 2) - dx;
                const row = Math.floor(-(p[1] - VISOR_Y) / pitch + ROWS / 2) + dy;
                const lit = bits[row]?.[col];
                const inGap = gap && (Math.floor((p[0] / pitch + COLS / 2) * k) % k === k - 1 || Math.floor((-(p[1] - VISOR_Y) / pitch + ROWS / 2) * k) % k === k - 1);
                if (lit && !inGap) {
                  white.rect(x, y, cell, cell);
                  continue;
                }
                // A painted glint along the upper-left edge of the glass, lit only when facing the light.
                const u = p[0] / vw;
                const v = (p[1] - VISOR_Y) / vh;
                const glint = s > 0.58 && s < 0.76 && u < -0.2 && v > 0.1;
                lum = glint ? 0.85 * Math.max(0, dot(nrm, L)) + 0.2 : 0;
              } else if (s <= 1.16) {
                // The groove around the visor.
                lum = 0.22 * Math.max(0, dot(nrm, L)) + rim * 0.2;
              } else {
                lum = 0.34 + 0.9 * Math.pow(Math.max(0, dot(nrm, L)), 0.7) + rim * 0.5;
              }
            }
            (lum > threshold ? white : ink).rect(x, y, cell, cell);
          }
        }
        ctx.fillStyle = INK;
        ctx.fill(ink);
        ctx.fillStyle = WHITE;
        ctx.fill(white);
      }

      function tick(dt: number) {
        t += dt;
        const want = mood;
        if (want !== shown) {
          // Change expression behind a quick blink.
          shown = want;
          blinkUntil = t + 0.12;
        }
        if (t > nextBlink) {
          const eyesOpen = shown === "idle" || shown === "talk" || shown === "thinking" || shown === "worried";
          if (eyesOpen) {
            if (shown === "idle" && Math.random() < 0.12) winkUntil = t + 0.7;
            else blinkUntil = t + 0.13;
          }
          nextBlink = t + 2.5 + Math.random() * 4;
        }
      }

      function loop(now: number) {
        raf = requestAnimationFrame(loop);
        if (now - last < FRAME_MS) return;
        tick(last ? (now - last) / 1000 : 0);
        last = now;
        draw();
      }

      function start() {
        if (!raf && !reduced && !document.hidden) {
          last = 0;
          raf = requestAnimationFrame(loop);
        }
      }
      function stop() {
        cancelAnimationFrame(raf);
        raf = 0;
      }

      const vis = () => (document.hidden ? stop() : start());
      redraw = () => {
        shown = mood;
        draw();
      };
      draw();
      start();
      document.addEventListener("visibilitychange", vis);
      return () => {
        stop();
        document.removeEventListener("visibilitychange", vis);
      };
  });

  // Without the loop, still redraw when the expression or gaze changes.
  $effect(() => {
    void mood;
    void look[0];
    void look[1];
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) redraw();
  });
</script>

<canvas bind:this={canvas} class="mascot {cls}" style:width="{size}px" style:height="{size}px" aria-hidden="true"></canvas>
