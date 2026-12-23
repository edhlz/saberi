// A 3D part (kx-model): the tutor describes it as a feature tree, the app builds the solid and
// shows it step by step. For learning CAD (Onshape, SolidWorks, Fusion), technical drawing and
// solids in geometry. The heavy parts (three.js, Manifold) load only when one shows up.
import { defineBlock } from "../types";
import "./model.css";
import { parseModel } from "./parse";
import { ModelView } from "./Model";
import { t } from "../../lib/i18n";

export const model = defineBlock({
  tag: "kx-model",
  parse: parseModel,
  render: (spec) => <ModelView spec={spec} />,
  exportMd: (spec) => `_(${t("peça 3D")}${spec.title ? `: ${spec.title}` : ""})_`,
  prompt: `\`\`\`kx-model
{"title":"L bracket","units":"mm","ops":[{"op":"sketch","id":"profile","name":"Sketch 1","plane":"right","profile":[[0,0],[50,0],[50,60],[40,60],[40,10],[0,10]],"note":"The L profile on the Right plane, fully defined: 50 base, 60 high, walls of 10."},{"op":"extrude","sketch":"profile","depth":80,"name":"Extrude 1","note":"One extrusion makes the base and the wall together."},{"op":"hole","plane":"top","offset":10,"at":[[20,20],[60,20]],"d":10,"name":"Hole 1"},{"op":"hole","plane":"front","offset":40,"at":[[40,40]],"d":10,"name":"Hole 2"},{"op":"fillet","sketch":"profile","corner":4,"r":5,"name":"Fillet 1","note":"Fillets come last: they round the inner corner where the part would crack."}]}
\`\`\`
A part in 3D, built by the app from a feature tree as a CAD program builds it, and shown step by step: the learner turns it, zooms, clicks each feature to see the part up to it, and can save it as an STL. For CAD and 3D modelling (Onshape, SolidWorks, Fusion 360, FreeCAD), technical drawing (views, sections), mechanical parts, and solids in geometry and calculus (prisms, cylinders, cones, solids of revolution). To practise, show a part and ask them to model it in their program and send a screenshot (a kx-question of kind "photo"); to explain, show two trees side by side in two blocks.
- Planes as in Onshape: "top" is XY, "front" is XZ (its normal points to -Y, toward the viewer), "right" is YZ. A sketch's points are [u,v] in that plane: top (x,y), front (x,z), right (y,z). "offset" moves the plane along its axis (top: z, front: y, right: x).
- "sketch": {"id","plane","offset","profile","circles"}: "profile" is ONE closed outline, its corners in order (straight segments; no need to repeat the first point). "circles": [{"c":[u,v],"d":diameter}]: inside the outline they are holes in it; with no outline, discs.
- "extrude": {"sketch","depth","both","flip","cut"}: along the plane's normal (top: +z, front: -y, right: +x); "flip": true the other way; "both": true symmetric, half each side; "cut": true removes material ("depth":"through" cuts through all).
- "revolve": {"sketch","axis","angle","cut"}: about the sketch's vertical axis (u = 0, "axis":"v", the default) or horizontal one (v = 0, "axis":"u"); draw the profile on the positive side of it. "angle" defaults to 360.
- "hole": {"plane","offset","at":[[u,v],...],"d","depth"}: holes of diameter "d" at points of a plane, through all unless "depth" is given (a blind hole, drilled against the plane's normal; "flip": true along it).
- "fillet" {"sketch","corner" or "corners","r"} and "chamfer" {"sketch","corners","d"}: round or bevel corners of a sketch's outline (0-based indices of its points), along every extrusion or revolve made from it: the edges that run along the extrusion.
- "section": {"plane","offset"} at the top level opens the part cut, as a section view in technical drawing: the half nearest the viewer taken away along a plane parallel to "plane", at "offset" along its axis (top: z, front: y, right: x; leave it out for the middle), the cut face hatched. Whenever you explain or ask about the inside of a part (a section view, a hole's depth or step, a counterbore, a wall's thickness, a hollow solid of revolution, the shape a plane cuts from a solid in geometry), open it with "section" already set: the learner sees the cut at once, instead of imagining it or having to find the control. The learner can also turn the cut on, move it and change its plane on any part.
- Lengths in mm unless "units" says otherwise; up to 24 operations, in the order a careful modeller would make them (sketch, then its feature; holes and fillets last). "name": as their CAD program names features, in the learner's language ("Esboço 1", "Extrusão 1"). "note": one sentence on what the step does and why, shown when they pick it.
- Work out the coordinates before writing: each feature must touch the part (a hole's plane at the face it starts on, a second extrusion joined to the first).`,
});
