// Interactive 3D wardrobe (D06/FR-06). Geometry is rebuilt from the configuration state only.
// Visualization, not a manufacturing drawing.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { shirtLength, shirtXs, TOWEL_H, TOWEL_W, towelStacks } from "./clothes.js";
import { cellWidth, doorCount, hasRail } from "./geometry.js";

const PART_KINDS = ["body", "dividers", "shelves", "drawers", "doors"];  // the order a wall is assembled in
const M = (mm) => mm / 1000;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
// The device setting or the site's "stop animations" preference (js/prefs.js) turns motion off.
const REDUCED = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-calm");
// Assembly animation ("how it is built"): total length (4 seconds at most, less one slow frame), door opening at its end, drop height in metres, camera sweep in radians.
const ASSEMBLY = { ms: 3950, doorsMs: 700, drop: 2.2, sweep: 0.9, cameraInMs: 600 };
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const ease = (t) => 1 - Math.pow(1 - t, 3); // close to cubic-bezier(.2,.7,.2,1)

function woodTexture(color, edge) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  g.globalAlpha = 0.18;
  g.strokeStyle = edge;
  for (let i = 0; i < 26; i++) {
    g.lineWidth = 1 + (i % 3);
    g.beginPath();
    const y = (i * 256) / 26 + Math.sin(i) * 4;
    g.moveTo(0, y);
    g.bezierCurveTo(80, y + 6 * Math.sin(i * 1.7), 170, y - 6 * Math.cos(i), 256, y + 3);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// What the mirror door reflects: a stylized bright room (ceiling, walls, floor) with slanted glints.
// A full metal with nothing to reflect renders black. Applied to the mirror material only, not to the scene,
// so the wood, handles and knobs keep their look. The glints are narrow because a door reflects only a few degrees.
function mirrorEnvironment() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d");
  const room = g.createLinearGradient(0, 0, 0, c.height);
  [[0, "#f6f8f9"], [0.4, "#d3dade"], [0.5, "#b4bec4"], [0.6, "#97a3aa"], [1, "#7d878d"]].forEach(([at, color]) => room.addColorStop(at, color));
  g.fillStyle = room;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#ffffff";
  const glints = 32, step = c.width / glints, slant = 0.6 * c.height;
  for (let i = -6; i <= glints + 6; i++) {  // drawn past both edges so the panorama wraps without a seam
    [[0, 6, 0.8], [9, 2, 0.7]].forEach(([dx, width, alpha]) => {
      g.globalAlpha = alpha;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(i * step + dx + slant / 2, 0);
      g.lineTo(i * step + dx - slant / 2, c.height);
      g.stroke();
    });
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

// Night lighting: LED strips under the shelves. The light is painted as additive quads just in front of the wood
// instead of real lights: it cannot leak through closed doors, and it costs three draw calls per wall.
const DAY = { hemi: 1.6, sun: 1.6 };
const NIGHT = { stage: 0x14110e, hemi: 0.3, sun: 0.22, led: 0xffecd0, glow: 0xffd2a0, line: 0x8cc4b2 };
const LED_Z = 0.03, LED_REACH = 1.6;  // metres: strip distance from the back panel, and how far its light travels

/** Light falloff by distance from the strip: u = depth distance, v = height distance, both in units of LED_REACH. */
function falloffTexture() {
  const n = 128, px = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const d = Math.min(1, Math.hypot(i, j) / (n - 1));
      px.fill(Math.round((255 * (1 - d) ** 2) / (1 + (d * 2.2) ** 2)), (j * n + i) * 4, (j * n + i) * 4 + 4);
    }
  }
  const tex = new THREE.DataTexture(px, n, n);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.channel = 1;  // its own UVs, so the wood grain keeps the regular ones
  tex.needsUpdate = true;
  return tex;
}

/** Collects quads that share a material into one mesh. */
class Quads {
  constructor() { this.pos = []; this.uv = []; this.uv1 = []; }

  /** Corners in order around the quad; `light` gives each corner's [depth, height] distance from the strip in metres. */
  add(corners, light = [[0, 0], [0, 0], [0, 0], [0, 0]]) {
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...corners[k]);
      this.uv.push(...uv[k]);
      this.uv1.push(light[k][0] / LED_REACH, light[k][1] / LED_REACH);
    }
  }

  mesh(material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute("uv1", new THREE.Float32BufferAttribute(this.uv1, 2));
    return new THREE.Mesh(geo, material);
  }
}

