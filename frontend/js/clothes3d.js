// Sample clothes for scale (TASKS.md #3). View-only: never part of the configuration.
// Real sizes in meters, so a wider cell holds more hangers and garments are never stretched to fit.
// Everything here is procedural: garment outlines are extruded with a bevel (rounded, padded edges),
// fabrics are canvas textures (weave, stripes, twill, wool, knit, terry) used as color and bump maps,
// and geometries/materials are cached and shared between all garments.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const HOOK = 0.06;  // from the rail down to the neck of a hung garment
const GAP = 0.03;          // free space kept under the lowest garment

// ---------- fabric textures ----------

const hash = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
function valueNoise(x, y, cell, s) {
  const gx = Math.floor(x / cell), gy = Math.floor(y / cell), fx = x / cell - gx, fy = y / cell - gy, n = 256 / cell;
  const h = (i, j) => hash(((gx + i) % n + n) % n, ((gy + j) % n + n) % n, s);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (h(0, 0) * (1 - sx) + h(1, 0) * sx) * (1 - sy) + (h(0, 1) * (1 - sx) + h(1, 1) * sx) * sy;
}
const PATTERNS = {
  weave: (x, y) => ((x >> 1) + (y >> 1)) % 2 ? 0.92 : 0.8,
  stripe: (x, y) => PATTERNS.weave(x, y) * (x % 32 < 3 ? 0.62 : 1),
  twill: (x, y) => ((x + y) % 8 < 4 ? 0.95 : 0.76),
  wool: (x, y) => 0.72 + 0.18 * valueNoise(x, y, 16, 1) + 0.1 * valueNoise(x, y, 4, 2),
  knit: (x, y) => { const k = x % 8 < 4 ? (y + (x % 4)) % 8 < 4 : (y - (x % 4) + 8) % 8 < 4; return k ? 0.96 : 0.7; },
  terry: (x, y) => 0.68 + 0.32 * hash(x, y, 3),
};
const textures = {};
function fabricTextures(kind) {
  if (textures[kind]) return textures[kind];
  const s = 256, c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d"), img = ctx.createImageData(s, s), f = PATTERNS[kind];
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const v = Math.max(0, Math.min(1, f(x, y) + (hash(x, y, 9) - 0.5) * 0.08)) * 255, i = (y * s + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const make = (srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(kind === "wool" || kind === "terry" ? 5 : 9, kind === "wool" || kind === "terry" ? 5 : 9);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return (textures[kind] = { map: make(true), bump: make(false) });
}

const materials = {};
function fabric(color, kind) {
  const key = `${color}:${kind}`;
  if (materials[key]) return materials[key];
  const { map, bump } = fabricTextures(kind);
  return (materials[key] = new THREE.MeshPhysicalMaterial({
    color, map, bumpMap: bump, bumpScale: kind === "knit" || kind === "terry" ? 3 : 1.5,
    roughness: 0.88, sheen: 0.6, sheenRoughness: 0.75, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5) }));
}
const WOOD = new THREE.MeshStandardMaterial({ color: 0xb8865a, roughness: 0.55 });
const CHROME = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.9, roughness: 0.25 });
const BUTTONS = { pearl: new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.35 }),
                  horn: new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.4 }) };

// ---------- garment shapes ----------

/** Front outline of a hung garment: neckline, sloped shoulders, sleeves down the sides, body and a rounded hem. */
function outline({ s, h, len, sleeve, neck = 0.075 }) {
  const sh = new THREE.Shape();
  sh.moveTo(-neck, 0);
  sh.quadraticCurveTo(0, -0.045, neck, 0);
  sh.quadraticCurveTo(s * 0.75, -0.012, s, -0.05);
  sh.quadraticCurveTo(s + 0.025, -sleeve * 0.5, s + 0.012, -sleeve);
  sh.lineTo(s - 0.04, -sleeve + 0.004);
  sh.quadraticCurveTo(h + 0.006, -(sleeve + len) / 2, h, -len + 0.03);
  sh.quadraticCurveTo(h * 0.5, -len - 0.012, 0, -len);
  sh.quadraticCurveTo(-h * 0.5, -len - 0.012, -h, -len + 0.03);
  sh.quadraticCurveTo(-h - 0.006, -(sleeve + len) / 2, -(s - 0.04), -sleeve + 0.004);
  sh.lineTo(-(s + 0.012), -sleeve);
  sh.quadraticCurveTo(-(s + 0.025), -sleeve * 0.5, -s, -0.05);
  sh.quadraticCurveTo(-s * 0.75, -0.012, -neck, 0);
  return sh;
}
function extrude(shape, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.7,
                                               bevelSegments: 4, curveSegments: 14 });
  g.translate(0, 0, -depth / 2);
  return g;
}
/** A lapel or collar point: a small padded triangle laid on the front of the garment. */
function lapel(w, h, side) {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(side * w, -0.01); s.quadraticCurveTo(side * w * 0.6, -h * 0.6, side * 0.01, -h); s.lineTo(0, 0);
  return extrude(s, 0.003, 0.003);
}

