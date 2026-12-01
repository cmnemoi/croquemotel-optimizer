import { test } from "node:test";
import assert from "node:assert/strict";
import { Satisfaction } from "../../../../src/core/domain/values/satisfaction.ts";

/** @spec value.satisfaction */
test("a satisfaction accepts the bounds 0 and 10", () => {
  assert.equal(Satisfaction.of(0).value, 0);
  assert.equal(Satisfaction.of(10).value, 10);
});

/** @spec value.satisfaction */
test("a satisfaction refuses a value outside 0 to 10", () => {
  assert.throws(() => Satisfaction.of(-1), RangeError);
  assert.throws(() => Satisfaction.of(11), RangeError);
});

/** @spec value.satisfaction */
test("a satisfaction refuses a fractional value", () => {
  assert.throws(() => Satisfaction.of(4.5), RangeError);
});

/** @spec value.satisfaction */
test("a satisfaction refuses a value that is not a number", () => {
  assert.throws(() => Satisfaction.of(Number.NaN), RangeError);
});

/** @spec value.satisfaction */
test("only a satisfaction of 10 is the highest", () => {
  assert.equal(Satisfaction.of(10).isHighest(), true);
  assert.equal(Satisfaction.of(9).isHighest(), false);
});
