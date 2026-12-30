process.env.TZ = "Asia/Jerusalem";
import assert from "node:assert/strict";
import test from "node:test";
import { inRange, orderDate } from "../js/order-dates.js";

test("a date without an offset is UTC", () => {
  assert.equal(orderDate("2026-01-15T12:00:00.5").toISOString(), "2026-01-15T12:00:00.500Z");
  assert.equal(orderDate("2026-01-15T12:00:00+00:00").toISOString(), "2026-01-15T12:00:00.000Z");
});

test("an order just after midnight in Israel belongs to the new day", () => {
  assert.ok(inRange("2026-01-14T22:30:00", "2026-01-15", "2026-01-15"));
  assert.ok(!inRange("2026-01-14T22:30:00", "", "2026-01-14"));
});

test("an empty range keeps every order", () => assert.ok(inRange("2026-01-14T22:30:00", "", "")));
