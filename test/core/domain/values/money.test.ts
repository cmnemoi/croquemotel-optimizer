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

/** @spec value.money */
test("amounts of money add up", () => {
  assert.equal(Money.of(42).plus(Money.of(-30)).amount, 12);
});

/** @spec value.money */
test("an amount of money is multiplied by a number of payments", () => {
  assert.equal(Money.of(7).times(3).amount, 21);
});

/** @spec value.money */
test("the sum of no amount is zero", () => {
  assert.equal(Money.sum([]).amount, 0);
  assert.equal(Money.sum([Money.of(7), Money.of(14)]).amount, 21);
});

/** @spec value.money */
test("amounts that only differ by float rounding are the same", () => {
  const roundedSum = Money.of(0.1).plus(Money.of(0.2));

  assert.equal(roundedSum.isSameAs(Money.of(0.3)), true);
  assert.equal(roundedSum.isGreaterThan(Money.of(0.3)), false);
});

/** @spec value.money */
test("a larger amount is greater, a smaller or equal one is not", () => {
  assert.equal(Money.of(50).isGreaterThan(Money.of(49)), true);
  assert.equal(Money.of(49).isGreaterThan(Money.of(50)), false);
  assert.equal(Money.of(50).isGreaterThan(Money.of(50)), false);
});

/** @spec value.money */
test("one cent apart is not the same amount", () => {
  assert.equal(Money.of(50).isSameAs(Money.of(50.01)), false);
});
