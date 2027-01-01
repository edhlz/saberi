// A small SVG chart kit for the README, in the app's look (src/styles/base.css): a
// dark card with the light from above, a large title, the legend, the plot with its numbers on the
// points, and the note and source underneath. GitHub shows it at about half its size, so no text
// here is under 20. No dependencies, so anyone can run it: `bun scripts/charts/index.ts`.

export const C = {
  bg: "#0e0e10",
  ink: "#e6e5e1",
  sub: "#c0bfba",
  faint: "#96969b",
  grid: "#26262a",
  axis: "#3b3b40",
  /** The app's palette: green is what holds (with Saberi, right), sun what takes effort. */
  green: "#aad168",
  greenDim: "#6f8a43",
  sun: "#f3dc55",
  sky: "#6ebdf3",
  lilac: "#ab82d8",
  lilacDim: "#8a6ab2",
  grey: "#8a8a90",
};

const W = 1600;
const H = 960;
const FONT = "'DejaVu Sans', 'Segoe UI', Helvetica, Arial, sans-serif";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const n2 = (v: number) => (Math.round(v * 10) / 10).toString();

export interface Frame {
  title: string;
  subtitle: string;
  note: string;
  source: string;
}

interface Text {
  x: number;
  y: number;
  text: string;
  size?: number;
  weight?: number;
  color?: string;
  anchor?: "start" | "middle" | "end";
  spacing?: number;
}
const text = (t: Text) =>
  `<text x="${n2(t.x)}" y="${n2(t.y)}" font-size="${t.size ?? 24}" font-weight="${t.weight ?? 400}" fill="${t.color ?? C.ink}" text-anchor="${t.anchor ?? "start"}"${t.spacing ? ` letter-spacing="${t.spacing}"` : ""}>${esc(t.text)}</text>`;

/** Lines of at most `max` characters, broken at spaces. */
function wrap(s: string, max: number): string[] {
  const out = [""];
  for (const w of s.split(" ")) {
    const line = out[out.length - 1];
    if (line && line.length + 1 + w.length > max) out.push(w);
    else out[out.length - 1] = line ? `${line} ${w}` : w;
  }
  return out;
}