// Each type: body size, padding (depth and bevel), spacing on the rail, colors and fabric, and its details.
const TYPES = {
  shirt: { s: 0.225, h: 0.205, len: 0.78, sleeve: 0.62, depth: 0.008, bevel: 0.01, pitch: 0.075,
           colors: [0xf4f4f2, 0xbcd3ea, 0xe9c9c9, 0xdfe6ee], kinds: ["weave", "weave", "weave", "stripe"], buttons: "pearl" },
  jacket: { s: 0.245, h: 0.225, len: 0.72, sleeve: 0.63, depth: 0.018, bevel: 0.016, pitch: 0.1,
            colors: [0x3d5a80, 0x6b7046, 0xc8b08a, 0x8a5a3c], kinds: ["twill", "twill", "weave", "twill"], buttons: "horn" },
  coat: { s: 0.255, h: 0.27, len: 1.05, sleeve: 0.64, depth: 0.024, bevel: 0.02, pitch: 0.12,
          colors: [0xb08458, 0x3a3d42, 0x26324a, 0x7a2e2e], kinds: ["wool", "wool", "wool", "wool"], buttons: "horn" },
};

const geo = {};
const cached = (key, make) => geo[key] || (geo[key] = make());
const button = () => cached("button", () => new THREE.CylinderGeometry(0.0065, 0.0065, 0.004, 12).rotateX(Math.PI / 2));

function hanger() {
  const g = new THREE.Group();
  const bar = cached("hanger", () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([-0.2, -0.1, 0, 0.1, 0.2]
    .map((x) => new THREE.Vector3(x, -0.05 - Math.abs(x) * Math.abs(x) * 1.1, 0))), 24, 0.007, 8));
  const stem = cached("stem", () => new THREE.CylinderGeometry(0.0022, 0.0022, 0.03, 6));
  const hook = cached("hook", () => new THREE.TorusGeometry(0.02, 0.0022, 6, 18, Math.PI * 1.35));
  g.add(new THREE.Mesh(bar, WOOD));
  const st = new THREE.Mesh(stem, CHROME); st.position.y = -0.035; g.add(st);
  const hk = new THREE.Mesh(hook, CHROME); hk.rotation.z = -Math.PI * 0.18; g.add(hk);
  return g;
}

/** One garment on its hanger. Origin: the rail. Local x runs across the garment, local z is its front. */
function garment(type, len, rng) {
  const T = TYPES[type], ci = Math.floor(rng() * T.colors.length), mat = fabric(T.colors[ci], T.kinds[ci]);
  const g = new THREE.Group();
  g.add(hanger());
  const body = new THREE.Mesh(cached(type, () => extrude(outline(T), T.depth, T.bevel)), mat);
  const front = T.depth / 2 + T.bevel;
  const parts = new THREE.Group();
  parts.add(body);
  const btn = BUTTONS[T.buttons];
  if (type === "shirt") {
    const placket = new THREE.Mesh(cached("placket", () => new RoundedBoxGeometry(0.03, T.len - 0.1, 0.004, 2, 0.0015)), mat);
    placket.position.set(0, -0.05 - (T.len - 0.1) / 2, front);
    parts.add(placket);
    for (let y = -0.1; y > -T.len + 0.06; y -= 0.09) { const b = new THREE.Mesh(button(), btn); b.position.set(0, y, front + 0.003); parts.add(b); }
    [-1, 1].forEach((side) => { const c = new THREE.Mesh(cached(`collar${side}`, () => lapel(0.06, 0.07, side)), mat); c.position.set(0, 0.002, front + 0.002); parts.add(c); });
  } else {
    const big = type === "coat";
    [-1, 1].forEach((side) => {
      const l = new THREE.Mesh(cached(`lapel${big}${side}`, () => lapel(big ? 0.11 : 0.09, big ? 0.26 : 0.22, side)), mat);
      l.position.set(0, -0.005, front + 0.002);
      parts.add(l);
    });
    const rows = big ? [-0.055, 0.055] : [0];
    const ys = big ? [-0.36, -0.48, -0.6] : [-0.36, -0.48];
    rows.forEach((x) => ys.forEach((y) => { const b = new THREE.Mesh(button(), btn); b.position.set(x, y, front + 0.003); parts.add(b); }));
    const flap = cached(`flap${big}`, () => new RoundedBoxGeometry(0.11, 0.035, 0.006, 2, 0.003));
    [-1, 1].forEach((side) => { const f = new THREE.Mesh(flap, mat); f.position.set(side * 0.12, big ? -0.66 : -0.56, front + 0.003); parts.add(f); });
    if (big) {
      const belt = new THREE.Mesh(cached("belt", () => new RoundedBoxGeometry(0.56, 0.045, T.depth + 2 * T.bevel + 0.012, 3, 0.008)), mat);
      belt.position.y = -0.48;
      parts.add(belt);
    }
  }
  parts.position.y = -HOOK;
  parts.scale.y = len / T.len;  // only ever shrinks, when the drop under the rail is short
  g.add(parts);
  return g;
}

