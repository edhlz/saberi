// The READMEs' charts, into docs/<language>/*.svg:  bun scripts/charts/index.ts
// Their words in each language are in words.ts.
//
// Every number here is computed or measured, never made up:
// - memory and gaps: FSRS-5 with its default parameters, as the app schedules reviews
//   (fsrs.ts, a copy of src-tauri/src/fsrs.rs);
// - dictation: measured with the app's own transcription test (see DICTATION below);
// - installers: the sizes of a release's files on GitHub (INSTALLERS below).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { first, intervalDays, next, retrievability, gaps } from "./fsrs";
import { C, barChart, lineChart, memoryStrip, type Point } from "./svg";
import { WORDS, type Words } from "./words";

const DOCS = join(import.meta.dir, "..", "..", "docs");
const pct = (r: number) => `${Math.round(r * 100)}%`;

// Measured on 2026-12-05 with the app's own test, dictation::tests::transcribes_a_wav (release
// build): 33 s of speech (whisper.cpp's samples/jfk.wav three times), KX_LANG=en, the time of the
// second run with the model already loaded, median of 3. GPU: RTX 3060 Laptop through Vulkan;
// CPU: Ryzen 7 5800H (GGML_VK_VISIBLE_DEVICES="").
const DICTATION = [
  { model: "Base", size: "60 MB", gpu: 1.16, cpu: 1.92 },
  { model: "Small", size: "190 MB", gpu: 0.444, cpu: 6.87 },
  { model: "Turbo", size: "574 MB", best: true, gpu: 0.751, cpu: 32.47 },
];

// From GitHub's API, in bytes:  gh release view v0.1.3 --json assets
const RELEASE = "0.1.3";
const INSTALLERS: [string, string, number, string][] = [
  ["Windows x64", ".exe", 13289865, C.sky],
  ["macOS Apple Silicon", ".dmg", 9995110, C.ink],
  ["macOS Intel", ".dmg", 10700532, C.ink],
  ["Linux x64", ".deb", 22358820, C.green],
  ["Linux x64", ".rpm", 22361931, C.green],
  ["Linux x64", ".AppImage", 97171960, C.greenDim],
  ["Linux ARM64", ".deb", 10786170, C.lilac],
  ["Linux ARM64", ".rpm", 10796449, C.lilac],
  ["Linux ARM64", ".AppImage", 86927880, C.lilacDim],
];

