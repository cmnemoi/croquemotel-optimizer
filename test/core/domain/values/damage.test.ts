import { test } from "node:test";
import assert from "node:assert/strict";
import { Damage } from "../../../../src/core/domain/values/damage.ts";

/** @spec value.damage */
test("damage accepts the bounds 0 and 5", () => {
  assert.equal(Damage.of(0).points, 0);
  assert.equal(Damage.of(5).points, 5);
});

/** @spec value.damage */
test("damage refuses a value outside 0 to 5 or fractional", () => {
  assert.throws(() => Damage.of(-1), RangeError);
  assert.throws(() => Damage.of(6), RangeError);
  assert.throws(() => Damage.of(2.5), RangeError);
});
