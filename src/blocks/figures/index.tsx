// Figures the tutor asks the app to draw: graphs of functions (kx-plot), number lines
// (kx-numberline), probability trees (kx-tree), diagrams of boxes and arrows (kx-diagram) and
// structural formulas (kx-molecule). The JSON is read in parse.ts, diagram.ts and molecule.ts,
// where expressions go through a small parser of their own, never eval, and the layout is
// worked out by the app, never by the model.
import { defineBlock } from "../types";
import "./figures.css";
import { parseNumberLine, parsePlot, parseTree } from "./parse";
import { Plot } from "./Plot";
import { NumberLine, ProbTree } from "./Figures";
import { parseDiagram } from "./diagram";
import { parseMolecule } from "./molecule";
import { Diagram, Molecule } from "./Diagrams";
import { t } from "../../lib/i18n";

const titled = (kind: string, title?: string) => `_(${kind}${title ? `: ${title}` : ""})_`;

export const plot = defineBlock({
  tag: "kx-plot",
  parse: parsePlot,
  render: (spec) => <Plot spec={spec} />,
  exportMd: (spec) => titled(t("gráfico"), spec.title),
  prompt: `\`\`\`kx-plot
{"title":"Tangent to $x^2$ at $x=a$","x":[-3,3],"y":[-2,9],"functions":[{"expr":"x^2","label":"$f(x)=x^2$"},{"expr":"2a(x-a)+a^2","label":"tangent","dashed":true}],"points":[{"x":"a","y":"a^2","label":"P"}],"sliders":[{"name":"a","min":-2,"max":2,"step":0.1,"value":1}]}
\`\`\`
A graph the app draws, on axes with a grid; the learner can read values by pointing at it. For anything with a curve, a quantity against another or positions on a plane: a function's shape, a slope or tangent, an area under a curve, how a parameter changes a curve, intersections, geometry, vectors and forces in physics (segments with "arrow", "equal": true), motion graphs (position, velocity against time), a population growing, a reaction's rate or energy against time. A slider lets them move a parameter and watch the effect: ask them to predict what will happen first, then let them check on the graph.
- "functions": up to 6, each {"expr", "label", "dashed", "fill":[a,b]} ("fill" shades the area between the curve and the x axis from a to b). "expr" is in x and the slider names, in plain notation: + - * / ^, parentheses, 2x, sin cos tan sqrt abs exp ln log, pi, e. No LaTeX in "expr".
- "points": {"x","y","label","open"} ("open": a hollow point, for a hole or a jump). "segments": {"from":[x,y],"to":[x,y],"arrow":true for a vector,"dashed","label"}. Coordinates are numbers or expressions in the slider names.
- "x" and "y": the visible ranges. Give "y" whenever there is a slider, so the view stays put while it moves. "equal": true for the same scale on both axes (geometry, vectors).
- "sliders": up to 3, {"name" (a short letter, not x, y or e),"min","max","step","value","label"}.
- Labels and the title may use $...$; point and segment labels show as plain text.
- "table": up to 12 x values; a table of every function's value at them shows under the graph (and follows the sliders). Use it to connect a formula to numbers: computing a few values by hand, then seeing the curve.
- "note": a sentence shown under the figure, on what to look at in it (optional).
`,
});

export const numberline = defineBlock({
  tag: "kx-numberline",
  parse: parseNumberLine,
  render: (spec) => <NumberLine spec={spec} />,
  exportMd: (spec) => titled(t("reta numérica"), spec.title),
  prompt: `\`\`\`kx-numberline
{"title":"Solution of $x^2-4x-5 ≥ 0$","intervals":[{"from":null,"to":-1,"label":"x ≤ −1"},{"from":5,"to":null,"label":"x ≥ 5"}],"points":[{"x":2,"open":true,"label":"2"}],"marks":[-1,2,5]}
\`\`\`
A number line, for inequalities, intervals, unions and intersections, absolute value, sign charts. Each interval is drawn on its own row above the axis: "from"/"to" are numbers or expressions ("sqrt(2)", "-pi/2"), null for no end (an arrow to ±∞); "from_open"/"to_open": true for a strict inequality (hollow end). "points" sit on the axis ("open" for a hollow one). "marks": the values to label under the axis (roots, ends), instead of evenly spaced ticks. "range" is optional.
- "note": a sentence shown under the figure, on what to look at in it (optional).`,
});

