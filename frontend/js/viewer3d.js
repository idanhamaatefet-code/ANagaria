// Interactive 3D wardrobe (D06/FR-06). Geometry is rebuilt from the configuration state only.
// Visualization, not a manufacturing drawing.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { cellWidth, doorCount, hasRail } from "./geometry.js";
import { foldedStacks, hangClothes, HOOK } from "./clothes3d.js";

const M = (mm) => mm / 1000;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
// The device setting or the site's "stop animations" preference (js/prefs.js) turns motion off.
const REDUCED = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-calm");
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

export class Viewer {
  constructor(container, { onCellClick }) {
    this.container = container;
    this.onCellClick = onCellClick;
    this.materials = {};
    this.mode = "wood";
    this.doorT = 1;
    this.doorTarget = 1;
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
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(2, 4, 5);
    this.scene.add(sun);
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
    this.mirror = new THREE.MeshStandardMaterial({ color: 0xdfe7ea, metalness: 1, roughness: 0.06 });
    this.hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    this.badMat = new THREE.MeshBasicMaterial({ color: css("--bad"), transparent: true, opacity: 0.22, depthWrite: false });
    this.selMat = new THREE.LineBasicMaterial({ color: css("--gr") });
    this.selFill = new THREE.MeshBasicMaterial({ color: css("--gr"), transparent: true, opacity: 0.22, depthWrite: false });
    this.badLine = new THREE.LineBasicMaterial({ color: css("--bad") });
    // Sample clothes (clothes3d.js) share cached geometries and materials, so rebuilding them is cheap.
    this.showClothes = false;
    this.clothes = [];

    this._bindPointer();
    new ResizeObserver(() => this._resize()).observe(container);
    this._resize();
    this._loop();
  }

  setMaterials(list) {
    this.materials = Object.fromEntries(list.map((m) => {
      const map = woodTexture(m.color, m.edge);
      return [m.code, { body: new THREE.MeshStandardMaterial({ map, roughness: 0.75 }),
                        dark: new THREE.MeshStandardMaterial({ color: m.edge, roughness: 0.85 }) }];
    }));
  }

  update(data, c, { selected = null, badCells = [], mode = this.mode, doorsOpen = true } = {}) {
    this.data = data;
    this.mode = mode;
    this.doorTarget = doorsOpen ? 1 : 0;
    this._dispose();
    this.doors = [];
    this.hits = [];
    this.clothes = [];
    const mat = this.materials[data.material] || Object.values(this.materials)[0];
    data.walls.forEach((wall, wi) => this.root.add(this._wall(data, wall, wi, c, mat, selected, badCells)));
    this._dims(data);
    this._applyMode();
    this._applyClothes();
    const key = `${data.category}:${data.walls.length}`;
    if (key !== this.structureKey) { this.structureKey = key; this.fit(); }
    this._animateDoors(false);  // place rebuilt doors at the current animation point
  }

  setDoors(open) { this.doorTarget = open ? 1 : 0; if (REDUCED()) this.doorT = this.doorTarget; }

