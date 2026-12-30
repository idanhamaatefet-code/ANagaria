import test from "node:test";
import assert from "node:assert/strict";
import { markSeen, move, progressLabel, shouldAutoOpen, TOUR_STEPS } from "../js/tour-steps.js";

const store = (init = {}) => ({ data: { ...init }, getItem(k) { return k in this.data ? this.data[k] : null; }, setItem(k, v) { this.data[k] = v; } });

test("הסיור נפתח למבקר חדש ולא נפתח אחרי שנצפה", () => {
  const s = store();
  assert.equal(shouldAutoOpen(s), true);
  markSeen(s);
  assert.equal(shouldAutoOpen(s), false);
});

test("אחסון חסום או חסר לא שובר את הדף ולא פותח את הסיור שוב ושוב", () => {
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(shouldAutoOpen(broken), false);
  assert.doesNotThrow(() => markSeen(broken));
  assert.equal(shouldAutoOpen(undefined), false);
});

test("move: קדימה, אחורה, ותחילת וסוף הסיור", () => {
  assert.equal(move(0, 1, 9), 1);
  assert.equal(move(4, -1, 9), 3);
  assert.equal(move(0, -1, 9), 0);
  assert.equal(move(8, 1, 9), null);
});

test("תשעה צעדים, לכל אחד כותרת, טקסט ואיור, ויעדים ייחודיים לפי הצורך", () => {
  assert.equal(TOUR_STEPS.length, 9);
  for (const s of TOUR_STEPS) {
    assert.ok(s.id && s.title && s.text && s.art.startsWith("<svg"), s.id);
    assert.ok(!/—/.test(s.title + s.text), `מקף ארוך בצעד ${s.id}`);
  }
  assert.equal(TOUR_STEPS[0].target, null);
  assert.equal(TOUR_STEPS.at(-1).target, null);
  assert.equal(new Set(TOUR_STEPS.map((s) => s.id)).size, 9);
});

test("progressLabel", () => assert.equal(progressLabel(2, 9), "צעד 3 מתוך 9"));
