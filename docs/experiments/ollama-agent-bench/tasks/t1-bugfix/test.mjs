import { test } from "node:test";
import assert from "node:assert/strict";
import { chunk } from "./chunk.mjs";

test("splits evenly", () => assert.deepEqual(chunk([1, 2, 3, 4], 2), [[1, 2], [3, 4]]));
test("keeps a shorter last chunk", () => assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]));
test("size larger than the array", () => assert.deepEqual(chunk([1, 2], 5), [[1, 2]]));
test("empty array", () => assert.deepEqual(chunk([], 3), []));
test("rejects a bad size", () => assert.throws(() => chunk([1], 0), RangeError));
