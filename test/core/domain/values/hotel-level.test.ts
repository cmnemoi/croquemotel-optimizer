import { test } from "node:test";
import assert from "node:assert/strict";
import { HotelLevel } from "../../../../src/core/domain/values/hotel-level.ts";

/** @spec value.hotel-level */
test("a hotel level starts at 1", () => {
  assert.equal(HotelLevel.of(1).level, 1);
  assert.throws(() => HotelLevel.of(0), RangeError);
  assert.throws(() => HotelLevel.of(2.5), RangeError);
});

/** @spec value.hotel-level */
test("a hotel level knows whether it is at most another level", () => {
  assert.equal(HotelLevel.of(3).isAtMost(3), true);
  assert.equal(HotelLevel.of(4).isAtMost(3), false);
  assert.equal(HotelLevel.of(2).isAtMost(3), true);
});