function draw(dir: string, w: Words) {
  const num = (v: number, digits = 0) => v.toLocaleString(w.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  mkdirSync(join(DOCS, dir), { recursive: true });
  const save = (name: string, svg: string) => {
    writeFileSync(join(DOCS, dir, name), svg);
    console.log(`docs/${dir}/${name}`);
  };

  // ---------- 1. memory over 90 days ----------
  {
    const DAYS = 90;
    const s0 = first(3).stability;
    const alone: Point[] = [];
    for (let d = 0; d <= DAYS; d += 0.5) alone.push({ x: d, y: retrievability(d, s0) * 100 });
    for (const at of [7, 30, 90]) Object.assign(alone.find((p) => p.x === at)!, { label: pct(retrievability(at, s0)), below: true, marked: true });

    // Reviewed when the app schedules it, answered "Recalled" (3) every time.
    const saberi: Point[] = [];
    let m = first(3);
    let since = 0;
    let last = 0;
    const reviews: number[] = [];
    for (let d = 0; d <= DAYS; d++) {
      const due = last + intervalDays(m.stability);
      if (d === due) {
        saberi.push({ x: d, y: retrievability(d - last, m.stability) * 100 });
        m = next(m, d - last, 3);
        last = d;
        reviews.push(d);
        saberi.push({ x: d, y: 100, marked: true, label: w.memory.day(d) });
        continue;
      }
      since = d - last;
      saberi.push({ x: d, y: retrievability(since, m.stability) * 100 });
    }
    const end = saberi[saberi.length - 1];
    Object.assign(end, { label: pct(end.y / 100), marked: true });

    for (const theme of ["light", "dark"] as const)
      save(
        `memory-${theme}.svg`,
        memoryStrip(theme, {
          saberi,
          alone,
          days: DAYS,
          ticks: [0, 30, 60, 90].map((at) => ({ at, label: at ? w.memory.day(at) : w.memory.lesson })),
          saberiEnd: `${pct(end.y / 100)} ${w.memory.short.with}`,
          saberiNote: w.memory.short.reviews(reviews.length),
          aloneEnd: `${pct(retrievability(DAYS, s0))} ${w.memory.short.without}`,
        }),
      );

    save(
      "memory.svg",
      lineChart(
        {
          title: w.memory.title,
          subtitle: w.memory.subtitle,
          note: w.memory.note(reviews, pct(retrievability(DAYS, s0))),
          source: w.memory.source,
        },
        {
          series: [
            { label: w.memory.withSaberi, color: C.green, points: saberi, marker: "dot" },
            { label: w.memory.without, color: C.grey, dashed: true, points: alone, marker: "triangle" },
          ],
          x: [0, DAYS],
          y: [0, 105],
          xTicks: [0, 7, 14, 30, 49, 60, 90].map((at) => ({ at, label: at ? `${at} d` : w.memory.lesson })),
          yTicks: [0, 25, 50, 75, 90, 100].map((at) => ({ at, label: `${at}%` })),
          xTitle: w.memory.x,
          yTitle: w.memory.y,
          band: [90, 100, w.memory.band],
        },
      ),
    );
  }

  // ---------- 2. when each idea comes back ----------
  {
    const N = 5;
    const good = gaps(3, N);
    const hard = gaps(2, N);
    const pts = (g: number[], below: boolean): Point[] => g.map((d, i) => ({ x: i + 1, y: d, label: `${d} d`, below, marked: true }));
    const total = good.reduce((a, b) => a + b, 0);
    save(
      "intervals.svg",
      lineChart(
        {
          title: w.intervals.title,
          subtitle: w.intervals.subtitle,
          note: w.intervals.note(N, num(total), num(total / 30)),
          source: w.intervals.source,
        },
        {
          series: [
            { label: w.intervals.good, color: C.green, points: pts(good, false), marker: "dot" },
            { label: w.intervals.hard, color: C.sun, points: pts(hard, true), marker: "square", dashed: true },
          ],
          x: [0.6, N + 0.4],
          y: [0.5, 500],
          log: true,
          xTicks: Array.from({ length: N }, (_, i) => ({ at: i + 1, label: w.intervals.nth(i + 1) })),
          yTicks: [1, 3, 10, 30, 100, 300].map((at) => ({ at, label: `${at}` })),
          xTitle: w.intervals.x,
          yTitle: w.intervals.y,
        },
      ),
    );
  }

  // ---------- 3. dictation speed ----------
  {
    const secs = (v: number) => (v < 1 ? `${num(v, 2)} s` : `${num(v, 1)} s`);
    save(
      "dictation.svg",
      barChart(
        {
          title: w.dictation.title,
          subtitle: w.dictation.subtitle,
          note: w.dictation.note,
          source: w.dictation.source,
        },
        {
          groups: DICTATION.map((d) => ({
            label: d.model,
            detail: d.best ? `${d.size} · ${w.dictation.best}` : d.size,
            bars: [
              { value: d.gpu, color: C.green, label: secs(d.gpu) },
              { value: d.cpu, color: C.grey, label: secs(d.cpu) },
            ],
          })),
          max: 36,
          legend: [
            { label: "GPU (Vulkan)", color: C.green, marker: "bar" },
            { label: w.dictation.cpu, color: C.grey, marker: "bar" },
          ],
          ticks: [0, 5, 10, 15, 20, 25, 30, 35].map((at) => ({ at, label: `${at} s` })),
          xTitle: w.dictation.x,
          right: 360,
          side: (g) => {
            const [gpu, cpu] = g.bars.map((b) => b.value);
            return w.dictation.faster(num(cpu / gpu, cpu / gpu < 10 ? 1 : 0));
          },
        },
      ),
    );
  }

  // ---------- 4. installer sizes ----------
  {
    const mb = (b: number) => b / 1048576;
    save(
      "installers.svg",
      barChart(
        {
          title: w.installers.title,
          subtitle: w.installers.subtitle,
          note: w.installers.note,
          source: w.installers.source(RELEASE),
        },
        {
          groups: INSTALLERS.map(([os, kind, bytes, color]) => ({
            label: `${os} ${kind}`,
            bars: [{ value: mb(bytes), color, label: `${num(mb(bytes), 1)} MB` }],
          })),
          max: 100,
          legend: [
            { label: "Windows", color: C.sky, marker: "bar" },
            { label: "macOS", color: C.ink, marker: "bar" },
            { label: "Linux x64", color: C.green, marker: "bar" },
            { label: "Linux ARM64", color: C.lilac, marker: "bar" },
          ],
          ticks: [0, 20, 40, 60, 80, 100].map((at) => ({ at, label: `${at}` })),
          xTitle: "MB",
          left: 480,
        },
      ),
    );
  }
}

for (const [dir, words] of Object.entries(WORDS)) draw(dir, words);
