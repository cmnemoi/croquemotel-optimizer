import { test } from "node:test";
import assert from "node:assert/strict";
import { Money } from "../../../../src/core/domain/values/money.ts";
import { Tokens } from "../../../../src/core/domain/values/tokens.ts";

/** @spec value.tokens */
test("tokens become money only through a rate in C€ per token", () => {
  assert.equal(Tokens.of(4).valuedAt(Money.of(3)).amount, 12);
});

/** @spec value.tokens */
test("zero tokens are accepted", () => {
  assert.equal(Tokens.of(0).count, 0);
});

/** @spec value.tokens */
test("tokens refuse a negative or fractional count", () => {
  assert.throws(() => Tokens.of(-1), RangeError);
  assert.throws(() => Tokens.of(1.5), RangeError);
});