export const tree = defineBlock({
  tag: "kx-tree",
  parse: parseTree,
  render: (spec) => <ProbTree spec={spec} />,
  exportMd: (spec) => titled(t("árvore de probabilidade"), spec.title),
  prompt: `\`\`\`kx-tree
{"title":"Two coins","children":[{"label":"Heads","p":"1/2","children":[{"label":"Heads","p":"1/2","result":"1/4","highlight":true},{"label":"Tails","p":"1/2","result":"1/4"}]},{"label":"Tails","p":"1/2","children":[{"label":"Heads","p":"1/2","result":"1/4"},{"label":"Tails","p":"1/2","result":"1/4"}]}]}
\`\`\`
A probability tree, drawn left to right: for experiments in stages, conditional probability, with or without replacement. Each branch has a "label" and its probability "p" (as text: "1/2", "0.3", "2/5"); "children" for the next stage (up to 4 stages, 32 outcomes). "result" on a leaf: that outcome's probability (the product along the path). "highlight": true on a node lights the path to it, to point at the outcomes an event takes in. When the result is what you are asking, leave "result" out.
- "note": a sentence shown under the figure, on what to look at in it (optional).`,
});

export const diagram = defineBlock({
  tag: "kx-diagram",
  parse: parseDiagram,
  render: (spec) => <Diagram spec={spec} />,
  exportMd: (spec) => titled(t("diagrama"), spec.title),
  prompt: `\`\`\`kx-diagram
{"title":"Photosynthesis","layout":"flow","nodes":[{"id":"light","label":"Sunlight","color":"orange"},{"id":"in","label":"CO_2 + H_2O","sub":"from air and soil"},{"id":"leaf","label":"Chloroplast","sub":"in the leaf","color":"green","shape":"round"},{"id":"out","label":"C_6H_{12}O_6 + O_2"}],"edges":[{"from":"light","to":"leaf","label":"energy"},{"from":"in","to":"leaf"},{"from":"leaf","to":"out"}]}
\`\`\`
Boxes joined by arrows; the app lays them out. For ideas in any subject that are a structure rather than a curve: a process or mechanism in steps (digestion, an electric circuit's current path, how a bill becomes law, an algorithm), causes and consequences (of a war, of a climate change), a classification or hierarchy (living things, types of rock, parts of a cell, a sentence's grammar), a concept map of how ideas relate, a cycle (water, carbon, cell, Krebs, rock, supply and demand), a food chain, a reaction scheme, events in time.
- "layout": "flow" (left to right along the arrows, the default), "down" (top to bottom: hierarchies, classifications, family trees), "cycle" (around a circle in the order the nodes are listed; join each to the next) or "timeline" (events on a line in the order listed; edges are not drawn, put the date in "sub").
- "nodes": up to 18, each {"id","label","sub","color","shape"}. "label" is short (a few words); "sub" is an optional smaller line under it (a date, a detail, a formula). "color": blue, orange, green, purple or red, to group nodes of a kind (inputs and outputs, one side and the other); leave it out for a plain box. "shape": "round" for a pill.
- "edges": up to 32, {"from","to","label","dashed","both","arrow":false} with the nodes' ids. "label" says what the arrow means ("produces", "eats", "causes", "is a"). "both": arrows at both ends (a reversible reaction, an exchange); "arrow": false for a plain line.
- In labels: H_2O, SO_4^{2-}, Na^+, x^2 for sub and superscripts; \\to, \\Delta and Greek letters work; no other LaTeX.
- "note": a sentence shown under the figure, on what to look at in it (optional).`,
});

export const molecule = defineBlock({
  tag: "kx-molecule",
  parse: parseMolecule,
  render: (spec) => <Molecule spec={spec} />,
  exportMd: (spec) => titled(t("molécula"), spec.title),
  prompt: `\`\`\`kx-molecule
{"title":"Water","atoms":[{"id":"o","el":"O","lone":2},{"id":"h1","el":"H"},{"id":"h2","el":"H"}],"bonds":[{"from":"o","to":"h1"},{"from":"o","to":"h2"}]}
\`\`\`
A structural formula; the app places the atoms, so give only which atoms there are and how they bond. For the shape and bonding of a molecule or ion: Lewis structures, functional groups, isomers, organic chains and rings, resonance, why a molecule is polar. One molecule or ion per block (an ionic pair like Na^+ Cl^- can share one, unbonded).
- "atoms": up to 40, each {"id","el","charge","lone","highlight"}. "el" is the element symbol, or a condensed group such as "CH3", "OH", "COOH", "R". "charge": "+", "-", "2-", "δ+" (partial charges too). "lone": the number of lone pairs, drawn as dots (for Lewis structures; leave it out otherwise). "highlight": true to circle an atom you are pointing at (a functional group, the atom that changes).
- "bonds": up to 60, {"from","to","order","dashed"} with the atoms' ids. "order": 1, 2 or 3, or 1.5 for an aromatic bond. "dashed": true for a hydrogen bond or a bond that is forming or breaking.
- "skeletal": true draws a skeletal (line) formula: carbons are unlabelled corners and you leave out the hydrogens on carbon. Otherwise list every atom, hydrogens included.
- "note": a sentence shown under the figure, on what to look at in it (optional).`,
});