// ---------- folded stacks ----------

const FOLDED = {
  sweater: { w: 0.3, h: 0.05, d: 0.26, colors: [0x9c3b3b, 0x557a95, 0xd8cfc0, 0x4e6b4e, 0xc9a227], kind: "knit" },
  towel: { w: 0.3, h: 0.045, d: 0.24, colors: [0xf2efe8, 0x9fb7c9, 0xd9b8a3, 0x7f9c8a], kind: "terry" },
};
export const FOLD = { w: 0.3, gap: 0.04, h: 0.05, maxLayers: 4 };

function rngFrom(seed) {  // small deterministic generator, so a cell looks the same after every rebuild
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
                 return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Hangs garments along a rail and returns them with the lowest point they reach.
 * drop: free height under the rail. Coats only where they fit; shirts are shortened only if nothing else fits.
 */
export function hangClothes({ cx, iw, D, railY, drop, seed }) {
  const rng = rngFrom(seed + 1), out = [];
  const free = drop - HOOK - GAP;
  const fits = Object.keys(TYPES).filter((t) => TYPES[t].len <= free);
  const shrink = !fits.length && free >= 0.3;
  if (!fits.length && !shrink) return { objects: out, lowest: railY };
  const depthScale = Math.min(1, (D - 0.05) / (2 * TYPES.coat.s + 0.06));
  let x = cx - iw / 2 + 0.03, lowest = railY;
  for (;;) {
    const type = shrink ? "shirt" : fits[Math.floor(rng() * fits.length)];
    const T = TYPES[type];
    if (x + T.pitch > cx + iw / 2 - 0.02) break;
    const len = shrink ? free : T.len;
    const g = garment(type, len, rng);
    g.rotation.y = Math.PI / 2 + (rng() - 0.5) * 0.12;  // local x across the depth, front toward +x; a little natural sway
    g.scale.x = depthScale;  // narrows across the wardrobe depth only, before the rotation
    g.position.set(x + T.pitch / 2, railY, D / 2 + (rng() - 0.5) * 0.01);
    out.push(g);
    lowest = Math.min(lowest, railY - HOOK - len);
    x += T.pitch;
  }
  return { objects: out, lowest };
}

/** Folded sweaters or towels on one surface, as many stacks as the width holds, up to the height limit. */
export function foldedStacks({ cx, iw, D, base, limit, seed }) {
  const rng = rngFrom(seed + 7), out = [];
  const stacks = Math.floor((iw - FOLD.gap) / (FOLD.w + FOLD.gap));
  const layers = Math.min(FOLD.maxLayers, Math.floor((limit - base - GAP) / FOLD.h));
  for (let s = 0; s < stacks; s++) {
    const kind = rng() < 0.6 ? "sweater" : "towel", F = FOLDED[kind];
    const g = cached(`fold-${kind}`, () => new RoundedBoxGeometry(F.w, F.h, F.d, 3, F.h * 0.38));
    const x = cx + (s - (stacks - 1) / 2) * (FOLD.w + FOLD.gap);
    let y = base;
    for (let l = 0; l < layers; l++) {
      const m = new THREE.Mesh(g, fabric(F.colors[Math.floor(rng() * F.colors.length)], F.kind));
      const k = 0.96 + rng() * 0.06;
      m.scale.set(k, 1, Math.min(1, (D - 0.08) / F.d) * k);
      m.position.set(x + (rng() - 0.5) * 0.014, y + F.h / 2, D / 2 + (rng() - 0.5) * 0.01);
      m.rotation.y = (rng() - 0.5) * 0.06;
      out.push(m);
      y += F.h;
    }
  }
  return out;
}
