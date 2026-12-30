// shortcut: placeholder wardrobe made of boxes, replaced by models/wardrobe.glb (same part names) after Blender.
// 240 × 250 × 65 cm, sliding doors with a middle mirror, "mixed" interior as in backend/app/domain.py. Metres, Y up, closed.
import * as THREE from "three";

const W = 2.4, H = 2.5, D = 0.65, P = 0.018, CELL = W / 3, DRAWER = 0.2;

function canvasTexture(draw) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  draw(c.getContext("2d"));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const oakTexture = () => canvasTexture((g) => {
  g.fillStyle = "#cf9f68";
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "#7a4f24";
  for (let i = 0; i < 110; i++) {
    const x = (i * 197.3) % 512, sway = 6 * Math.sin(i * 1.7);
    g.globalAlpha = 0.05 + 0.13 * Math.abs(Math.sin(i * 2.3));
    g.lineWidth = 0.6 + 1.8 * Math.abs(Math.sin(i * 3.1));
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + sway, 170, x - sway, 340, x, 512);
    g.stroke();
  }
});

// A painted reflection of a dim workshop: soft window light over a dark room.
const mirrorTexture = () => canvasTexture((g) => {
  const room = g.createLinearGradient(0, 0, 0, 512);
  [[0, "#4d4a45"], [0.45, "#8d857a"], [0.72, "#5b544b"], [1, "#2a2622"]].forEach(([at, color]) => room.addColorStop(at, color));
  g.fillStyle = room;
  g.fillRect(0, 0, 512, 512);
  const light = g.createLinearGradient(80, 0, 430, 512);
  [[0.3, "rgba(255,240,214,0)"], [0.45, "rgba(255,240,214,.5)"], [0.6, "rgba(255,240,214,0)"]].forEach(([at, color]) => light.addColorStop(at, color));
  g.fillStyle = light;
  g.fillRect(0, 0, 512, 512);
});

export async function loadModel() {
  const root = new THREE.Group();
  const oak = new THREE.MeshStandardMaterial({ map: oakTexture(), roughness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc4c7ca, metalness: 0.5, roughness: 0.35 });
  const mirror = new THREE.MeshBasicMaterial({ map: mirrorTexture() });
  const box = (w, h, d, material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  const add = (name, mesh, x, y, z) => { mesh.name = name; mesh.position.set(x, y, z); root.add(mesh); return mesh; };

  add("back", box(W, H, 0.006, oak), 0, H / 2, 0.003);
  add("side_l", box(P, H, D, oak), -W / 2 + P / 2, H / 2, D / 2);
  add("side_r", box(P, H, D, oak), W / 2 - P / 2, H / 2, D / 2);
  add("bottom", box(W - 2 * P, P, D, oak), 0, P / 2, D / 2);
  add("top", box(W - 2 * P, P, D, oak), 0, H - P / 2, D / 2);
  add("divider_1", box(P, H - 2 * P, D - 0.01, oak), -CELL / 2, H / 2, D / 2);
  add("divider_2", box(P, H - 2 * P, D - 0.01, oak), CELL / 2, H / 2, D / 2);

  const inner = CELL - 1.5 * P;
  let shelf = 0, drawer = 0, rail = 0;
  [{ rail: true, shelves: 1, drawers: 0 }, { rail: false, shelves: 4, drawers: 2 }, { rail: true, shelves: 1, drawers: 2 }].forEach((cell, i) => {
    const x = (i - 1) * CELL, base = P + cell.drawers * DRAWER, top = H - P - (cell.rail ? 1 : 0);
    for (let d = 0; d < cell.drawers; d++) {
      const front = add(`drawer_${++drawer}`, box(inner - 0.006, DRAWER - 0.008, D - 0.1, oak), x, P + (d + 0.5) * DRAWER, D / 2);
      const handle = box(inner * 0.3, 0.014, 0.018, black);
      handle.position.set(0, 0.04, (D - 0.1) / 2 + 0.009);
      front.add(handle);
    }
    for (let s = 1; s <= cell.shelves; s++) {
      add(`shelf_${++shelf}`, box(inner, P, D - 0.06, oak), x, base + ((top - base) * s) / (cell.shelves + 1), D / 2);
    }
    if (cell.rail) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, inner, 20).rotateZ(Math.PI / 2), metal);
      add(`rail_${++rail}`, bar, x, H - P - 0.08, D / 2);
    }
  });

  // Three sliding panels; the middle one is the mirror and runs on the front track (as in viewer3d.js).
  const panel = W / 3 + 0.02;
  [-1, 0, 1].forEach((i) => {
    const middle = i === 0;
    const door = add(`door_${i + 2}`, box(panel, H - 0.004, P, middle ? [oak, oak, oak, oak, mirror, oak] : oak),
      i * (W / 2 - panel / 2), H / 2, D + P * (middle ? 1.7 : 0.5));
    const handle = box(0.014, 0.5, 0.02, black);
    handle.position.set((i > 0 ? -1 : 1) * (panel / 2 - 0.05), 0, P / 2 + 0.01);
    door.add(handle);
  });
  return root;
}
