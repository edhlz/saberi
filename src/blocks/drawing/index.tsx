// A drawing the tutor makes (kx-drawing): for anything worth seeing that no other block draws, as
// SVG on a canvas, built up step by step.
import { defineBlock } from "../types";
import "./drawing.css";
import { parseDrawing } from "./parse";
import { Drawing } from "./Drawing";
import { t } from "../../lib/i18n";

export const drawing = defineBlock({
  tag: "kx-drawing",
  parse: parseDrawing,
  render: (spec) => <Drawing spec={spec} />,
  exportMd: (spec) => `_(${t("desenho")}${spec.title ? `: ${spec.title}` : ""})_`,
  prompt: `\`\`\`kx-drawing
{"title":"A lever","w":480,"h":240,"svg":"<line x1='60' y1='150' x2='420' y2='150' stroke='#ecebe7' stroke-width='8' stroke-linecap='round'/><polygon points='240,154 222,196 258,196' fill='#96969b'/><text x='240' y='222' text-anchor='middle'>fulcrum</text>","note":"A bar resting on a point.","steps":[{"svg":"<line x1='60' y1='60' x2='60' y2='138' stroke='#f59ac0' stroke-width='4' marker-end='url(#tip-rose)'/><defs><marker id='tip-rose' viewBox='0 0 10 10' refX='5' refY='5' markerWidth='5' markerHeight='5' orient='auto'><path d='M0,0 L10,5 L0,10 z' fill='#f59ac0'/></marker></defs><text x='40' y='48' fill='#f59ac0'>load, 2 m from the fulcrum</text>","note":"A weight far from the fulcrum."},{"svg":"<line x1='330' y1='60' x2='330' y2='138' stroke='#8fe0bd' stroke-width='4' marker-end='url(#tip-mint)'/><defs><marker id='tip-mint' viewBox='0 0 10 10' refX='5' refY='5' markerWidth='5' markerHeight='5' orient='auto'><path d='M0,0 L10,5 L0,10 z' fill='#8fe0bd'/></marker></defs><text x='330' y='48' text-anchor='middle' fill='#8fe0bd'>effort, 1 m away</text>","note":"Which force must be bigger to balance it?"}]}
\`\`\`
A drawing you make yourself, in SVG, for whatever is worth seeing and has no block of its own: a cell and its parts, the heart's chambers and the blood's path, a lever, pulleys or a block on a slope with its forces, light through a lens, a circuit's layout, a map sketch, a guitar chord or a piano keyboard, a fraction as parts of a shape, a geometry construction, a user interface. Prefer the dedicated blocks where they fit (graphs, diagrams of boxes, molecules, chess, 3D parts).
- "w","h": the canvas size (default 480×300); coordinates in it, y down. "svg": the shapes there from the start; "steps": [{"svg","note"}], each added on top of what's there, to build the picture as you explain (show, ask what comes next, then reveal); "replace": true on a step starts over. "note" is shown under the drawing at that step.
- Elements: rect, circle, ellipse, line, polyline, polygon, path, text (with tspan), g (with transform), defs with marker and linearGradient/radialGradient. No images, links, scripts, CSS or animation (they are removed). Use single quotes inside the SVG so the JSON stays valid.
- The background is dark. Colours: text and lines #ecebe7, muted #96969b, faint lines #3e3e43, fills #2a2a2e, and the accents #8fe0bd (mint), #f3dc55 (sun), #f59ac0 (rose), #c4adff (lilac), #9cc2ff (sky), #ffb38a (peach). Text is 14px by default, at least 12; short labels, placed where they don't overlap the shapes.
- Draw it carefully: work out the coordinates so parts meet where they should, and keep everything inside the canvas.`,
});
