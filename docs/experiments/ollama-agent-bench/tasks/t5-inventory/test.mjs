import { test } from "node:test";
import assert from "node:assert/strict";
import { Stock } from "./stock.mjs";
import { report } from "./report.mjs";
import { toCents } from "./money.mjs";

test("toCents handles float noise", () => { assert.equal(toCents(19.99), 1999); assert.equal(toCents(0.29), 29); });
test("adding more of a sku keeps the latest price and sums qty", () => {
  const s = new Stock(); s.add("A", 2, 1.1); s.add("A", 3, 1.2);
  assert.equal(s.get("A").qty, 5); assert.equal(s.get("A").unitCents, 120);
});
test("removing everything drops the sku", () => {
  const s = new Stock(); s.add("A", 2, 1); s.remove("A", 2);
  assert.deepEqual(s.skus(), []);
});
test("report totals the value of every line", () => {
  const s = new Stock(); s.add("B", 2, 19.99); s.add("A", 3, 0.29);
  assert.equal(report(s), "A: 3 x $0.29 = $0.87\nB: 2 x $19.99 = $39.98\nTOTAL: $40.85");
});
test("get returns a copy, callers cannot change stock", () => {
  const s = new Stock(); s.add("A", 2, 1); s.get("A").qty = 99;
  assert.equal(s.get("A").qty, 2);
});
