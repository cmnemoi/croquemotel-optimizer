import { test } from "node:test";
import assert from "node:assert/strict";
import { Duration } from "../../../../src/core/domain/values/duration.ts";

/** @spec value.duration */
test("a duration between two instants is their gap", () => {
  assert.equal(Duration.between(10_000, 12_500).milliseconds, 2500);
});

/** @spec value.duration */
test("a duration towards an instant already past is negative", () => {
  assert.equal(Duration.between(12_500, 10_000).milliseconds, -2500);
});

/** @spec value.duration */
test("seconds and milliseconds are the same duration", () => {
  assert.equal(Duration.ofSeconds(2).milliseconds, Duration.ofMilliseconds(2000).milliseconds);
  assert.equal(Duration.ofMilliseconds(2500).seconds, 2.5);
});

/** @spec value.duration */
test("a duration knows whether it is shorter than another", () => {
  assert.equal(Duration.ofMilliseconds(999).isShorterThan(Duration.ofSeconds(1)), true);
  assert.equal(Duration.ofSeconds(1).isShorterThan(Duration.ofSeconds(1)), false);
});

/** @spec value.duration */
test("a duration divided by another says how many times it holds it", () => {
  assert.equal(Duration.ofMilliseconds(7_200_000).dividedBy(Duration.ofMilliseconds(3_600_000)), 2);
});

/** @spec value.duration */
test("a duration can be repeated, even by a fraction", () => {
  assert.equal(Duration.ofSeconds(3600).times(0.5).seconds, 1800);
});

/** @spec value.duration */
test("a duration refuses NaN and infinity", () => {
  assert.throws(() => Duration.ofMilliseconds(Number.NaN), RangeError);
  assert.throws(() => Duration.ofSeconds(Number.POSITIVE_INFINITY), RangeError);
});
