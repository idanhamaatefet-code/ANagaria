import assert from "node:assert/strict";
import test from "node:test";
import { SHIRT_MARGIN, shirtLength, shirtXs, TOWEL_W, towelStacks } from "../js/clothes.js";

test("shirts and towels stay inside the cell at every width", () => {
  for (let iw = 0.2; iw <= 1.2; iw += 0.05) {
    shirtXs(iw).forEach((x) => assert.ok(Math.abs(x) <= iw / 2 - SHIRT_MARGIN + 1e-9));
    towelStacks(iw, 0.4).xs.forEach((x) => assert.ok(Math.abs(x) + TOWEL_W / 2 <= iw / 2 + 1e-9));
  }
});

test("nothing is drawn where it does not fit", () => {
  assert.deepEqual(shirtXs(0.05), []);
  assert.equal(shirtLength(0.2), 0);
  assert.equal(towelStacks(0.5, 0.05).layers, 0);
  assert.deepEqual(towelStacks(0.2, 0.4).xs, []);
});