export class Viewer {
  constructor(container, { onCellClick }) {
    this.container = container;
    this.onCellClick = onCellClick;
    this.materials = {};
    this.mode = "wood";
    this.doorT = 1;
    this.doorTarget = 1;
    this.clothesOn = true;
    this.nightT = 0;
    this.nightTarget = 0;
    this.structureKey = null;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    container.append(this.renderer.domElement);
    this.labels = new CSS2DRenderer();
    Object.assign(this.labels.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
    container.append(this.labels.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.55;
    this.controls.addEventListener("start", () => this._releaseCamera());
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a66, DAY.hemi);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, DAY.sun);
    this.sun.position.set(0, 4, 5);  // centred: a side light makes open doors with opposite hinges look like different colours
    this.scene.add(this.sun);
    this.grid = new THREE.GridHelper(12, 60, css("--ln"), css("--ln"));
    this.scene.add(this.grid);
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.lineMat = new THREE.LineBasicMaterial({ color: css("--ink") });
    this.dashMat = new THREE.LineDashedMaterial({ color: css("--ink"), dashSize: 0.03, gapSize: 0.02 });
    this.dimMat = new THREE.LineBasicMaterial({ color: css("--grt") });
    this.metal = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 0.9, roughness: 0.3 });
    this.black = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5 });
    this.brass = new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.8, roughness: 0.35 });
    this.mirror = new THREE.MeshStandardMaterial({ color: 0xdfe7ea, metalness: 1, roughness: 0.06, envMap: mirrorEnvironment() });
    this.hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    this.badMat = new THREE.MeshBasicMaterial({ color: css("--bad"), transparent: true, opacity: 0.22, depthWrite: false });
    this.selMat = new THREE.LineBasicMaterial({ color: css("--gr") });
    this.selFill = new THREE.MeshBasicMaterial({ color: css("--gr"), transparent: true, opacity: 0.22, depthWrite: false });
    this.badLine = new THREE.LineBasicMaterial({ color: css("--bad") });
    // Sample clothes (task 3): fixed soft colors, so a rebuild looks the same.
    this.cloth = [0xf4f1ea, 0xb9d3e6, 0x9ea5ab, 0xd9c3a0].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
    this.hanger = new THREE.MeshStandardMaterial({ color: 0x6b6f75, roughness: 0.6 });
    this.ledMat = new THREE.MeshBasicMaterial({ color: NIGHT.led, transparent: true, side: THREE.DoubleSide, visible: false });
    this.falloff = falloffTexture();

    this._bindPointer();
    new ResizeObserver(() => this._resize()).observe(container);
    this._resize();
    this._loop();
  }

  setMaterials(list) {
    const glow = (props) => new THREE.MeshBasicMaterial({ alphaMap: this.falloff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, visible: false, ...props });
    this.materials = Object.fromEntries(list.map((m) => {
      const map = woodTexture(m.color, m.edge);
      return [m.code, { body: new THREE.MeshStandardMaterial({ map, roughness: 0.75 }),
                        dark: new THREE.MeshStandardMaterial({ color: m.edge, roughness: 0.85 }),
                        glowBody: glow({ map, color: NIGHT.glow }),
                        glowDark: glow({ color: new THREE.Color(m.edge).multiply(new THREE.Color(NIGHT.glow)).multiplyScalar(1.6) }) }];
    }));
  }

  update(data, c, { selected = null, badCells = [], mode = this.mode, doorsOpen = true, clothes = this.clothesOn, night = false } = {}) {
    this._endAssembly("update");  // an edit always wins over a running assembly
    this.data = data;
    this.mode = mode;
    this.clothesOn = clothes;
    this.doorTarget = doorsOpen ? 1 : 0;
    this.nightTarget = night ? 1 : 0;
    if (REDUCED()) this.nightT = this.nightTarget;
    this._dispose();
    this.doors = [];
    this.hits = [];
    this.parts = [];  // { kind, wall, objs } in build order, for the assembly animation
    this.marks = [];  // selection and problem highlights, hidden while assembling
    const mat = this.materials[data.material] || Object.values(this.materials)[0];
    data.walls.forEach((wall, wi) => this.root.add(this._wall(data, wall, wi, c, mat, selected, badCells)));
    this._dims(data);
    this._applyMode();
    const key = `${data.category}:${data.walls.length}`;
    if (key !== this.structureKey) { this.structureKey = key; this.fit(); }
    this._animateDoors(false);  // place rebuilt doors at the current animation point
  }

  setDoors(open) { this.doorTarget = open ? 1 : 0; if (REDUCED()) this.doorT = this.doorTarget; }

  /** Keyboard alternative to dragging: rotate by angles (radians) around the target, and zoom by a factor. */
  nudge({ yaw = 0, pitch = 0, zoom = 1 } = {}) {
    this._releaseCamera();
    const offset = this.camera.position.clone().sub(this.controls.target);
    const s = new THREE.Spherical().setFromVector3(offset);
    s.theta += yaw;
    s.phi = THREE.MathUtils.clamp(s.phi + pitch, 0.15, this.controls.maxPolarAngle);
    s.radius = THREE.MathUtils.clamp(s.radius * zoom, 0.5, 40);
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(s));
    this.controls.update();
  }

  setMode(mode) { this.mode = mode; this._applyMode(); }

  setClothes(on) { this.clothesOn = on; this._applyClothes(); }

  fit() {
    this._releaseCamera();
    const pose = this._fitPose();
    this.controls.target.copy(pose.target);
    this.camera.position.copy(pose.position);
    this.controls.update();
  }

  _fitPose() {
    const box = new THREE.Box3().setFromObject(this.root);
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    const walkin = this.data?.category === "walkin";
    // Distance that fits the largest side in the narrower field of view, plus margin for labels.
    const fov = THREE.MathUtils.degToRad(this.camera.fov) * Math.min(1, this.camera.aspect);
    const dist = (r / 2 / Math.tan(fov / 2)) * 1.9;
    const dir = new THREE.Vector3(walkin ? 0.45 : 0.2, 0.15, 1).normalize();
    return { target: center, position: center.clone().addScaledVector(dir, dist) };
  }

  // ---------- assembly animation ----------

  get assembling() { return !!this.run; }

  /**
   * Build the current wardrobe piece by piece: wall after wall, and in each wall body, dividers, shelves, drawers, doors.
   * onStage({ kind, wall }) is called when a stage starts, onEnd("done" | "skip" | "update") once. Ends with the doors open.
   * Returns the kinds that will be shown. With motion turned off, the stages simply appear and the camera does not sweep.
   */
  assemble({ onStage, onEnd }) {
    this._endAssembly("skip");
    this.doorT = this.doorTarget = 0;
    this._animateDoors(true);
    const order = ({ kind, wall }) => wall * PART_KINDS.length + PART_KINDS.indexOf(kind);
    const stages = [];
    [...this.parts].sort((a, b) => order(a) - order(b)).forEach((part) => {
      const last = stages.at(-1);
      if (last && last.kind === part.kind && last.wall === part.wall) last.parts.push(part);
      else stages.push({ kind: part.kind, wall: part.wall, parts: [part] });
    });
    const buildMs = ASSEMBLY.ms - (this.doors.length ? ASSEMBLY.doorsMs : 0), slot = buildMs / stages.length;
    const pieces = stages.flatMap((stage, si) => stage.parts.map(({ objs }, i) => {
      stage.at = si * slot;
      const skins = [];  // materials are shared between pieces, so each piece fades with its own copies
      objs.forEach((obj) => obj.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const shared = mesh.material;
        mesh.material = shared.clone();
        mesh.material.transparent = true;
        skins.push({ mesh, shared });
      }));
      return { stage, skins, objs: objs.map((obj) => ({ obj, y: obj.position.y })), dur: slot * 0.6,
               delay: stage.at + (stage.parts.length > 1 ? i / (stage.parts.length - 1) : 0) * slot * 0.4 };
    }));
    this.marks.forEach((m) => { m.visible = false; });
    this.run = { stages, pieces, buildMs, onStage, onEnd, start: performance.now(), stage: null, still: REDUCED(),
                 camera: { from: { position: this.camera.position.clone(), target: this.controls.target.clone() }, to: this._fitPose() } };
    this._applyClothes();
    this._applyLight();
    this._assemblyFrame(this.run.start);
    return [...new Set(stages.map((s) => s.kind))];
  }

  skipAssembly() { this._endAssembly("skip"); }

  /** The customer moved the camera: stop steering it, keep assembling. */
  _releaseCamera() { if (this.run) this.run.camera = null; }

  _assemblyFrame(now) {
    const run = this.run, t = Math.max(0, now - run.start);
    if (t >= ASSEMBLY.ms) return this._endAssembly("done");
    run.pieces.forEach(({ stage, objs, skins, delay, dur }) => {
      const p = run.still ? Number(t >= stage.at) : clamp01((t - delay) / dur);
      // Only the height moves: sliding doors change their own x when they open.
      objs.forEach(({ obj, y }) => { obj.visible = p > 0; obj.position.y = y + ASSEMBLY.drop * (1 - ease(p)); });
      skins.forEach(({ mesh }) => { mesh.material.opacity = clamp01(p * 3); });
    });
    if (run.camera) {
      const { from, to } = run.camera, k = run.still ? 1 : ease(clamp01(t / ASSEMBLY.cameraInMs));
      const angle = run.still ? 0 : ASSEMBLY.sweep * (1 - t / ASSEMBLY.ms);
      const position = to.position.clone().sub(to.target).applyAxisAngle(this.camera.up, angle).add(to.target);
      this.camera.position.lerpVectors(from.position, position, k);
      this.controls.target.lerpVectors(from.target, to.target, k);
    }
    if (t >= run.buildMs) this.doorTarget = 1;
    const stage = run.stages.findLast((s) => t >= s.at);
    if (stage !== run.stage) { run.stage = stage; run.onStage({ kind: stage.kind, wall: stage.wall }); }
  }

  /** Put every piece back exactly where it belongs, with the doors open. */
  _endAssembly(reason) {
    const run = this.run;
    if (!run) return;
    this.run = null;
    if (reason === "skip" && run.camera) {  // do not leave the camera in the middle of its sweep
      this.camera.position.copy(run.camera.to.position);
      this.controls.target.copy(run.camera.to.target);
    }
    run.pieces.forEach(({ objs, skins }) => {
      objs.forEach(({ obj, y }) => { obj.visible = true; obj.position.y = y; });
      skins.forEach(({ mesh, shared }) => { mesh.material.dispose(); mesh.material = shared; });
    });
    this.marks.forEach((m) => { m.visible = true; });
    this._applyClothes();
    this.doorT = this.doorTarget = 1;
    this._animateDoors(true);
    run.onEnd(reason);
  }

  // Still image for sharing (TASKS #5): wood view from the user's current angle, re-framed to fit, on a clean
  // fixed light background whatever the device theme. Returns a 2D canvas with the 3D render and the dimension labels.
  snapshot(width, height, { background = "#faf8f5", ink = "#2f5d50" } = {}) {
    this._endAssembly("skip");  // a still shows the finished wardrobe
    const r = this.renderer, prevNight = this.nightT, prevSize = r.getSize(new THREE.Vector2()), prevRatio = r.getPixelRatio(), prevMode = this.mode;
    const hidden = [this.grid, this.selFill, this.selMat, this.badMat, this.badLine];
    const prevVisible = hidden.map((o) => o.visible), prevDim = this.dimMat.color.getHex();

    if (prevMode !== "wood") this.setMode("wood");
    hidden.forEach((o) => { o.visible = false; });
    this.nightT = 0;           // the card is always light
    this._animateDoors(true);  // a still never catches doors mid-swing; also resets the lights, so set the colours after it
    this.scene.background = new THREE.Color(background);
    this.dimMat.color.set(ink);

    const cam = this.camera.clone();
    cam.aspect = width / height;
    // Tight fit from the user's current angle: every vertex and label in front of the camera, then zoom and
    // shift the lens so the projected drawing fills the frame and sits in its middle.
    this.root.updateMatrixWorld(true);
    const points = [];
    this.root.traverse((o) => {
      if (o.isCSS2DObject) points.push(o.getWorldPosition(new THREE.Vector3()));
      const pos = o.geometry?.attributes?.position;
      if (!pos || o.material === this.hitMat) return;
      for (let i = 0; i < pos.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
    });
    const center = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const ty = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), tx = ty * cam.aspect;
    cam.position.copy(center).addScaledVector(dir, 1);
    cam.lookAt(center);
    cam.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const dist = points.reduce((max, p) => {  // not Math.max(...points): too many vertices for one call
      const rel = p.clone().sub(center);
      return Math.max(max, rel.dot(dir) + Math.max(Math.abs(rel.dot(right)) / tx, Math.abs(rel.dot(up)) / ty));
    }, 0);
    cam.position.copy(center).addScaledVector(dir, dist);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    const ndc = new THREE.Box3().setFromPoints(points.map((p) => p.clone().project(cam)));
    const half = ndc.getSize(new THREE.Vector3()).multiplyScalar(0.5), mid = ndc.getCenter(new THREE.Vector3());
    cam.zoom = Math.min(0.9 / half.x, 0.86 / half.y);  // margins leave room for the label pills
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] += mid.x * cam.zoom;
    cam.projectionMatrix.elements[9] += mid.y * cam.zoom;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    try {
      r.setPixelRatio(1);
      r.setSize(width, height, false);
      r.render(this.scene, cam);
      out.getContext("2d").drawImage(r.domElement, 0, 0);  // same task as render: no preserveDrawingBuffer needed
    } finally {
      r.setPixelRatio(prevRatio);
      r.setSize(prevSize.x, prevSize.y, false);
      hidden.forEach((o, i) => { o.visible = prevVisible[i]; });
      this.dimMat.color.setHex(prevDim);
      this.nightT = prevNight;
      this.mode = prevMode;
      this._applyMode();  // restores the stage background and grid
    }
    this._drawLabels(out.getContext("2d"), cam, width, height, { background, ink });
    return out;
  }

  _drawLabels(g, cam, width, height, { background, ink }) {
    const s = Math.max(1, width / 800), v = new THREE.Vector3();
    g.font = `600 ${Math.round(14 * s)}px Heebo, sans-serif`;
    g.direction = "rtl";
    g.textAlign = "center";
    g.textBaseline = "middle";
    this.root.traverse((o) => {
      if (!o.isCSS2DObject) return;
      o.getWorldPosition(v).project(cam);
      if (v.z > 1) return;
      const x = ((v.x + 1) / 2) * width, y = ((1 - v.y) / 2) * height, text = o.element.textContent;
      const w = g.measureText(text).width + 14 * s, h = 22 * s;
      g.fillStyle = background;
      g.beginPath();
      g.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
      g.fill();
      g.fillStyle = ink;
      g.fillText(text, x, y + s);
    });
  }

  // ---------- building ----------

  _box(w, h, d, material, x, y, z, parent, solid = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.userData.solid = solid;
    parent.add(mesh);
    return mesh;
  }

  _wall(data, wall, wi, c, mat, selected, badCells) {
    const g = new THREE.Group();
    const W = M(wall.width), H = M(data.height), D = M(data.depth), p = M(c.panel);
    const W0 = M(data.walls[0].width);
    if (wi === 1) { g.rotation.y = Math.PI / 2; g.position.set(0, 0, D + W); }
    if (wi === 2) { g.rotation.y = -Math.PI / 2; g.position.set(W0, 0, D); }

    const part = (kind, ...objs) => this.parts.push({ kind, wall: wi, objs });
    part("body", this._box(W, H, 0.006, mat.dark, W / 2, H / 2, 0.003, g));
    part("body", this._box(p, H, D, mat.body, p / 2, H / 2, D / 2, g));
    part("body", this._box(p, H, D, mat.body, W - p / 2, H / 2, D / 2, g));
    part("body", this._box(W, p, D, mat.body, W / 2, p / 2, D / 2, g));
    part("body", this._box(W, p, D, mat.body, W / 2, H - p / 2, D / 2, g));

    const lit = { back: new Quads(), body: new Quads(), led: new Quads() };
    const cw = M(cellWidth(wall)), n = wall.cells.length;
    wall.cells.forEach((cell, ci) => {
      const x0 = ci * cw + (ci === 0 ? p : p / 2), x1 = (ci + 1) * cw - (ci === n - 1 ? p : p / 2);
      const iw = x1 - x0, cx = (x0 + x1) / 2, top = H - p;
      if (ci) part("dividers", this._box(p, H - 2 * p, D - 0.006, mat.body, ci * cw, H / 2, D / 2 + 0.003, g));
      let y = p;
      for (let d = 0; d < cell.drawers; d++) {
        const dh = M(c.drawer_height);
        part("drawers", this._box(iw - 0.004, dh - 0.006, p, mat.body, cx, y + dh / 2, D - p / 2 - 0.02, g),
          this._box(iw * 0.3, 0.012, 0.012, this.black, cx, y + dh * 0.75, D - 0.02 + 0.004, g));
        y += dh;
      }
      let floor = y;
      const shelfTop = hasRail(cell) ? top - M(c.hang_height) : top;
      const floors = cell.drawers || (hasRail(cell) && !cell.shelves) ? [] : [y];  // surfaces towels may sit on
      for (let s = 1; s <= cell.shelves; s++) {
        const sy = y + ((shelfTop - y) * s) / (cell.shelves + 1);
        part("shelves", this._box(iw, p, D - 0.04, mat.body, cx, sy, D / 2, g));
        floors.push(sy + p / 2);
        this._light(lit, x0, x1, floor, sy - p / 2, D, floor > y || !cell.drawers);
        floor = sy + p / 2;
      }
      this._light(lit, x0, x1, floor, top, D, floor > y || !cell.drawers);
      this._clothes(g, cell, iw, cx, D, floors, hasRail(cell) ? shelfTop : top, top - 0.08, cell.shelves ? shelfTop + p / 2 : y);
      if (hasRail(cell)) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, iw, 16), this.metal);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(cx, top - 0.08, D / 2);
        rail.userData.solid = true;
        g.add(rail);
        part("shelves", rail);
      }
      const bad = badCells.some((b) => b[0] === wi && b[1] === ci);
      const isSel = selected && selected.wall === wi && selected.cell === ci;
      const hit = this._box(iw, H - 2 * p, D, bad ? this.badMat : isSel ? this.selFill : this.hitMat, cx, H / 2, D / 2, g, false);
      hit.userData.cell = { wall: wi, cell: ci };
      this.hits.push(hit);
      if (bad || isSel) this.marks.push(hit);
      if (bad || (selected && selected.wall === wi && selected.cell === ci)) {
        const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(iw - 0.01, H - 2 * p - 0.01, D)), bad ? this.badLine : this.selMat);
        outline.position.copy(hit.position);
        outline.userData.always = true;
        g.add(outline);
        this.marks.push(outline);
      }
    });
    g.add(lit.back.mesh(mat.glowDark), lit.body.mesh(mat.glowBody), lit.led.mesh(this.ledMat));
    this._doors(data, wall, wi, c, mat, g, W, H, D, p);
    return g;
  }

  // Sample clothes (task 3): shirts on the rail, folded towels on the shelves. Display only,
  // never solid (no edges in line mode) and never in this.hits, so a click still selects the cell.
  _clothes(g, cell, iw, cx, D, floors, ceiling, railY, hangBottom) {
    const grp = new THREE.Group();
    grp.userData.clothes = true;
    const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); grp.add(o); };
    const len = hasRail(cell) ? shirtLength(railY - hangBottom) : 0;
    if (len) {
      const w = Math.min(0.42, D - 0.08);
      shirtXs(iw).forEach((x, i) => {
        const sx = cx + x;
        add(new THREE.BoxGeometry(0.004, 0.035, 0.004), this.hanger, sx, railY + 0.005, D / 2);
        add(new THREE.BoxGeometry(0.008, 0.012, w * 0.92), this.hanger, sx, railY - 0.03, D / 2);
        // Four-sided frustum = low-poly shirt: wide at the shoulders, a little narrower at the hem.
        const shirt = new THREE.CylinderGeometry(1, 0.85, len, 4, 1).rotateY(Math.PI / 4).scale(0.014 / 0.707, 1, (w / 2) / 0.707);
        add(shirt, this.cloth[i % this.cloth.length], sx, railY - 0.036 - len / 2, D / 2);
      });
    }
    floors.forEach((fy, k) => {
      const above = floors[k + 1] ?? ceiling;
      const { xs, layers } = towelStacks(iw, above - fy);
      const d = Math.min(0.25, D - 0.08);
      xs.forEach((x, j) => {
        for (let l = 0; l < layers; l++) {
          add(new THREE.BoxGeometry(TOWEL_W, TOWEL_H, d), this.cloth[(j + l + k) % this.cloth.length], cx + x, fy + TOWEL_H * (l + 0.5) + 0.002 * l, D / 2);
        }
      });
    });
    if (grp.children.length) g.add(grp);
  }

  _applyClothes() {
    const show = this.clothesOn && this.mode !== "lines" && !this.run;  // no clothes hanging in the air while assembling
    this.root.traverse((o) => { if (o.userData.clothes) o.visible = show; });
  }

  /** One compartment (x0..x1, y0..y1): a strip under its ceiling and the light it throws on the wood around it. */
  _light(lit, x0, x1, y0, y1, D, hasFloor) {
    const e = 0.002, h = y1 - y0, back = 0.006 + e, front = D - 0.02;
    const L = x0 + e, R = x1 - e;
    lit.led.add([[L, y1 - 0.008, LED_Z], [R, y1 - 0.008, LED_Z], [R, y1, LED_Z], [L, y1, LED_Z]]);
    lit.led.add([[L, y1 - 0.008, LED_Z], [R, y1 - 0.008, LED_Z], [R, y1 - 0.008, LED_Z + 0.012], [L, y1 - 0.008, LED_Z + 0.012]]);
    lit.back.add([[L, y0, back], [R, y0, back], [R, y1, back], [L, y1, back]], [[LED_Z, h], [LED_Z, h], [LED_Z, 0], [LED_Z, 0]]);
    const far = front - LED_Z;
    for (const x of [L, R]) {
      lit.body.add([[x, y0, back], [x, y0, front], [x, y1, front], [x, y1, back]], [[0, h], [far, h], [far, 0], [0, 0]]);
    }
    if (hasFloor) {
      lit.body.add([[L, y0 + e, back], [R, y0 + e, back], [R, y0 + e, front], [L, y0 + e, front]], [[0, h], [0, h], [far, h], [far, h]]);
    }
  }

  _doors(data, wall, wi, c, mat, g, W, H, D, p) {
    const count = doorCount(wall, data.doors, c);
    if (!count) return;
    const mirrorAt = data.mirror && wi === 0 ? Math.floor(count / 2) : -1;
    const addHandle = (door, x) => {
      if (data.handle === "bar") this._box(0.014, 0.32, 0.02, this.black, x, 0, p / 2 + 0.012, door);
      if (data.handle === "knob") {
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), this.brass);
        k.position.set(x, 0, p / 2 + 0.016);
        k.userData.solid = true;
        door.add(k);
      }
    };
    if (data.doors === "hinged") {
      const cw = W / count;
      for (let i = 0; i < count; i++) {
        const leftHinge = i % 2 === 0;
        const pivot = new THREE.Group();
        pivot.position.set(leftHinge ? i * cw : (i + 1) * cw, H / 2, D + p / 2);
        const door = this._box(cw - 0.003, H - 0.004, p, i === mirrorAt ? this.mirror : mat.body, (leftHinge ? 1 : -1) * cw / 2, 0, 0, pivot);
        door.userData.door = true;
        addHandle(door, (leftHinge ? 1 : -1) * (cw / 2 - 0.05));
        g.add(pivot);
        this.parts.push({ kind: "doors", wall: wi, objs: [pivot] });
        this.doors.push((t) => { pivot.rotation.y = (leftHinge ? -1 : 1) * t * THREE.MathUtils.degToRad(100); });
      }
    } else {
      const pw = W / count + 0.02;
      for (let i = 0; i < count; i++) {
        const front = i % 2 === 1, baseX = Math.min(Math.max(pw / 2, (i + 0.5) * (W / count)), W - pw / 2);
        const door = this._box(pw, H - 0.004, p, i === mirrorAt ? this.mirror : mat.body, baseX, H / 2, D + p * (front ? 1.7 : 0.5), g);
        door.userData.door = true;
        this.parts.push({ kind: "doors", wall: wi, objs: [door] });
        addHandle(door, (i % 2 ? -1 : 1) * (pw / 2 - 0.04));
        const shift = front ? -(W / count) : 0;
        this.doors.push((t) => { door.position.x = baseX + shift * t; });
      }
    }
  }

  _label(text, pos) {
    const el = document.createElement("div");
    el.textContent = text;
    Object.assign(el.style, { color: css("--grt"), font: "600 14px Heebo, sans-serif", background: css("--bg"), padding: "1px 6px", borderRadius: "10px",
      left: "0", top: "0", whiteSpace: "nowrap" });  // explicit left: in RTL the static position is the right edge
    const obj = new CSS2DObject(el);
    obj.position.copy(pos);
    obj.userData.always = true;
    this.root.add(obj);
  }

  _line(a, b) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), this.dimMat);
    line.userData.always = true;
    this.root.add(line);
  }

  _dims(data) {
    const W = M(data.walls[0].width), H = M(data.height), D = M(data.depth), V = THREE.Vector3;
    this._line(new V(0, H + 0.08, D), new V(W, H + 0.08, D));
    this._label(`${data.walls[0].width / 10} ס״מ`, new V(W / 2, H + 0.13, D));
    this._line(new V(W + 0.08, 0, D), new V(W + 0.08, H, D));
    this._label(`${data.height / 10} ס״מ`, new V(W + 0.12, H / 2, D));
    this._line(new V(-0.06, 0.01, 0), new V(-0.06, 0.01, D));
    this._label(`עומק ${data.depth / 10}`, new V(-0.1, 0.05, D / 2));
    data.walls.slice(1).forEach((w, i) => {
      const x = i === 0 ? D + 0.05 : W - D - 0.05;
      this._label(`קיר ${i + 2}: ${w.width / 10} ס״מ`, new V(x, H + 0.13, D + M(w.width) / 2));
    });
  }

  _applyMode() {
    const lines = this.mode === "lines";
    this.dayStage = new THREE.Color(css(lines ? "--bg" : "--stage"));
    this.grid.visible = lines;
    this.root.traverse((o) => {
      if (o.userData.edges) o.visible = lines;
      if (!o.isMesh || !o.userData.solid) return;
      o.material.visible = !lines || o.material === this.hitMat;
      if (lines && !o.userData.hasEdges) {
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry), o.userData.door ? this.dashMat : this.lineMat);
        if (o.userData.door) edges.computeLineDistances();
        edges.userData.edges = true;
        o.add(edges);
        o.userData.hasEdges = true;
      }
    });
    // Shared materials: restore visibility for the wood view.
    if (!lines) Object.values(this.materials).forEach((m) => { m.body.visible = m.dark.visible = true; });
    [this.metal, this.black, this.brass, this.mirror].forEach((m) => { m.visible = !lines; });
    this._applyClothes();
    this._applyLight();
  }

  /** Dim the room by the night animation; the strips fade in with the doors (always on when there are none). */
  _applyLight() {
    const night = this.mode === "lines" ? 0 : ease(this.nightT);  // the line drawing has no lighting
    const open = this.doors?.length ? THREE.MathUtils.smoothstep(this.doorT, 0.1, 1) : 1;
    this.scene.background = this.dayStage.clone().lerp(new THREE.Color(NIGHT.stage), night);
    this.hemi.intensity = THREE.MathUtils.lerp(DAY.hemi, NIGHT.hemi, night);
    this.sun.intensity = THREE.MathUtils.lerp(DAY.sun, NIGHT.sun, night);
    // Measurement lines and the selected cell keep their contrast on the dark background.
    this.dimMat.color.set(css("--grt")).lerp(new THREE.Color(NIGHT.line), night);
    [this.selMat, this.selFill].forEach((m) => m.color.set(css("--gr")).lerp(new THREE.Color(NIGHT.line), night));
    this.mirror.envMapIntensity = THREE.MathUtils.lerp(1, 0.2, night);  // the room it reflects is dark too
    const glow = this.run ? 0 : night * open;  // no light in the air while assembling
    [this.ledMat, ...Object.values(this.materials).flatMap((m) => [m.glowBody, m.glowDark])].forEach((m) => {
      m.opacity = glow;
      m.visible = glow > 0;
    });
  }

  _dispose() {
    this.root.traverse((o) => {
      o.geometry?.dispose();
      if (o.isCSS2DObject) o.element.remove();
    });
    this.root.clear();
  }

  // ---------- interaction / loop ----------

  _bindPointer() {
    const el = this.renderer.domElement, ray = new THREE.Raycaster(), v = new THREE.Vector2();
    let down = null;
    el.addEventListener("pointerdown", (e) => { down = [e.clientX, e.clientY]; });
    el.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const r = el.getBoundingClientRect();
      v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, this.camera);
      const hit = ray.intersectObjects(this.hits || [], false)[0];
      if (hit) this.onCellClick(hit.object.userData.cell);
    });
  }

  _animateDoors(instant) {
    if (instant || REDUCED()) this.doorT = this.doorTarget;
    (this.doors || []).forEach((f) => f(ease(this.doorT)));
    this._applyLight();
  }

  _resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _loop() {
    let last = performance.now();
    const tick = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      if (this.run) this._assemblyFrame(now);
      if (this.doorT !== this.doorTarget) {
        const step = dt / 0.7;
        this.doorT = this.doorTarget > this.doorT ? Math.min(1, this.doorT + step) : Math.max(0, this.doorT - step);
        this._animateDoors(false);
      }
      if (this.nightT !== this.nightTarget) {
        const step = REDUCED() ? 1 : dt / 0.8;
        this.nightT = this.nightTarget > this.nightT ? Math.min(1, this.nightT + step) : Math.max(0, this.nightT - step);
        this._applyLight();
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
