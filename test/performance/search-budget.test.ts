import { aGuest } from "../support/hotels.ts";
import { Stay } from "../../src/core/domain/stay.ts";
import { GameHour } from "../../src/core/domain/values/game-hour.ts";
import { Effects } from "../../src/core/domain/values/effects.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { proposePlan } from "../../src/core/application/propose-plan.ts";
import { searchingWithin } from "../../src/core/application/search-plan.ts";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { Outcome } from "../../src/core/domain/objective.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Duration } from "../../src/core/domain/values/duration.ts";
import { searchTimeWithin } from "../../src/infrastructure/userscript/search-budget.ts";
import { InMemoryHotelGateway } from "../drivers/unit/in-memory-gateway.ts";
import { maxHotel } from "../support/max-hotel.ts";
import { smallStockedHotel } from "../support/small-stocked-hotel.ts";
import { readFileSync } from "node:fs";
import { restoreHotel } from "../../src/infrastructure/userscript/diagnostic.ts";

const DEFAULT_BUDGET = Duration.ofSeconds(2);
const DEFAULT_LIMIT = Duration.ofMilliseconds(2_200);
const PARCEL_LIMIT = Duration.ofMilliseconds(5_200);

/** CPU time excludes time for which this thread was descheduled by the CI runner. */
const threadClock = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1_000;
};

async function measurePlan(hotel: Hotel, budget = DEFAULT_BUDGET) {
  const before = Outcome.of(hotel, []).value;
  const gateway = new InMemoryHotelGateway(hotel);
  const searcher = searchingWithin(searchTimeWithin(budget, threadClock), threadClock);
  const startedAt = threadClock();

  const plan = await proposePlan(gateway, searcher);

  const spent = threadClock() - startedAt;
  const value = Outcome.of(hotel, plan.actions).value;
  return { plan, spent, value, gain: value.minus(before) };
}

/** @spec search.budget */
test("the biggest hotel improves its stay value by at least 150 within the default budget and 200 ms", async context => {
  const hotel = maxHotel(1);

  const { spent, gain } = await measurePlan(hotel);

  context.diagnostic(`${Math.round(spent)} ms CPU, +${gain.amount} C€ net`);
  assert.ok(spent <= DEFAULT_LIMIT.milliseconds, `${Math.round(spent)} ms`);
  assert.ok(gain.amount >= 150, `only +${gain.amount} C€ net`);
});

/** @spec search.budget @spec attend.best-expected @spec repair.idle-staff */
test("the biggest hotel with idle staff and damaged empty bedrooms gains at least 250 within the default budget and 200 ms", async context => {
  const hotel = maxHotel(1).withIdleStaff(10);
  const damaged = hotel.bedrooms.filter(bedroom => !bedroom.guest).reduce((damaging, bedroom) => damaging.withBedroom(bedroom.withDamage(Damage.of(3))), hotel);

  const { spent, gain } = await measurePlan(damaged);

  context.diagnostic(`${Math.round(spent)} ms CPU, +${gain.amount} C€ net`);
  assert.ok(spent <= DEFAULT_LIMIT.milliseconds, `${Math.round(spent)} ms`);
  assert.ok(gain.amount >= 250, `only +${gain.amount} C€ net`);
});

/** @spec search.whole-proof @spec search.budget */
test("the seven-bedroom hotel with five guests and stocked items attains its known optimal value and finishes parcel advice within the default budget", async context => {
  const hotel = smallStockedHotel();

  const { plan, spent, value } = await measurePlan(hotel);

  context.diagnostic(`${Math.round(spent)} ms CPU, ${value.amount} C€ net, ${plan.optimality}`);
  assert.equal(value.amount, 201);
  assert.equal(plan.parcelSearchFinished, true);
  assert.equal(plan.bestParcel?.bedroomId, "103");
  assert.equal(plan.bestParcel?.emits, "food");
  assert.equal(plan.bestParcel?.gain.amount, 40);
  assert.ok(spent <= DEFAULT_LIMIT.milliseconds, `${Math.round(spent)} ms`);
});

