import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDuration } from "./parse-duration.mjs";

test("basic", () => {
  assert.equal(parseDuration("1h30m"), 5400);
  assert.equal(parseDuration("45s"), 45);
  assert.equal(parseDuration("2d"), 172800);
  assert.equal(parseDuration("1h 15m 10s"), 4510);
});
test("any order and zero", () => {
  assert.equal(parseDuration("30m1h"), 5400);
  assert.equal(parseDuration("0s"), 0);
});
test("invalid input throws TypeError", () => {
  for (const bad of [42, null, undefined, "", "   ", "1.5h", "5x", "90", "-5s", "1h 2h", "h", "1h30"]) {
    assert.throws(() => parseDuration(bad), TypeError, String(bad));
  }
});
