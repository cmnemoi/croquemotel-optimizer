import { test } from "node:test";
import assert from "node:assert/strict";
import { Probability } from "../../../../src/core/domain/values/probability.ts";

/** @spec value.probability */
test("a probability accepts 0, 1 and any real in between", () => {
  assert.deepEqual([0, 0.76, 1].map(chance => Probability.of(chance).chance), [0, 0.76, 1]);
});

/** @spec value.probability */
test("a probability refuses a value outside 0 to 1", () => {
  assert.throws(() => Probability.of(-0.01), RangeError);
  assert.throws(() => Probability.of(1.01), RangeError);
  assert.throws(() => Probability.of(Number.NaN), RangeError);
});