/** @spec search.whole-proof @spec search.budget */
test("a small hotel with a much larger stock still returns a worthwhile plan within the default budget", async context => {
  const hotel = smallStockedHotel().withInventory(Inventory.of({
    radiator: 1, humidifier: 1, isolation: 3, fireworks: 3, friend: 5, present: 3,
    bigPresent: 1, mattress: 1, buffet: 1, diamondBed: 1, hifi: 1, cupboard: 1,
  }, 5));

  const { plan, spent, value } = await measurePlan(hotel);

  context.diagnostic(`${Math.round(spent)} ms CPU, ${value.amount} C€ net, ${plan.optimality}`);
  assert.ok(spent <= DEFAULT_LIMIT.milliseconds, `${Math.round(spent)} ms`);
  assert.ok(value.amount >= 240, `only ${value.amount} C€ net`);
});

/** @spec search.budget @spec parcel.unlocks-waiting */
test("the proven stocked hotel does not spend the remaining fifteen-second budget proving hypothetical parcels", async context => {
  const hotel = smallStockedHotel();

  const { plan, spent, value } = await measurePlan(hotel, Duration.ofSeconds(15));

  context.diagnostic(`${Math.round(spent)} ms CPU, ${value.amount} C€ net, parcels complete: ${plan.parcelSearchFinished}`);
  assert.equal(plan.optimality, "proven");
  assert.equal(value.amount, 201);
  assert.equal(plan.parcelSearchFinished, true);
  assert.ok(spent <= PARCEL_LIMIT.milliseconds, `${Math.round(spent)} ms`);
});

/** @spec search.budget @spec search.whole-proof */
test("two resident zombies and a third in the queue prove the optimum within the default budget", async context => {
  const base = smallStockedHotel();
  const stay = Stay.lodgedUntil(GameHour.of(base.now.hours + 48));
  const bedrooms = base.bedrooms.map((room, index) => index < 2
    ? room.withGuest(aGuest("resident-" + index, { family: "zombie", stay, emits: Effects.of("noise") }))
    : room);
  const waitingGuests = [...base.waitingGuests.slice(0, 3), aGuest("visitor", { family: "zombie", likes: Effects.of("food") })];
  const hotel = new Hotel({ ...base, bedrooms, waitingGuests, inventory: Inventory.of({ isolation: 1, buffet: 1 }) });

  const { plan, spent, value } = await measurePlan(hotel);

  context.diagnostic(`${Math.round(spent)} ms CPU, ${value.amount} C€ net, ${plan.optimality}`);
  assert.equal(value.amount, 248);
  assert.equal(plan.optimality, "proven");
  assert.ok(spent <= DEFAULT_LIMIT.milliseconds, `${Math.round(spent)} ms`);
});

/**
 * A player's level 3 hotel: seven damaged bedrooms, five guests waiting, two
 * repair kits, a buffet, an isolation and five friends in stock. The proof
 * took 111 s to find the best plan, 17 C€ above what the heuristics found.
 *
 * @spec search.whole-proof @spec search.budget @spec item.repair-kit
 */
test("a hotel with damaged bedrooms and repair kits in stock is proven optimal within the default budget", async context => {
  const hotel = restoreHotel(JSON.parse(readFileSync(new URL("../fixtures/diagnostics/damaged-kit-hotel.json", import.meta.url), "utf8")).hotel);

  const { plan, spent, value } = await measurePlan(hotel);

  context.diagnostic(`${Math.round(spent)} ms CPU, ${value.amount} C€ net, ${plan.optimality}`);
  assert.equal(plan.optimality, "proven");
  assert.equal(value.amount, 309);
  assert.ok(spent <= DEFAULT_LIMIT.milliseconds, `${Math.round(spent)} ms`);
});

/**
 * A player's level 4 hotel with four bedrooms at five damage points and
 * four staff free to repair them. With one free staff member, the proof
 * used to run past a minute without finishing.
 *
 * @spec search.whole-proof @spec search.budget @spec repair.idle-staff
 */
test("a hotel with wrecked bedrooms and free staff is proven optimal within the default budget", async context => {
  const read = restoreHotel(JSON.parse(readFileSync(new URL("../fixtures/diagnostics/wrecked-rooms-hotel.json", import.meta.url), "utf8")).hotel);
  const hotel = read.withIdleStaff(4);

  const { plan, spent, value } = await measurePlan(hotel);

  context.diagnostic(`${Math.round(spent)} ms CPU, ${value.amount} C€ net, ${plan.optimality}`);
  assert.equal(plan.optimality, "proven");
  assert.equal(value.amount, 302);
  assert.ok(spent <= DEFAULT_LIMIT.milliseconds, `${Math.round(spent)} ms`);
});
