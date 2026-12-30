// Noa's suggestion chips (task 7). Pure: design state in, chip texts out. Each text is sent to Noa as the customer's message.
import { cellWidth, hasRail } from "./geometry.js";

const SUMMARY = "תסכמי לי את העיצוב";

/** Would this cell pass the server's cell checks? Mirrors domain.validate(), only to avoid offering a change that cannot be built. */
function fits(cell, wall, height, c) {
  if (cell.shelves > c.max_count || cell.drawers > c.max_count) return false;
  if (cell.drawers && cellWidth(wall) < c.drawer_min_cell_width) return false;
  const used = cell.drawers * c.drawer_height + (hasRail(cell) ? c.hang_height : 0) + cell.shelves * c.shelf_gap;
  return used <= height - 2 * c.panel;
}

function forDimensions({ data, c }) {
  const list = ["באילו מידות אפשר לבחור?"];
  if (data.category === "wardrobe") list.push("תהפכי את הארון לחדר ארונות");
  // Changing the number of walls resets the doors on the server, so offer it only when there are none to lose.
  else if (data.walls.length < c.max_walls_walkin && data.doors === "none") list.push("תוסיפי עוד קיר");
  return list;
}

function forCell({ data, c }, { wall: wi, cell: ci }) {
  const wall = data.walls[wi], cell = wall.cells[ci];
  const where = `תא ${ci + 1}${data.walls.length > 1 ? ` בקיר ${wi + 1}` : ""}`;
  const can = (patch) => fits({ ...cell, ...patch }, wall, data.height, c);
  const list = [];
  if (can({ drawers: cell.drawers + 2 })) list.push(`תוסיפי 2 מגירות ל${where}`);
  else if (cell.drawers) list.push(`תורידי מגירה אחת מ${where}`);
  if (can({ shelves: cell.shelves + 1 })) list.push(`תוסיפי מדף ל${where}`);
  else if (cell.shelves) list.push(`תורידי מדף אחד מ${where}`);
  if (!hasRail(cell) && data.depth >= c.rail_min_depth && can({ kind: "hang" })) list.push(`תהפכי את ${where} לתלייה`);
  return list;
}

function forInterior(ctx) {
  const { data, selected, c } = ctx;
  if (selected && data.walls[selected.wall]?.cells[selected.cell]) return forCell(ctx, selected);
  // No cell chosen: ask, do not order a change that Noa would have to guess a cell for.
  return ["איך כדאי לחלק את התאים?", data.depth >= c.rail_min_depth ? "איפה כדאי להוסיף מקום לתלייה?" : "איפה כדאי להוסיף מגירות?"];
}

function forExterior({ data, materials }) {
  const list = [];
  const priced = materials.filter((m) => m.price_pct != null);  // no price rule: the design could not be submitted
  const next = priced[(priced.findIndex((m) => m.code === data.material) + 1) % priced.length];
  if (next && next.code !== data.material) list.push(`תחליפי את החומר ל${next.name}`);
  if (data.doors === "none") list.push("תוסיפי דלתות הזזה");
  else list.push(data.doors === "hinged" ? "תחליפי לדלתות הזזה" : "תחליפי לדלתות ציר", data.mirror ? "תורידי את המראה" : "תוסיפי דלת מראה");
  return list;
}

const forSummary = () => [SUMMARY, "מה קורה אחרי השליחה לנגר?"];

const BY_STEP = { 1: forDimensions, 2: forInterior, 3: forExterior, 4: forSummary };

/** ctx: { view, step, selected, orderMode, c: constraints, materials: [{ code, name, price_pct }] } → [text], most relevant first. */
export function suggestionsFor({ view, step, selected, orderMode, c, materials }) {
  if (!view) return [];
  const price = view.quote.available ? ["כמה זה עולה ולמה?"] : [];  // Noa is not told which price rule is missing
  // Noa cannot edit a submitted design, and in the carpenter's order mode the order is not "mine".
  if (orderMode) return [SUMMARY, ...price];
  if (view.locked) return ["מה קורה עכשיו עם ההזמנה שלי?", SUMMARY, ...price];
  if (view.issues.length) {
    const many = view.issues.length > 1;
    const fixable = view.issues.some((i) => i.fix);
    return [...(fixable ? [many ? "תתקני את הבעיות" : "תתקני את הבעיה"] : []), "למה אי אפשר לייצר את זה כך?", ...price];
  }
  return [...BY_STEP[step]({ data: view.data, selected, c, materials }), ...price];
}