/** The page around a chart: everything but the plot. */
function page(f: Frame, legend: string, plot: string) {
  // On two lines when it needs them, of about the same length: no word left alone.
  const source = f.source.length > 136 ? wrap(f.source, Math.ceil(f.source.length / 2) + 6) : [f.source];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">
<defs><radialGradient id="light" cx="50%" cy="0%" r="70%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.08"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>
<rect width="${W}" height="${H}" rx="28" fill="${C.bg}"/>
<rect width="${W}" height="${H}" rx="28" fill="url(#light)"/>
${text({ x: 72, y: 104, text: f.title, size: 60, weight: 800, spacing: -1 })}
${text({ x: 72, y: 158, text: f.subtitle, size: 27, color: C.sub })}
${legend}
${plot}
${text({ x: 72, y: H - 112, text: f.note, size: 23, color: C.ink })}
<line x1="72" x2="${W - 72}" y1="${H - 88}" y2="${H - 88}" stroke="${C.axis}" stroke-width="1"/>
${source.map((line, i) => text({ x: 72, y: H - 54 + i * 28, text: line, size: 20, color: C.faint })).join("\n")}
</svg>
`;
}

export interface LegendItem {
  label: string;
  color: string;
  dashed?: boolean;
  marker?: "dot" | "square" | "triangle" | "bar";
}

function legend(items: LegendItem[], y = 222) {
  let x = 72;
  return items
    .map((it) => {
      const sample =
        it.marker === "bar"
          ? `<rect x="${x}" y="${y - 13}" width="34" height="16" rx="3" fill="${it.color}"/>`
          : `<line x1="${x}" x2="${x + 58}" y1="${y - 6}" y2="${y - 6}" stroke="${it.color}" stroke-width="4"${it.dashed ? ' stroke-dasharray="7 6"' : ""}/>` +
            marker(x + 29, y - 6, it.marker ?? "dot", it.color, !!it.dashed);
      const label = text({ x: x + (it.marker === "bar" ? 46 : 72), y, text: it.label, size: 23, color: C.ink });
      x += (it.marker === "bar" ? 46 : 72) + it.label.length * 12.6 + 54;
      return sample + label;
    })
    .join("\n");
}

function marker(x: number, y: number, kind: string, color: string, hollow: boolean) {
  const fill = hollow ? C.bg : color;
  if (kind === "square") return `<rect x="${n2(x - 6)}" y="${n2(y - 6)}" width="12" height="12" fill="${fill}" stroke="${color}" stroke-width="2.5"/>`;
  if (kind === "triangle") return `<path d="M${n2(x)},${n2(y - 7)} L${n2(x + 7)},${n2(y + 6)} L${n2(x - 7)},${n2(y + 6)}Z" fill="${fill}" stroke="${color}" stroke-width="2.5"/>`;
  return `<circle cx="${n2(x)}" cy="${n2(y)}" r="6.5" fill="${fill}" stroke="${color}" stroke-width="2.5"/>`;
}

// ---------- line charts ----------

export interface Point {
  x: number;
  y: number;
  /** Shown by the point; `below` puts it under the line. */
  label?: string;
  below?: boolean;
  marked?: boolean;
}
export interface Series extends LegendItem {
  points: Point[];
  width?: number;
}

export function lineChart(
  f: Frame,
  o: {
    series: Series[];
    x: [number, number];
    y: [number, number];
    xTicks: { at: number; label: string }[];
    yTicks: { at: number; label: string }[];
    xTitle: string;
    yTitle: string;
    /** Shaded horizontal band: [from, to, label]; the label sits just under it. */
    band?: [number, number, string];
    /** A logarithmic y axis, for values that grow by orders of magnitude. */
    log?: boolean;
  },
) {
  const L = 170;
  const R = W - 90;
  const T = 280;
  const B = H - 260;
  const sx = (v: number) => L + ((v - o.x[0]) / (o.x[1] - o.x[0])) * (R - L);
  const ty = (v: number) => (o.log ? Math.log10(v) : v);
  const sy = (v: number) => B - ((ty(v) - ty(o.y[0])) / (ty(o.y[1]) - ty(o.y[0]))) * (B - T);
  const parts: string[] = [];
  if (o.band) {
    const [a, b, label] = o.band;
    parts.push(`<rect x="${L}" y="${n2(sy(b))}" width="${R - L}" height="${n2(sy(a) - sy(b))}" fill="${C.green}" opacity="0.10"/>`);
    parts.push(text({ x: R - 10, y: sy(a) + 28, text: label, size: 21, color: C.green, anchor: "end", weight: 600 }));
  }
  for (const t of o.yTicks) {
    parts.push(`<line x1="${L}" x2="${R}" y1="${n2(sy(t.at))}" y2="${n2(sy(t.at))}" stroke="${C.grid}" stroke-width="1"/>`);
    parts.push(text({ x: L - 18, y: sy(t.at) + 8, text: t.label, size: 22, color: C.sub, anchor: "end" }));
  }
  for (const t of o.xTicks) {
    parts.push(`<line x1="${n2(sx(t.at))}" x2="${n2(sx(t.at))}" y1="${T}" y2="${B}" stroke="${C.grid}" stroke-width="1"/>`);
    parts.push(text({ x: sx(t.at), y: B + 36, text: t.label, size: 22, color: C.sub, anchor: "middle" }));
  }
  parts.push(`<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" stroke="${C.axis}" stroke-width="1.5"/>`);
  parts.push(text({ x: (L + R) / 2, y: B + 78, text: o.xTitle, size: 23, color: C.sub, anchor: "middle" }));
  parts.push(`<text transform="translate(${L - 92} ${(T + B) / 2}) rotate(-90)" font-size="23" fill="${C.sub}" text-anchor="middle">${esc(o.yTitle)}</text>`);
  for (const s of o.series) {
    const d = s.points.map((p, i) => `${i ? "L" : "M"}${n2(sx(p.x))},${n2(sy(p.y))}`).join(" ");
    parts.push(
      `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width ?? 4}" stroke-linejoin="round" stroke-linecap="round"${s.dashed ? ' stroke-dasharray="8 7"' : ""}/>`,
    );
    for (const p of s.points) {
      if (p.marked) parts.push(marker(sx(p.x), sy(p.y), s.marker ?? "dot", s.color, !!s.dashed));
      if (p.label)
        parts.push(text({ x: sx(p.x), y: sy(p.y) + (p.below ? 38 : -18), text: p.label, size: 24, weight: 700, color: s.color, anchor: "middle" }));
    }
  }
  return page(f, legend(o.series), parts.join("\n"));
}

// ---------- horizontal bar charts ----------

export interface BarGroup {
  label: string;
  /** Under the label, smaller. */
  detail?: string;
  bars: { value: number; color: string; label: string }[];
}

