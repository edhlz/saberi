// The README's charts, into docs/charts/*.svg:  bun scripts/charts/index.ts
//
// Every number here is computed or measured, never made up:
// - memory and gaps: FSRS-5 with its default parameters, as the app schedules reviews
//   (fsrs.ts, a copy of src-tauri/src/fsrs.rs);
// - dictation: measured with the app's own transcription test (see DICTATION below);
// - installers: the sizes of a release's files on GitHub (INSTALLERS below).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { first, intervalDays, next, retrievability, gaps } from "./fsrs";
import { C, barChart, br, lineChart, type Point } from "./svg";

const OUT = join(import.meta.dir, "..", "..", "docs", "charts");
mkdirSync(OUT, { recursive: true });
const save = (name: string, svg: string) => {
  writeFileSync(join(OUT, name), svg);
  console.log("docs/charts/" + name);
};
const pct = (r: number) => `${Math.round(r * 100)}%`;

// ---------- 1. memory over 90 days ----------
{
  const DAYS = 90;
  const s0 = first(3).stability;
  const alone: Point[] = [];
  for (let d = 0; d <= DAYS; d += 0.5) alone.push({ x: d, y: retrievability(d, s0) * 100 });
  for (const at of [7, 30, 90]) Object.assign(alone.find((p) => p.x === at)!, { label: pct(retrievability(at, s0)), below: true, marked: true });

  // Reviewed when the app schedules it, answered "Lembrei" (3) every time.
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
      saberi.push({ x: d, y: 100, marked: true, label: `dia ${d}` });
      continue;
    }
    since = d - last;
    saberi.push({ x: d, y: retrievability(since, m.stability) * 100 });
  }
  const end = saberi[saberi.length - 1];
  Object.assign(end, { label: pct(end.y / 100), marked: true });

  save(
    "memoria.svg",
    lineChart(
      {
        title: "Quanto você ainda lembra",
        subtitle: "Chance de lembrar uma ideia nos 90 dias depois da lição · maior é melhor",
        note: `Com ${reviews.length} revisões curtas (dias ${reviews.join(", ")}), a ideia segue acima de 90%. Sem revisar, cai para ${pct(retrievability(DAYS, s0))} em 90 dias.`,
        source: "Fonte: modelo FSRS-5 com os parâmetros padrão, o mesmo que agenda as revisões no app (src-tauri/src/fsrs.rs); resposta \"Lembrei\" em cada revisão.",
      },
      {
        series: [
          { label: "Com o Saberi", color: C.mint, points: saberi, marker: "dot" },
          { label: "Sem revisar", color: C.grey, dashed: true, points: alone, marker: "triangle" },
        ],
        x: [0, DAYS],
        y: [0, 105],
        xTicks: [0, 7, 14, 30, 49, 60, 90].map((at) => ({ at, label: at ? `${at} d` : "lição" })),
        yTicks: [0, 25, 50, 75, 90, 100].map((at) => ({ at, label: `${at}%` })),
        xTitle: "Dias depois da lição",
        yTitle: "Chance de lembrar",
        band: [90, 100, "o Saberi revisa antes de cair abaixo de 90%"],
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
    "intervalos.svg",
    lineChart(
      {
        title: "Quando cada ideia volta",
        subtitle: "Dias até a próxima revisão, a cada vez que você responde · cada acerto afasta a próxima",
        note: `Acertando sempre, ${N} revisões cobrem ${br(total)} dias (cerca de ${br(total / 30)} meses). Quando custa lembrar, ela volta antes.`,
        source: "Fonte: modelo FSRS-5 com os parâmetros padrão (src-tauri/src/fsrs.rs), meta de 90% de chance de lembrar. \"Na hora\" (nota 4) afasta ainda mais.",
      },
      {
        series: [
          { label: "Lembrei · nota 3", color: C.mint, points: pts(good, false), marker: "dot" },
          { label: "Com esforço · nota 2", color: C.sun, points: pts(hard, true), marker: "square", dashed: true },
        ],
        x: [0.6, N + 0.4],
        y: [0.5, 500],
        log: true,
        xTicks: Array.from({ length: N }, (_, i) => ({ at: i + 1, label: `${i + 1}ª revisão` })),
        yTicks: [1, 3, 10, 30, 100, 300].map((at) => ({ at, label: `${at}` })),
        xTitle: "Revisão",
        yTitle: "Dias até a próxima (escala log)",
      },
    ),
  );
}

// ---------- 3. dictation speed ----------
// Measured on 2026-12-05 with the app's own test, dictation::tests::transcribes_a_wav (release
// build): 33 s of speech (whisper.cpp's samples/jfk.wav three times), KX_LANG=en, the time of the
// second run with the model already loaded, median of 3. GPU: RTX 3060 Laptop through Vulkan;
// CPU: Ryzen 7 5800H (GGML_VK_VISIBLE_DEVICES="").
const DICTATION = [
  { model: "Base", size: "60 MB", gpu: 1.16, cpu: 1.92 },
  { model: "Small", size: "190 MB", gpu: 0.444, cpu: 6.87 },
  { model: "Turbo", size: "574 MB · o mais preciso", gpu: 0.751, cpu: 32.47 },
];
{
  const secs = (v: number) => (v < 1 ? `${br(v, 2)} s` : `${br(v, 1)} s`);
  save(
    "ditado.svg",
    barChart(
      {
        title: "Ditado em menos de 1 segundo",
        subtitle: "Segundos para transcrever 33 s de fala · menor é melhor · o áudio não sai da máquina",
        note: "No Base, a GPU perde parte da vantagem: o modelo pequeno repete frases e gera mais texto.",
        source: "Medido: RTX 3060 Laptop (Vulkan) e Ryzen 7 5800H; mediana de 3 execuções com o modelo carregado; teste transcribes_a_wav do app.",
      },
      {
        groups: DICTATION.map((d) => ({
          label: d.model,
          detail: d.size,
          bars: [
            { value: d.gpu, color: C.mint, label: secs(d.gpu) },
            { value: d.cpu, color: C.grey, label: secs(d.cpu) },
          ],
        })),
        max: 36,
        legend: [
          { label: "GPU (Vulkan)", color: C.mint, marker: "bar" },
          { label: "Só CPU", color: C.grey, marker: "bar" },
        ],
        ticks: [0, 5, 10, 15, 20, 25, 30, 35].map((at) => ({ at, label: `${at} s` })),
        xTitle: "Tempo de transcrição",
        right: 360,
        side: (g) => {
          const [gpu, cpu] = g.bars.map((b) => b.value);
          return `${br(cpu / gpu, cpu / gpu < 10 ? 1 : 0)}× mais rápido`;
        },
      },
    ),
  );
}

// ---------- 4. installer sizes ----------
// From GitHub's API, in bytes:  gh release view v0.1.3 --json assets
const RELEASE = "0.1.3";
const INSTALLERS: [string, string, number, string][] = [
  ["Windows x64", ".exe", 13289865, C.sky],
  ["macOS Apple Silicon", ".dmg", 9995110, C.ink],
  ["macOS Intel", ".dmg", 10700532, C.ink],
  ["Linux x64", ".deb", 22358820, C.mint],
  ["Linux x64", ".rpm", 22361931, C.mint],
  ["Linux x64", ".AppImage", 97171960, C.mintDim],
  ["Linux ARM64", ".deb", 10786170, C.lilac],
  ["Linux ARM64", ".rpm", 10796449, C.lilac],
  ["Linux ARM64", ".AppImage", 86927880, C.lilacDim],
];
{
  const mb = (b: number) => b / 1048576;
  save(
    "instaladores.svg",
    barChart(
      {
        title: "Leve para baixar",
        subtitle: "Tamanho de cada instalador, em MB · com o tutor, o grafo, os PDFs e o ditado",
        note: "O AppImage leva junto as bibliotecas que usa, para abrir em qualquer distribuição; os outros usam as do sistema.",
        source: `Fonte: arquivos da Release v${RELEASE} no GitHub (github.com/edhlz/saberi/releases). Os modelos de voz são baixados depois, só se você usar o ditado.`,
      },
      {
        groups: INSTALLERS.map(([os, kind, bytes, color]) => ({
          label: `${os} ${kind}`,
          bars: [{ value: mb(bytes), color, label: `${br(mb(bytes), 1)} MB` }],
        })),
        max: 100,
        legend: [
          { label: "Windows", color: C.sky, marker: "bar" },
          { label: "macOS", color: C.ink, marker: "bar" },
          { label: "Linux x64", color: C.mint, marker: "bar" },
          { label: "Linux ARM64", color: C.lilac, marker: "bar" },
        ],
        ticks: [0, 20, 40, 60, 80, 100].map((at) => ({ at, label: `${at}` })),
        xTitle: "MB",
        left: 480,
      },
    ),
  );
}
