import { test } from "node:test";
import assert from "node:assert/strict";
import { proposePlan, searchingWithin } from "../../../src/core/application/propose-plan.ts";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { SearchBudget } from "../../../src/infrastructure/userscript/search-budget.ts";
import { InMemoryHotelGateway } from "../../drivers/unit/in-memory-gateway.ts";
import { maxHotel } from "../../support/max-hotel.ts";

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

/** The time this thread spent computing, in milliseconds: what the search costs, whatever else the machine runs. */
const threadClock = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1_000;
};

/** @spec search.budget */
test("the biggest hotel gets its plan within the budget and 200 ms", async () => {
  const budget = new SearchBudget(Duration.ofSeconds(2), threadClock);
  const startedAt = threadClock();

  await proposePlan(new InMemoryHotelGateway(maxHotel(1)), searchingWithin(budget));

  const spent = threadClock() - startedAt;
  assert.ok(spent <= 2_200, `${Math.round(spent)} ms`);
});