export function barChart(
  f: Frame,
  o: {
    groups: BarGroup[];
    max: number;
    legend: LegendItem[];
    ticks: { at: number; label: string }[];
    xTitle: string;
    side?: (g: BarGroup) => string;
    /** Where the bars start and end: room for long labels on the left, a note on the right. */
    left?: number;
    right?: number;
  },
) {
  const L = o.left ?? 360;
  const R = W - (o.right ?? 200);
  const T = 280;
  const B = H - 260;
  const sx = (v: number) => L + (v / o.max) * (R - L);
  const per = o.groups[0].bars.length;
  const slot = (B - T) / o.groups.length;
  const bh = Math.min(30, (slot - 18) / per);
  const parts: string[] = [];
  for (const t of o.ticks) {
    parts.push(`<line x1="${n2(sx(t.at))}" x2="${n2(sx(t.at))}" y1="${T - 6}" y2="${B}" stroke="${C.grid}" stroke-width="1"/>`);
    parts.push(text({ x: sx(t.at), y: B + 34, text: t.label, size: 21, color: C.sub, anchor: "middle" }));
  }
  parts.push(text({ x: (L + R) / 2, y: B + 74, text: o.xTitle, size: 23, color: C.sub, anchor: "middle" }));
  o.groups.forEach((g, gi) => {
    const top = T + gi * slot + (slot - per * bh - (per - 1) * 6) / 2;
    const mid = top + (per * bh + (per - 1) * 6) / 2;
    parts.push(text({ x: L - 22, y: mid + (g.detail ? -2 : 8), text: g.label, size: 25, weight: 700, anchor: "end" }));
    if (g.detail) parts.push(text({ x: L - 22, y: mid + 26, text: g.detail, size: 20, color: C.faint, anchor: "end" }));
    g.bars.forEach((b, bi) => {
      const y = top + bi * (bh + 6);
      const w = Math.max(3, sx(b.value) - L);
      parts.push(`<rect x="${L}" y="${n2(y)}" width="${n2(w)}" height="${n2(bh)}" rx="4" fill="${b.color}"/>`);
      parts.push(text({ x: L + w + 12, y: y + bh / 2 + 8, text: b.label, size: 22, weight: 700, color: b.color }));
    });
    if (o.side) parts.push(text({ x: W - 72, y: mid + 8, text: o.side(g), size: 22, weight: 700, color: C.green, anchor: "end" }));
  });
  return page(f, legend(o.legend), parts.join("\n"));
}

/** The README's memory chart: no card, for GitHub's light and dark pages, and named at the lines' ends. */
export function memoryStrip(theme: "light" | "dark", p: { saberi: Point[]; alone: Point[]; days: number; ticks: { at: number; label: string }[]; saberiEnd: string; saberiNote: string; aloneEnd: string }): string {
  const c = theme === "dark" ? { ink: C.ink, sub: "#9a9aa0", grid: "#33333a", green: C.green } : { ink: "#1b1b1e", sub: "#62626a", grid: "#d9d9de", green: "#55761a" };
  const x = (d: number) => 64 + (d / p.days) * 680;
  const y = (v: number) => 28 + (1 - v / 100) * 230;
  const path = (pts: Point[]) => pts.map((q, i) => `${i ? "L" : "M"}${n2(x(q.x))},${n2(y(q.y))}`).join("");
  const end = (pts: Point[]) => y(pts[pts.length - 1].y);
  const label = (t: Text) => text({ size: 15, color: c.sub, ...t });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 300" width="960" height="300" font-family="-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">`,
    ...[100, 50, 0].map((v) => `<path d="M64 ${y(v)}H744" stroke="${c.grid}"/>${label({ x: 54, y: y(v) + 5, text: `${v}%`, anchor: "end" })}`),
    `<path d="${path(p.alone)}" fill="none" stroke="${c.sub}" stroke-width="2.5" stroke-dasharray="6 6"/>`,
    `<path d="${path(p.saberi)}" fill="none" stroke="${c.green}" stroke-width="3" stroke-linejoin="round"/>`,
    ...p.saberi.filter((q) => q.marked && q.y === 100).map((q) => `<circle cx="${n2(x(q.x))}" cy="${y(100)}" r="5" fill="${c.green}"/>`),
    ...p.ticks.map((t) => label({ x: x(t.at), y: 285, text: t.label, anchor: t.at ? "middle" : "start" })),
    label({ x: 758, y: end(p.saberi) + 1, text: p.saberiEnd, color: c.green, weight: 600 }),
    label({ x: 758, y: end(p.saberi) + 21, text: p.saberiNote }),
    label({ x: 758, y: end(p.alone) + 5, text: p.aloneEnd, color: c.ink, weight: 600 }),
    "</svg>",
    "",
  ].join("\n");
}
