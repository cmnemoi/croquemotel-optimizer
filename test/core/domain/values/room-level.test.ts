import { test } from "node:test";
import assert from "node:assert/strict";
import { RoomLevel } from "../../../../src/core/domain/values/room-level.ts";

/** @spec value.room-level */
test("a room level is 1, 2 or 3", () => {
  assert.deepEqual([1, 2, 3].map(level => RoomLevel.of(level).level), [1, 2, 3]);
});

/** @spec value.room-level */
test("a room level refuses 0, 4 and fractions", () => {
  assert.throws(() => RoomLevel.of(0), RangeError);
  assert.throws(() => RoomLevel.of(4), RangeError);
  assert.throws(() => RoomLevel.of(1.5), RangeError);
});
