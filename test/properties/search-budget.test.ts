import { test } from "node:test";
import assert from "node:assert/strict";
import { proposePlan } from "../../src/core/application/propose-plan.ts";
import { searchPlan } from "../../src/core/application/search-plan.ts";
import { Outcome } from "../../src/core/domain/objective.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import { smallStockedHotel } from "../support/small-stocked-hotel.ts";
import { searchingWithin } from "../../src/core/application/search-plan.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Duration } from "../../src/core/domain/values/duration.ts";
import { searchTimeWithin } from "../../src/infrastructure/userscript/search-budget.ts";
import { InMemoryHotelGateway } from "../drivers/unit/in-memory-gateway.ts";
import { maxHotel } from "../support/max-hotel.ts";

/** The time this thread spent computing, in milliseconds: what the search costs, whatever else the machine runs. */
const threadClock = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1_000;
};

/** @spec search.budget */
test("the biggest hotel gets its plan within the budget and 200 ms", async () => {
  const budget = searchTimeWithin(Duration.ofSeconds(2), threadClock);
  const startedAt = threadClock();

  await proposePlan(new InMemoryHotelGateway(maxHotel(1)), searchingWithin(budget));

  const spent = threadClock() - startedAt;
  assert.ok(spent <= 2_200, `${Math.round(spent)} ms`);
});

/** @spec search.budget @spec attend.best-expected @spec repair.idle-staff */
test("the biggest hotel with idle staff and every empty bedroom damaged still gets its plan within the budget and 200 ms", async () => {
  const budget = searchTimeWithin(Duration.ofSeconds(2), threadClock);
  const hotel = maxHotel(1).withIdleStaff(10);
  const damaged = hotel.bedrooms.filter(bedroom => !bedroom.guest).reduce((damaging, bedroom) => damaging.withBedroom(bedroom.withDamage(Damage.of(3))), hotel);
  const startedAt = threadClock();

  await proposePlan(new InMemoryHotelGateway(damaged), searchingWithin(budget));

  const spent = threadClock() - startedAt;
  assert.ok(spent <= 2_200, `${Math.round(spent)} ms`);
});

/** @spec search.whole-proof @spec search.budget */
test("the seven-bedroom hotel with five guests and stocked items is proven optimal within five seconds", () => {
  const hotel = smallStockedHotel();
  const startedAt = threadClock();

  const { best, optimality } = searchBestPlan(hotel, searchTimeWithin(Duration.ofSeconds(5), threadClock));

  assert.equal(optimality, "proven");
  assert.equal(best.value.amount, 201);
  assert.ok(threadClock() - startedAt < 5_200);
});

/** @spec search.budget @spec parcel.unlocks-waiting */
test("the proven stocked hotel does not spend the remaining fifteen-second budget proving hypothetical parcels", () => {
  const hotel = smallStockedHotel();
  const startedAt = threadClock();

  const plan = searchPlan(hotel, searchTimeWithin(Duration.ofSeconds(15), threadClock), { moveCap: 10 });

  assert.equal(plan.optimality, "proven");
  assert.equal(Outcome.of(hotel, plan.actions).value.amount, 201);
  assert.ok(threadClock() - startedAt < 5_200);
});
