import { test } from "node:test";
import assert from "node:assert/strict";
import { Money } from "../../../../src/core/domain/values/money.ts";

/** @spec value.money */
test("money can be negative, because repairs are paid even with an empty cash box", () => {
  assert.equal(Money.of(-30).amount, -30);
});

/** @spec value.money */
test("money can be fractional, because an expected cost is an average", () => {
  assert.equal(Money.of(22.5).amount, 22.5);
});

/** @spec value.money */
test("money refuses NaN and infinity", () => {
  assert.throws(() => Money.of(Number.NaN), RangeError);
  assert.throws(() => Money.of(Number.POSITIVE_INFINITY), RangeError);
});
