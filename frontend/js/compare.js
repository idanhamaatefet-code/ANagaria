// Catalog comparison (task 11): selection limits and which rows differ. Pure logic, no DOM, so it can be tested with `node --test`.
export const MIN_PICK = 2;
export const MAX_PICK = 3;

/** Adds or removes id. Adding is ignored once MAX_PICK models are selected. Returns a new list. */
export function togglePick(ids, id) {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  return ids.length >= MAX_PICK ? ids : [...ids, id];
}

/**
 * labels: row names. columns: one array of display strings per model, in the same order as labels.
 * Returns [{ label, values, differs }] where differs is true when the models do not all show the same value.
 */
export function compareRows(labels, columns) {
  return labels.map((label, i) => {
    const values = columns.map((col) => col[i]);
    return { label, values, differs: new Set(values).size > 1 };
  });
}
