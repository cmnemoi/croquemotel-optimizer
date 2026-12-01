import { test } from "node:test";
import assert from "node:assert/strict";
import { RawScore } from "../../../../src/core/domain/values/raw-score.ts";

/** @spec value.raw-score */
test("raw score terms add up without bound", () => {
  assert.equal(RawScore.of(8).plus(RawScore.of(5)).value, 13);
  assert.equal(RawScore.of(-4).plus(RawScore.of(-3)).value, -7);
});

/** @spec value.raw-score */
test("a raw score above 10 becomes a satisfaction of 10", () => {
  assert.equal(RawScore.of(13).bounded().value, 10);
});

/** @spec value.raw-score */
test("a raw score below 0 becomes a satisfaction of 0", () => {
  assert.equal(RawScore.of(-7).bounded().value, 0);
});

/** @spec value.raw-score */
test("a raw score within bounds keeps its value as a satisfaction", () => {
  assert.equal(RawScore.of(4).bounded().value, 4);
});

/** @spec value.raw-score */
test("a raw score refuses a fractional value", () => {
  assert.throws(() => RawScore.of(0.5), RangeError);
});
