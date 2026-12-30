import assert from "node:assert/strict";
import test from "node:test";
import { compareRows, MAX_PICK, togglePick } from "../js/compare.js";

test("togglePick adds up to the maximum and ignores more", () => {
  let ids = [];
  for (const id of [1, 2, 3, 4]) ids = togglePick(ids, id);
  assert.equal(MAX_PICK, 3);
  assert.deepEqual(ids, [1, 2, 3]);
});

test("togglePick removes a selected model and frees a slot", () => {
  assert.deepEqual(togglePick([1, 2, 3], 2), [1, 3]);
  assert.deepEqual(togglePick([1, 3], 4), [1, 3, 4]);
});

test("togglePick does not change the list it was given", () => {
  const ids = [1];
  togglePick(ids, 2);
  assert.deepEqual(ids, [1]);
});

test("compareRows marks only the rows where values differ", () => {
  const rows = compareRows(["מידות", "חומר", "מחיר"], [["180", "אלון", "₪5,000"], ["240", "אלון", "₪7,000"]]);
  assert.deepEqual(rows.map((r) => r.differs), [true, false, true]);
  assert.deepEqual(rows[1].values, ["אלון", "אלון"]);
});

test("compareRows treats a missing price in every model as equal, never as zero", () => {
  const rows = compareRows(["מחיר"], [["אין מחיר"], ["אין מחיר"]]);
  assert.equal(rows[0].differs, false);
  assert.ok(!rows[0].values.includes("₪0"));
});

test("compareRows works with three models", () => {
  const rows = compareRows(["דלתות"], [["ציר"], ["ציר"], ["הזזה"]]);
  assert.equal(rows[0].differs, true);
});
