import { test } from "node:test";
import assert from "node:assert/strict";
import { ItemValuation } from "../../../src/core/domain/item.ts";
import { Money } from "../../../src/core/domain/values/money.ts";

/** @spec item.value */
test("an item in stock is worth its supermarket price, at 3 C€ per token by default", () => {
  const valuation = ItemValuation.DEFAULT;

  assert.equal(valuation.valueOf("present").amount, 6);
  assert.equal(valuation.valueOf("radiator").amount, 12);
  assert.equal(valuation.valueOf("dj").amount, 12);
  assert.equal(valuation.valueOf("bigPresent").amount, 15);
  assert.equal(valuation.valueOf("repairKit").amount, 15);
  assert.equal(valuation.valueOf("mattress").amount, 15);
  assert.equal(valuation.valueOf("diamondBed").amount, 15);
});

/** @spec item.value */
test("the rate of a token is the player's", () => {
  const valuation = ItemValuation.atRate(Money.of(5));

  assert.equal(valuation.valueOf("radiator").amount, 20);
  assert.equal(valuation.valueOf("present").amount, 10);
});

/** @spec item.value */
test("a purse of money is worth 25 C€, whatever the rate", () => {
  assert.equal(ItemValuation.DEFAULT.purse.amount, 25);
  assert.equal(ItemValuation.atRate(Money.of(10)).purse.amount, 25);
});

/** @spec item.expected-drop */
test("a forgotten item is worth, on average, the values weighted by the server's draw weights", () => {
  const tokens = 10 * (4 + 4 + 4 + 4 + 4) + 20 * 2 + 4 * (5 + 5 + 5 + 5) + 10 * 4 + 2 * 5 + 4 * 5 + 2 * 5;
  const weights = 5 * 10 + 20 + 4 * 4 + 10 + 2 + 5 + 4 + 2;

  assert.ok(ItemValuation.DEFAULT.expectedForgottenItem().isSameAs(Money.of((tokens * 3 + 5 * 25) / weights)));
});