  /** Keyboard alternative to dragging: rotate by angles (radians) around the target, and zoom by a factor. */
  nudge({ yaw = 0, pitch = 0, zoom = 1 } = {}) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const s = new THREE.Spherical().setFromVector3(offset);
    s.theta += yaw;
    s.phi = THREE.MathUtils.clamp(s.phi + pitch, 0.15, this.controls.maxPolarAngle);
    s.radius = THREE.MathUtils.clamp(s.radius * zoom, 0.5, 40);
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3().setFromSpherical(s));
    this.controls.update();
  }

  setMode(mode) { this.mode = mode; this._applyMode(); this._applyClothes(); }

  /** Sample clothes are view-only: never part of the configuration, and hidden in the lines view. */
  setClothes(on) { this.showClothes = !!on; this._applyClothes(); }

  fit() {
    const box = new THREE.Box3().setFromObject(this.root);
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    this.controls.target.copy(center);
    const walkin = this.data?.category === "walkin";
    // Distance that fits the largest side in the narrower field of view, plus margin for labels.
    const fov = THREE.MathUtils.degToRad(this.camera.fov) * Math.min(1, this.camera.aspect);
    const dist = (r / 2 / Math.tan(fov / 2)) * 1.9;
    const dir = new THREE.Vector3(walkin ? 0.45 : 0.2, 0.15, 1).normalize();
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.controls.update();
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

    this._box(W, H, 0.006, mat.dark, W / 2, H / 2, 0.003, g);
    this._box(p, H, D, mat.body, p / 2, H / 2, D / 2, g);
    this._box(p, H, D, mat.body, W - p / 2, H / 2, D / 2, g);
    this._box(W, p, D, mat.body, W / 2, p / 2, D / 2, g);
    this._box(W, p, D, mat.body, W / 2, H - p / 2, D / 2, g);

    const cw = M(cellWidth(wall)), n = wall.cells.length;
    wall.cells.forEach((cell, ci) => {
      const x0 = ci * cw + (ci === 0 ? p : p / 2), x1 = (ci + 1) * cw - (ci === n - 1 ? p : p / 2);
      const iw = x1 - x0, cx = (x0 + x1) / 2, top = H - p;
      if (ci) this._box(p, H - 2 * p, D - 0.006, mat.body, ci * cw, H / 2, D / 2 + 0.003, g);
      let y = p;
      for (let d = 0; d < cell.drawers; d++) {
        const dh = M(c.drawer_height);
        this._box(iw - 0.004, dh - 0.006, p, mat.body, cx, y + dh / 2, D - p / 2 - 0.02, g);
        this._box(iw * 0.3, 0.012, 0.012, this.black, cx, y + dh * 0.75, D - 0.02 + 0.004, g);
        y += dh;
      }
      const shelfTop = hasRail(cell) ? top - M(c.hang_height) : top;
      const shelves = [];
      for (let s = 1; s <= cell.shelves; s++) {
        const sy = y + ((shelfTop - y) * s) / (cell.shelves + 1);
        this._box(iw, p, D - 0.04, mat.body, cx, sy, D / 2, g);
        shelves.push(sy);
      }
      if (hasRail(cell)) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, iw, 16), this.metal);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(cx, top - 0.08, D / 2);
        rail.userData.solid = true;
        g.add(rail);
      }
      this._clothesFor(g, { cx, iw, D, p, floor: y, top, shelves, railY: hasRail(cell) ? top - 0.08 : null, seed: wi * 7 + ci * 3 });
      const bad = badCells.some((b) => b[0] === wi && b[1] === ci);
      const isSel = selected && selected.wall === wi && selected.cell === ci;
      const hit = this._box(iw, H - 2 * p, D, bad ? this.badMat : isSel ? this.selFill : this.hitMat, cx, H / 2, D / 2, g, false);
      hit.userData.cell = { wall: wi, cell: ci };
      this.hits.push(hit);
      if (bad || (selected && selected.wall === wi && selected.cell === ci)) {
        const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(iw - 0.01, H - 2 * p - 0.01, D)), bad ? this.badLine : this.selMat);
        outline.position.copy(hit.position);
        outline.userData.always = true;
        g.add(outline);
      }
    });
    this._doors(data, wall, wi, c, mat, g, W, H, D, p);
    return g;
  }

  // ---------- sample clothes ----------

  /** Hangers under the rail and folded stacks on the cell floor and on every shelf, up to the next obstacle. */
  _clothesFor(g, { cx, iw, D, p, floor, top, shelves, railY, seed }) {
    const add = (o) => {
      o.traverse((m) => { m.userData.shared = true; });  // cached geometry: _dispose must not free it
      g.add(o);
      this.clothes.push(o);
    };
    let hangBottom = null;
    if (railY !== null) {
      const below = shelves.length ? shelves[shelves.length - 1] + p / 2 : floor;
      const { objects, lowest } = hangClothes({ cx, iw, D, railY, drop: railY - below, seed });
      objects.forEach(add);
      hangBottom = objects.length ? lowest : railY - HOOK;
    }
    const surfaces = [floor, ...shelves.map((s) => s + p / 2)];
    surfaces.forEach((base, si) => {
      const limit = si + 1 < surfaces.length ? shelves[si] - p / 2 : hangBottom ?? top;
      foldedStacks({ cx, iw, D, base, limit, seed: seed * 10 + si }).forEach(add);
    });
  }

  _applyClothes() {
    const on = this.showClothes && this.mode !== "lines";
    this.clothes.forEach((o) => { o.visible = on; });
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
        this.doors.push((t) => { pivot.rotation.y = (leftHinge ? -1 : 1) * t * THREE.MathUtils.degToRad(100); });
      }
    } else {
      const pw = W / count + 0.02;
      for (let i = 0; i < count; i++) {
        const front = i % 2 === 1, baseX = Math.min(Math.max(pw / 2, (i + 0.5) * (W / count)), W - pw / 2);
        const door = this._box(pw, H - 0.004, p, i === mirrorAt ? this.mirror : mat.body, baseX, H / 2, D + p * (front ? 1.7 : 0.5), g);
        door.userData.door = true;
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
    this.scene.background = new THREE.Color(css(lines ? "--bg" : "--stage"));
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
  }

  _dispose() {
    this.root.traverse((o) => {
      if (!o.userData.shared) o.geometry?.dispose();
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
      if (this.doorT !== this.doorTarget) {
        const step = dt / 0.7;
        this.doorT = this.doorTarget > this.doorT ? Math.min(1, this.doorT + step) : Math.max(0, this.doorT - step);
        this._animateDoors(false);
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
