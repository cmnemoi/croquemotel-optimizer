import { SearchTime } from "../../../src/core/domain/search-time.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { proposePlan } from "../../../src/core/application/propose-plan.ts";
import { searchingWithin, type PlanSearcher } from "../../../src/core/application/search-plan.ts";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { Bedroom } from "../../../src/core/domain/bedroom.ts";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { InMemoryHotelGateway } from "../../drivers/unit/in-memory-gateway.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

const unlimited = searchingWithin(SearchTime.UNLIMITED);
const mustReuse = async () => assert.fail("the search ran again");

/** @spec panel.plan-cache */
test("the plan is reused when time advances without changing the hotel for planning", async () => {
  const departure = GameHour.of(5002 * 24 + 6);
  const alice = (at: GameHour) => aGuest("Alice", { stay: Stay.lodgedUntil(at) });
  const hotel = aHotel([aBedroom("A", 0, alice(departure)), aBedroom("B", 1)], [aGuest("Bob")]);
  const first = await proposePlan(new InMemoryHotelGateway(hotel), unlimited);
  const later = new Hotel({
    ...hotel,
    now: hotel.now.plusHours(0.5),
    bedrooms: [aBedroom("B", 1), aBedroom("A", 0, alice(departure.plusHours(0.0001)))],
  });

  const second = await proposePlan(new InMemoryHotelGateway(later), mustReuse, first);

  assert.equal(first.fromCache, false);
  assert.equal(second.fromCache, true);
  assert.strictEqual(second.actions, first.actions);
  assert.strictEqual(second.basis, later);
});

/** @spec panel.plan-cache @spec snapshot.inventory */
test("a radiator bought since the last plan triggers a new plan", async () => {
  const hotel = aHotel([aBedroom("A", 0, aGuest("Alice", { stay: Stay.lodgedUntil(GameHour.of(5002 * 24)) }))]);
  const first = await proposePlan(new InMemoryHotelGateway(hotel), unlimited);
  const afterShopping = hotel.withInventory(Inventory.of({ radiator: 1 }));

  const second = await proposePlan(new InMemoryHotelGateway(afterShopping), unlimited, first);

  assert.equal(second.fromCache, false);
});

/** @spec panel.plan-cache */
test("a new guest triggers a new plan", async () => {
  const gateway = new InMemoryHotelGateway(aHotel([aBedroom("A", 0)]));
  const first = await proposePlan(gateway, unlimited);
  gateway.welcome(aGuest("Bob"));

  const second = await proposePlan(gateway, unlimited, first);

  assert.equal(second.fromCache, false);
  assert.deepEqual(second.actions.map(action => action.describe()), ["assign Bob A"]);
});

/** @spec panel.plan-cache */
test("the same guest with one fewer payment left triggers a new plan", async () => {
  const guest = aGuest("Alice", { stay: Stay.lodgedUntil(GameHour.of(5002 * 24)) });
  const hotel = aHotel([aBedroom("A", 0, guest)]);
  const first = await proposePlan(new InMemoryHotelGateway(hotel), unlimited);
  const later = new Hotel({ ...hotel, now: hotel.now.plusHours(12) });

  const second = await proposePlan(new InMemoryHotelGateway(later), unlimited, first);

  assert.equal(second.fromCache, false);
  assert.ok(first.revenueAfter.isGreaterThan(second.revenueAfter));
});

/** @spec panel.plan-cache */
test("a bedroom whose construction ends triggers a new plan", async () => {
  const hotel = aHotel([], [aGuest("Bob")]);
  const constructionEnd = hotel.now.plusHours(1);
  const room = new Bedroom({ ...aBedroom("A", 0), constructionEnd, forgottenItem: "coin" });
  const underConstruction = new Hotel({ ...hotel, bedrooms: [room] });
  const first = await proposePlan(new InMemoryHotelGateway(underConstruction), unlimited);
  const completed = new Hotel({ ...underConstruction, now: constructionEnd });

  const second = await proposePlan(new InMemoryHotelGateway(completed), unlimited, first);

  assert.equal(second.fromCache, false);
  assert.deepEqual(second.actions.map(action => action.describe()), ["collect A", "assign Bob A"]);
});

/** @spec parcel.out-of-time */
test("when the budget runs out before every parcel is tried, the plan says so", async () => {
  const hotel = aHotel([aBedroom("A", 0, aGuest("Alice", { stay: Stay.lodgedUntil(GameHour.of(5002 * 24)) }))], [aGuest("Bob")]);

  const plan = await proposePlan(new InMemoryHotelGateway(hotel), searchingWithin(SearchTime.SPENT));

  assert.equal(plan.parcelSearchFinished, false);
});

/** @spec parcel.out-of-time */
test("with time enough, every parcel is tried", async () => {
  const hotel = aHotel([aBedroom("A", 0, aGuest("Alice", { stay: Stay.lodgedUntil(GameHour.of(5002 * 24)) }))], [aGuest("Bob")]);

  const plan = await proposePlan(new InMemoryHotelGateway(hotel), unlimited);

  assert.equal(plan.parcelSearchFinished, true);
});

/** @spec panel.plan-cache @spec panel.settings */
test("once the player changed the move cap, the plan is worked out again", async () => {
  const hotel = aHotel([aBedroom("A", 0), aBedroom("B", 1)], [aGuest("Bob")]);
  const gateway = new InMemoryHotelGateway(hotel);
  const first = await proposePlan(gateway, unlimited, undefined, { moveCap: 10 });

  const second = await proposePlan(gateway, unlimited, first, { moveCap: 0 });

  assert.equal(second.fromCache, false);
  assert.equal(second.moveCap, 0);
});

/** @spec panel.plan-cache @spec panel.settings */
test("a plan not proven optimal is worked out again once the player gives the search more time, and not with less", async () => {
  const hotel = aHotel([aBedroom("A", 0), aBedroom("B", 1)], [aGuest("Bob")]);
  const gateway = new InMemoryHotelGateway(hotel);
  const notProven: PlanSearcher = async () => ({ actions: [], optimality: "best-found", bestParcel: null, parcelSearchFinished: false });
  const first = await proposePlan(gateway, notProven, undefined, { moveCap: 10, budget: Duration.ofSeconds(2) });

  const shorter = await proposePlan(gateway, mustReuse, first, { moveCap: 10, budget: Duration.ofSeconds(1) });
  const longer = await proposePlan(gateway, notProven, shorter, { moveCap: 10, budget: Duration.ofSeconds(5) });

  assert.equal(shorter.fromCache, true);
  assert.equal(longer.fromCache, false);
});

/** @spec panel.plan-cache */
test("a plan proven optimal is reused whatever time the search is given", async () => {
  const hotel = aHotel([aBedroom("A", 0), aBedroom("B", 1)], [aGuest("Bob")]);
  const gateway = new InMemoryHotelGateway(hotel);
  const first = await proposePlan(gateway, unlimited, undefined, { moveCap: 10, budget: Duration.ofSeconds(1) });

  const second = await proposePlan(gateway, mustReuse, first, { moveCap: 10, budget: Duration.ofSeconds(30) });

  assert.equal(first.optimality, "proven");
  assert.equal(second.fromCache, true);
});
