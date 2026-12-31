// The 3D view of a kx-model, loaded only when a part shows up: three.js draws the solid of each
// step, Manifold (WebAssembly) builds it. The view draws only when something changes (a turn, a
// zoom, another step), so a part left on screen costs nothing.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import Module, { type ManifoldToplevel } from "manifold-3d";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { buildModel, type Built, type StepView, type V3 } from "./build";
import type { ModelSpec, Plane } from "./parse";

/** The axis a cut plane moves along, and the side of it that stays: the half away from where the
 * view first looks from (front: from -Y, top: from above, right: from +X), so the cut face turns
 * to the learner. */
const CUT: Record<Plane, { axis: 0 | 1 | 2; keep: V3 }> = {
  front: { axis: 1, keep: [0, 1, 0] },
  top: { axis: 2, keep: [0, 0, -1] },
  right: { axis: 0, keep: [-1, 0, 0] },
};

/** Diagonal lines, as a section is hatched in technical drawing. */
function hatch(fill: THREE.Color, line: THREE.Color): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  g.fillStyle = `#${fill.getHexString()}`;
  g.fillRect(0, 0, 32, 32);
  g.strokeStyle = `#${line.getHexString()}`;
  g.lineWidth = 2.5;
  // Three strokes, so the line runs on across the tile's edges.
  for (const o of [-32, 0, 32]) {
    g.beginPath();
    g.moveTo(o, 32);
    g.lineTo(o + 32, 0);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let manifold: Promise<ManifoldToplevel> | undefined;
function geometry(): Promise<ManifoldToplevel> {
  manifold ??= Module({ locateFile: () => wasmUrl }).then((m) => (m.setup(), m));
  return manifold;
}

/** Builds the part's steps (cached per spec object). */
const builtCache = new WeakMap<ModelSpec, Promise<Built>>();
export function build(spec: ModelSpec): Promise<Built> {
  let b = builtCache.get(spec);
  if (!b) builtCache.set(spec, (b = geometry().then((m) => buildModel(m, spec))));
  return b;
}

/** Colours, read from the app's palette so the view follows the theme. */
function palette(el: HTMLElement) {
  const css = getComputedStyle(el);
  const get = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    part: new THREE.Color(get("--model-part", "#b9b9c0")),
    now: new THREE.Color(get("--sun", "#f3dc55")),
    edge: new THREE.Color(get("--model-edge", "#232327")),
    plane: new THREE.Color(get("--lilac", "#c4adff")),
    dim: new THREE.Color(get("--muted", "#96969b")),
  };
}

export interface Viewer {
  step(i: number): void;
  dims(on: boolean): void;
  /** Cuts the part by a plane at `at` along its axis, or shows it whole (null). */
  section(cut: { plane: Plane; at: number } | null): void;
  /** In the big view the wheel zooms; in the conversation it scrolls, and Ctrl + wheel zooms. */
  big(on: boolean): void;
  reset(): void;
  dispose(): void;
}

