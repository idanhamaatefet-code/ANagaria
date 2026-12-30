// Scroll progress (0..1) → text beat and position of every wardrobe part. Pure functions, no DOM and no Three.js.
const BEATS = [0.12, 0.3, 0.45, 0.62, 0.92];

export const beatAt = (p) => BEATS.filter((end) => p >= end).length;

// When each layer leaves and returns. Doors leave first and return last.
const LAYERS = {
  door: { out: [0.12, 0.3], back: [0.78, 0.92] },
  inside: { out: [0.3, 0.45], back: [0.7, 0.84] },
  body: { out: [0.45, 0.57], back: [0.62, 0.76] },
};

// Part name (the contract with the model file) → layer and full travel in metres [x, y, z].
const PARTS = [
  [/^door_1$/, "door", [0.75, 0, 1.55]],
  [/^door_2$/, "door", [0.95, 0, 1.55]],
  [/^door_3$/, "door", [1.15, 0, 1.55]],
  [/^drawer_\d+$/, "inside", [0.12, 0, 0.72]],
  [/^(shelf|rail)_\d+$/, "inside", [0.12, 0, 0.5]],
  [/^divider_\d+$/, "body", [0, 0, 0.08]],
  [/^side_l$/, "body", [-0.4, 0, 0]],
  [/^side_r$/, "body", [0.3, 0, 0]],
  [/^top$/, "body", [0, 0.32, 0]],
  [/^bottom$/, "body", [0, -0.12, 0]],
  [/^back$/, "body", [-0.1, 0, -0.75]],
];

const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const between = (p, [from, to]) => smooth((p - from) / (to - from));

/** How far a part is from its place in the closed wardrobe, or null for a name outside the contract. */
export function partOffset(name, p) {
  const part = PARTS.find(([pattern]) => pattern.test(name));
  if (!part) return null;
  const [, layer, travel] = part, { out, back } = LAYERS[layer];
  const amount = between(p, out) * (1 - between(p, back));
  return travel.map((v) => v * amount);
}
