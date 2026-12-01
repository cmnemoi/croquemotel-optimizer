import { test } from "node:test";
import assert from "node:assert/strict";
import { Integer, Real } from "../../../../src/core/domain/values/number-sets.ts";

/** @spec value.integer */
test("integers between two bounds accept both bounds", () => {
  assert.equal(Integer.between(0, 10).require(0, "A satisfaction"), 0);
  assert.equal(Integer.between(0, 10).require(10, "A satisfaction"), 10);
});

/** @spec value.integer */
test("integers between two bounds refuse a value outside them, naming the quantity and the set", () => {
  assert.throws(() => Integer.between(0, 10).require(-1, "A satisfaction"), {
    name: "RangeError",
    message: "A satisfaction is an integer from 0 to 10, not -1",
  });
  assert.throws(() => Integer.between(0, 10).require(11, "A satisfaction"), RangeError);
});

/** @spec value.integer */
test("integers from a value have no upper bound", () => {
  assert.equal(Integer.from(0).require(1_000_000, "Tokens"), 1_000_000);
  assert.throws(() => Integer.from(0).require(-1, "Tokens"), { message: "Tokens is an integer from 0, not -1" });
});

/** @spec value.integer */
test("any integer can be negative", () => {
  assert.equal(Integer.any().require(-7, "A raw score"), -7);
});

/** @spec value.integer */
test("integers refuse fractions, NaN and infinity", () => {
  assert.throws(() => Integer.any().require(4.5, "A raw score"), { message: "A raw score is an integer, not 4.5" });
  assert.throws(() => Integer.any().require(Number.NaN, "A raw score"), RangeError);
  assert.throws(() => Integer.any().require(Number.POSITIVE_INFINITY, "A raw score"), RangeError);
});

/** @spec value.real */
test("finite reals accept fractions and negatives", () => {
  assert.equal(Real.finite().require(-22.5, "An amount of money"), -22.5);
});

/** @spec value.real */
test("reals refuse NaN and infinity", () => {
  assert.throws(() => Real.finite().require(Number.NaN, "An amount of money"), {
    message: "An amount of money is a finite number, not NaN",
  });
  assert.throws(() => Real.finite().require(Number.NEGATIVE_INFINITY, "An amount of money"), RangeError);
});

/** @spec value.real */
test("reals between two bounds accept both bounds and refuse beyond", () => {
  assert.equal(Real.between(0, 1).require(1, "A probability"), 1);
  assert.throws(() => Real.between(0, 1).require(1.01, "A probability"), {
    message: "A probability is a finite number from 0 to 1, not 1.01",
  });
});