export function mount(host: HTMLElement, built: Built, word: (text: string) => string): Viewer {
  const colors = palette(host);
  // The stencil buffer closes the cut: where the plane passes inside the solid, it's hatched.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true });
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.className = "model-canvas";
  host.append(renderer.domElement);
  const overlay = document.createElement("div");
  overlay.className = "model-labels";
  overlay.setAttribute("aria-hidden", "true");
  host.append(overlay);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1e5, 1e5);
  camera.up.set(0, 0, 1);
  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(1, 1.5, 2);
  // The light rides with the camera: the faces turned to you stay lit however it's turned.
  camera.add(key);
  scene.add(camera);

  const center = new THREE.Vector3(...built.center);
  const size = Math.max(built.size, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(center);
  controls.enableDamping = false;
  controls.zoomToCursor = true;
  controls.enableZoom = false;
  // Ctrl + wheel zooms where the wheel alone scrolls the conversation.
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey || controls.enableZoom) return;
    e.preventDefault();
    camera.zoom = Math.min(20, Math.max(0.2, camera.zoom * Math.exp(-e.deltaY * 0.002)));
    camera.updateProjectionMatrix();
    render();
  };
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

  let showDims = true;
  let current = -1;
  const groups = new Map<
    number,
    { group: THREE.Group; labels: { at: THREE.Vector3; el: HTMLElement }[]; dimsGroup: THREE.Group; clipped: THREE.Material[]; caps: THREE.Group | null }
  >();

  // ---------- the cut ----------
  const cutPlane = new THREE.Plane();
  let cutOn = false;
  const capTexture = hatch(colors.plane.clone().multiplyScalar(0.42), colors.plane);
  capTexture.repeat.set(36, 36);
  // The hatched face: a square on the plane, drawn only where the stencil says it's inside.
  const cap = new THREE.Mesh(
    new THREE.PlaneGeometry(size * 4, size * 4),
    new THREE.MeshBasicMaterial({
      map: capTexture,
      side: THREE.DoubleSide,
      stencilWrite: true,
      stencilRef: 0,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.ReplaceStencilOp,
      stencilZFail: THREE.ReplaceStencilOp,
      stencilZPass: THREE.ReplaceStencilOp,
    }),
  );
  cap.renderOrder = 1.1;
  cap.visible = false;
  cap.onAfterRender = (r) => r.clearStencil();
  scene.add(cap);

  /** Back faces count up and front faces down, clipped as the part is: what's left marks the
   * inside of the solid on the plane. */
  function capsFor(geometry: THREE.BufferGeometry): THREE.Group {
    const g = new THREE.Group();
    for (const [side, op] of [
      [THREE.BackSide, THREE.IncrementWrapStencilOp],
      [THREE.FrontSide, THREE.DecrementWrapStencilOp],
    ] as const) {
      const m = new THREE.MeshBasicMaterial({
        side,
        depthWrite: false,
        depthTest: false,
        colorWrite: false,
        stencilWrite: true,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilFail: op,
        stencilZFail: op,
        stencilZPass: op,
        clippingPlanes: [cutPlane],
      });
      const mesh = new THREE.Mesh(geometry, m);
      mesh.renderOrder = 1;
      g.add(mesh);
    }
    return g;
  }

  /** The cut as it is now, on the step shown. */
  function applyCut() {
    const g = groups.get(current);
    for (const m of g?.clipped ?? []) {
      m.clippingPlanes = cutOn ? [cutPlane] : [];
      m.needsUpdate = true;
    }
    if (g?.caps) g.caps.visible = cutOn;
    cap.visible = cutOn && !!g?.caps;
    if (cutOn) {
      cutPlane.coplanarPoint(cap.position);
      cap.lookAt(cap.position.clone().sub(cutPlane.normal));
    }
  }

  function frame() {
    // Onshape's isometric: from the front (-Y), the right (+X) and above.
    const dir = new THREE.Vector3(1, -1, 0.85).normalize();
    camera.position.copy(center).addScaledVector(dir, size * 4);
    camera.zoom = 1;
    controls.target.copy(center);
    camera.lookAt(center);
    resize();
  }

  function resize() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    const half = size * 0.85;
    const aspect = w / h;
    camera.left = -half * Math.max(aspect, 1);
    camera.right = half * Math.max(aspect, 1);
    camera.top = half / Math.min(aspect, 1);
    camera.bottom = -half / Math.min(aspect, 1);
    camera.updateProjectionMatrix();
    render();
  }

  const v = new THREE.Vector3();
  function render() {
    renderer.render(scene, camera);
    const g = groups.get(current);
    if (!g) return;
    const w = host.clientWidth;
    const h = host.clientHeight;
    for (const l of g.labels) {
      v.copy(l.at).project(camera);
      l.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
    }
  }

  function solidOf(s: StepView, i: number): THREE.Object3D[] {
    const m = s.mesh;
    if (!m) return [];
    const indexed = new THREE.BufferGeometry();
    indexed.setAttribute("position", new THREE.BufferAttribute(m.positions, 3));
    indexed.setIndex(new THREE.BufferAttribute(m.triangles, 1));
    const flat = indexed.toNonIndexed();
    const col = new Float32Array(m.triangles.length * 3);
    for (let t = 0; t < m.made.length; t++) {
      const c = m.made[t] === i && !s.sketch ? colors.now : colors.part;
      for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (t * 3 + k) * 3);
    }
    flat.setAttribute("color", new THREE.BufferAttribute(col, 3));
    flat.computeVertexNormals();
    const mesh = new THREE.Mesh(
      flat,
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0.05, transparent: !!s.sketch, opacity: s.sketch ? 0.55 : 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
    );
    mesh.renderOrder = 2;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(indexed, 25), new THREE.LineBasicMaterial({ color: colors.edge }));
    edges.renderOrder = 2;
    indexed.dispose();
    return [mesh, edges];
  }

  function sketchOf(s: NonNullable<StepView["sketch"]>): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const pts = (a: V3[]) => a.map((p) => new THREE.Vector3(...p));
    const plane = new THREE.BufferGeometry().setFromPoints(pts(s.plane));
    plane.setIndex([0, 1, 2, 0, 2, 3]);
    out.push(new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: colors.plane, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })));
    out.push(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts(s.plane)), new THREE.LineBasicMaterial({ color: colors.plane, transparent: true, opacity: 0.35 })));
    // The region, filled: its outline and circles flattened onto the plane's own axes.
    const [p0, p1, , p3] = pts(s.plane);
    const u = p1.clone().sub(p0).normalize();
    const w = p3.clone().sub(p0).normalize();
    const flat2 = (p: THREE.Vector3) => new THREE.Vector2(p.clone().sub(p0).dot(u), p.clone().sub(p0).dot(w));
    const contours = s.outline.length ? [pts(s.outline)] : pts(s.circles.flat()).length ? s.circles.map(pts) : [];
    const holes = s.outline.length ? s.circles.map(pts) : [];
    for (const c of contours) {
      const tri = THREE.ShapeUtils.triangulateShape(c.map(flat2), holes.map((h) => h.map(flat2)));
      const fill = new THREE.BufferGeometry().setFromPoints([...c, ...holes.flat()]);
      fill.setIndex(tri.flat());
      out.push(new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ color: colors.now, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })));
    }
    const line = new THREE.LineBasicMaterial({ color: colors.now, depthTest: false });
    for (const c of [...(s.outline.length ? [pts(s.outline)] : []), ...s.circles.map(pts)]) {
      const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(c), line);
      l.renderOrder = 2;
      out.push(l);
    }
    return out;
  }

  function show(i: number) {
    if (i === current) return;
    groups.get(current)?.group.removeFromParent();
    for (const l of groups.get(current)?.labels ?? []) l.el.remove();
    current = i;
    let g = groups.get(i);
    if (!g) {
      const s = built.steps[i];
      const group = new THREE.Group();
      const solid = solidOf(s, i);
      for (const o of [...solid, ...(s.sketch ? sketchOf(s.sketch) : [])]) group.add(o);
      // The solid and its edges are what the cut takes away; the caps close it.
      const clipped = solid.map((o) => (o as THREE.Mesh).material as THREE.Material);
      const caps = solid[0] ? capsFor((solid[0] as THREE.Mesh).geometry) : null;
      if (caps) group.add(caps);
      const dimsGroup = new THREE.Group();
      if (s.lines.length) {
        const seg = new THREE.BufferGeometry().setFromPoints(s.lines.flat().map((p) => new THREE.Vector3(...p)));
        const lines = new THREE.LineSegments(seg, new THREE.LineDashedMaterial({ color: colors.dim, dashSize: size / 60, gapSize: size / 90, depthTest: false }));
        lines.computeLineDistances();
        lines.renderOrder = 3;
        dimsGroup.add(lines);
      }
      group.add(dimsGroup);
      const labels = s.labels.map((l) => {
        const el = document.createElement("span");
        el.className = "model-label";
        el.textContent = word(l.text);
        return { at: new THREE.Vector3(...l.at), el };
      });
      g = { group, labels, dimsGroup, clipped, caps };
      groups.set(i, g);
    }
    scene.add(g.group);
    applyCut();
    g.dimsGroup.visible = showDims;
    if (showDims) for (const l of g.labels) overlay.append(l.el);
    render();
  }

  controls.addEventListener("change", render);
  const ro = new ResizeObserver(() => resize());
  ro.observe(host);
  frame();

  return {
    step: show,
    dims(on) {
      showDims = on;
      const g = groups.get(current);
      if (!g) return;
      g.dimsGroup.visible = on;
      for (const l of g.labels) on ? overlay.append(l.el) : l.el.remove();
      render();
    },
    section(c) {
      cutOn = !!c;
      if (c) {
        const { axis, keep } = CUT[c.plane];
        const n = new THREE.Vector3(...keep);
        // Kept where n·p + constant ≥ 0: the side n points to, from `at` on.
        cutPlane.set(n, -n.getComponent(axis) * c.at);
      }
      applyCut();
      render();
    },
    big(on) {
      controls.enableZoom = on;
    },
    reset: frame,
    dispose() {
      ro.disconnect();
      renderer.domElement.removeEventListener("wheel", onWheel);
      controls.dispose();
      for (const { group } of groups.values())
        group.traverse((o) => {
          const x = o as THREE.Mesh;
          x.geometry?.dispose();
          const mats = Array.isArray(x.material) ? x.material : x.material ? [x.material] : [];
          for (const m of mats) m.dispose();
        });
      cap.geometry.dispose();
      (cap.material as THREE.Material).dispose();
      capTexture.dispose();
      renderer.dispose();
      // The browser keeps a removed canvas's GPU memory until it collects it: given back now.
      renderer.forceContextLoss();
      renderer.domElement.remove();
      overlay.remove();
    },
  };
}
