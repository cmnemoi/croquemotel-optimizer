import { test } from "node:test";
import assert from "node:assert/strict";
import { GameHour } from "../../../../src/core/domain/values/game-hour.ts";

const DAY = 5000;
const at = (day: number, hour: number) => GameHour.of(day * 24 + hour);

/** @spec value.game-hour */
test("from 23:00 to 10:00 the next day, one midnight passes", () => {
  assert.equal(at(DAY, 23).midnightsUntil(at(DAY + 1, 10)), 1);
});

/** @spec value.game-hour */
test("from 08:00 to 10:00 the same day, no midnight passes", () => {
  assert.equal(at(DAY, 8).midnightsUntil(at(DAY, 10)), 0);
});

/** @spec value.game-hour */
test("exactly at midnight, the next day has begun", () => {
  assert.equal(at(DAY, 23.99).midnightsUntil(at(DAY + 1, 0)), 1);
  assert.equal(at(DAY + 1, 0).midnightsUntil(at(DAY + 1, 10)), 0);
});

/** @spec value.game-hour */
test("an instant knows whether it comes after another", () => {
  assert.equal(at(DAY, 11).isAfter(at(DAY, 10)), true);
  assert.equal(at(DAY, 10).isAfter(at(DAY, 10)), false);
});

/** @spec value.game-hour */
test("an instant moves forward by a number of hours", () => {
  assert.equal(at(DAY, 23).plusHours(2).midnightsUntil(at(DAY + 1, 5)), 0);
});

/** @spec value.game-hour */
test("an instant refuses NaN and infinity", () => {
  assert.throws(() => GameHour.of(Number.NaN), RangeError);
  assert.throws(() => GameHour.of(Number.POSITIVE_INFINITY), RangeError);
});
