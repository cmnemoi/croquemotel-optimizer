import { test } from "node:test";
import assert from "node:assert/strict";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { SearchBudget } from "../../../src/infrastructure/userscript/search-budget.ts";

/** A clock the test moves by hand, in milliseconds. */
function manualClock() {
  let now = 1_000;
  return { now: () => now, advance: (duration: Duration) => (now += duration.milliseconds) };
}

/** @spec search.budget-starts-with-search */
test("time spent before the search starts does not count", () => {
  const clock = manualClock();
  const budget = new SearchBudget(Duration.ofSeconds(2), clock.now);

  clock.advance(Duration.ofSeconds(5));

  assert.equal(budget.isOutOfTime(), false);
});

/** @spec search.budget-starts-with-search */
test("once the search started, the budget runs out after its duration", () => {
  const clock = manualClock();
  const budget = new SearchBudget(Duration.ofSeconds(2), clock.now);
  budget.isOutOfTime();

  clock.advance(Duration.ofMilliseconds(1999));
  assert.equal(budget.isOutOfTime(), false);
  clock.advance(Duration.ofMilliseconds(2));
  assert.equal(budget.isOutOfTime(), true);
});

/** @spec search.budget-starts-with-search */
test("the core can call the budget as a plain function, detached from it", () => {
  const clock = manualClock();
  const { isOutOfTime } = new SearchBudget(Duration.ofSeconds(2), clock.now);

  assert.equal(isOutOfTime(), false);
});

/** @spec search.budget */
test("a share of the budget is spent once that share of its duration has gone by", () => {
  const clock = manualClock();
  const budget = new SearchBudget(Duration.ofSeconds(2), clock.now);
  budget.hasSpent(0.85);

  clock.advance(Duration.ofMilliseconds(1700));
  assert.equal(budget.hasSpent(0.85), false);
  assert.equal(budget.isOutOfTime(), false);
  clock.advance(Duration.ofMilliseconds(1));
  assert.equal(budget.hasSpent(0.85), true);
  assert.equal(budget.isOutOfTime(), false);
});
