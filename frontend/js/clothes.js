// Sample clothes layout (task 3): where shirts and towel stacks go inside one cell.
// Pure functions in meters, no Three.js, so the numbers can be checked on their own.
// Display only: clothes never touch the configuration, the price or apply_op.

export const SHIRT_SPACING = 0.10;   // one shirt every 10 cm of rail
export const SHIRT_MARGIN = 0.03;    // keep shirts off the side panels
export const SHIRT_MAX_LEN = 0.70;
export const SHIRT_MIN_LEN = 0.25;   // shorter hanging space: no shirts
export const TOWEL_W = 0.30;
export const TOWEL_H = 0.045;        // one folded layer
export const TOWEL_STACK_EVERY = 0.40; // one stack per 40 cm of cell width
export const TOWEL_MAX_LAYERS = 3;

// x offsets (from the cell center) of the shirts on a rail of inner width iw.
export function shirtXs(iw, spacing = SHIRT_SPACING) {
  const usable = iw - 2 * SHIRT_MARGIN;
  if (!(usable > 0)) return [];
  const n = Math.floor(usable / spacing) + 1;
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * spacing);
}

// Shirt length for the space between the rail and the lower bound, or 0 when they don't fit.
export function shirtLength(space) {
  const len = Math.min(SHIRT_MAX_LEN, space - 0.05);
  return len >= SHIRT_MIN_LEN ? len : 0;
}

// Towel stacks on one shelf: x offsets from the cell center and layers per stack.
// gap = free height above the shelf. Returns no stacks when nothing fits (never shrinks a towel).
export function towelStacks(iw, gap) {
  const layers = Math.min(TOWEL_MAX_LAYERS, Math.floor((gap - 0.03) / (TOWEL_H + 0.005)));
  if (!(layers >= 1)) return { xs: [], layers: 0 };
  let n = Math.max(1, Math.round(iw / TOWEL_STACK_EVERY));
  while (n > 0 && n * TOWEL_W + (n + 1) * 0.02 > iw) n--;
  const step = iw / n;
  return { xs: Array.from({ length: n }, (_, i) => -iw / 2 + step * (i + 0.5)), layers };
}
