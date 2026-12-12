import { test } from "node:test";
import assert from "node:assert/strict";
import { SearchTime } from "../../../src/core/domain/search-time.ts";

/** A clock that has spent this share of the time. */
function spent(elapsed: number): SearchTime {
  return new SearchTime(share => elapsed > share);
}

/** @spec search.budget */
test("the first part of a time is over before the whole", () => {
  const time = spent(0.6);

  assert.equal(time.isOver(), false);
  assert.equal(time.first(0.5).isOver(), true);
});

/** @spec search.budget */
test("the first part of a first part is a share of that share", () => {
  assert.equal(spent(0.3).first(0.5).first(0.5).isOver(), true);
  assert.equal(spent(0.2).first(0.5).first(0.5).isOver(), false);
});

/** @spec search.budget */
test("an unshared time ends at the same moment for every part", () => {
  const timeLeft = spent(0.6).unshared();

  assert.equal(timeLeft.first(0.5).isOver(), false);
  assert.equal(spent(1.1).unshared().first(0.5).isOver(), true);
});

test("an unlimited time is never over, a spent one always is", () => {
  assert.equal(SearchTime.UNLIMITED.first(0).isOver(), false);
  assert.equal(SearchTime.SPENT.isOver(), true);
});
