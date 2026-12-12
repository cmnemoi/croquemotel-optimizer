import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Bedroom } from "../../../src/core/domain/bedroom.ts";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { AssignAction, deferredPlacementsOf, RepairAction } from "../../../src/core/domain/plan.ts";
import { mayRepair, repairEndFor } from "../../../src/core/domain/repair.ts";
import { ResearchBonuses } from "../../../src/core/domain/research.ts";
import { searchBestPlan } from "../../../src/core/domain/search.ts";
import { withStaffWork } from "../../../src/core/domain/staff-work.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { Damage } from "../../../src/core/domain/values/damage.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { RoomLevel } from "../../../src/core/domain/values/room-level.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

const NOON = 5000 * 24 + 12;
const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;
const IN_FIVE_NIGHTS = Stay.lodgedUntil(GameHour.of(5005 * 24 + 10));

function damaged(id: string, position: number, points: number): Bedroom {
  return aBedroom(id, position).withDamage(Damage.of(points));
}

function hotelWith(bedrooms: Bedroom[], waiting: ReturnType<typeof aGuest>[], idleStaff = 1, at = NOON): Hotel {
  return new Hotel({ ...aHotel(bedrooms, waiting), now: GameHour.of(at), idleStaff });
}

const alice = (traits: Parameters<typeof aGuest>[1] = {}) => aGuest("Alice", { stay: Stay.waiting(5), bonus: 4, ...traits });
const planOf = (hotel: Hotel) => searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions.map(action => action.describe());

/** @spec repair.value */
test("every point repaired is paid like a repair at departure: 6 C€ in a level 1 bedroom, 9 in a level 2, half with the highest talent", () => {
  const costOf = (hotel: Hotel) => Outcome.of(hotel, []).value.amount - Outcome.of(hotel, [new RepairAction({ bedroom: "A", points: 3 })]).value.amount;
  const levelOne = hotelWith([damaged("A", 0, 3)], []);
  const levelTwo = levelOne.withBedroom(new (Object.getPrototypeOf(levelOne.bedroom("A")).constructor)({ ...levelOne.bedroom("A"), level: RoomLevel.of(2) }));
  const talented = new Hotel({ ...levelOne, research: new ResearchBonuses({ satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0, repairCost: 3 }) });

  assert.deepEqual([costOf(levelOne), costOf(levelTwo), costOf(talented)], [18, 27, 9]);
});

/** @spec repair.value */
test("a repair takes 2 min 30 per point, and leaves the bedroom clean and its staff member at work", () => {
  const hotel = hotelWith([damaged("A", 0, 3)], []);

  const repaired = new RepairAction({ bedroom: "A", points: 3 }).appliedTo(hotel);

  assert.equal(repairEndFor(hotel.bedroom("A"), hotel).hours, NOON + 7.5 / 60);
  assert.equal(repaired.bedroom("A").damage.points, 0);
  assert.equal(repaired.bedroom("A").hasStaff, true);
  assert.equal(repaired.idleStaff, 0);
});

/** @spec repair.value @spec repair.deferred-placement */
test("a damaged bedroom is repaired before the guest the plan places there, and that placement waits", () => {
  const hotel = hotelWith([damaged("A", 0, 3)], [alice()]);

  const best = searchBestPlan(hotel, NEVER_OUT_OF_TIME).best;

  assert.deepEqual(best.actions.map(action => action.describe()), ["repair A", "assign Alice A"]);
  assert.deepEqual([...deferredPlacementsOf(hotel, best.actions)].map(action => action.describe()), ["assign Alice A"]);
});

/** @spec repair.value */
test("a clean bedroom is never repaired", () => {
  const hotel = hotelWith([aBedroom("A", 0)], [alice()]);

  assert.equal(mayRepair(hotel.bedroom("A"), hotel), false);
  assert.ok(!planOf(hotel).some(action => action.startsWith("repair")));
});

/** @spec repair.value */
test("a damaged bedroom nobody will sleep in is not repaired: the future is out of scope", () => {
  assert.deepEqual(planOf(hotelWith([damaged("A", 0, 3)], [])), []);
});

/** @spec repair.value */
test("with a clean bedroom free, the guest goes there and nothing is repaired", () => {
  const plan = planOf(hotelWith([damaged("A", 0, 3), aBedroom("B", 4)], [alice()]));

  assert.ok(plan.includes("assign Alice B"), plan.join(", "));
  assert.ok(!plan.some(action => action.startsWith("repair")), plan.join(", "));
});

/** @spec repair.value */
test("a VIP loses two points per damage: the repair gives them back twice as many", () => {
  const pointsGivenBack = (guest: ReturnType<typeof aGuest>) => {
    const hotel = hotelWith([damaged("A", 0, 1)], [guest]);
    const placed = new AssignAction({ guest: guest.id, bedroom: "A" });
    const satisfactionOf = (outcome: Outcome) => outcome.satisfactions.get(guest.id)!.value;
    return satisfactionOf(Outcome.of(hotel, [new RepairAction({ bedroom: "A", points: 1 }), placed])) - satisfactionOf(Outcome.of(hotel, [placed]));
  };

  assert.deepEqual([pointsGivenBack(alice()), pointsGivenBack(alice({ isVip: true, bonus: 8 }))], [1, 2]);
});

/** @spec repair.before-midnight */
test("a repair must end before midnight: 3 points at 23:50 may start, 4 may not", () => {
  const at = 5000 * 24 + 23 + 50 / 60;
  const hotel = hotelWith([damaged("A", 0, 3), damaged("B", 4, 4)], [], 1, at);

  assert.equal(mayRepair(hotel.bedroom("A"), hotel), true);
  assert.equal(mayRepair(hotel.bedroom("B"), hotel), false);
});

/** @spec repair.idle-staff */
test("without an idle staff member, or with a guest or a staff member inside, a bedroom is not repaired", () => {
  const hotel = hotelWith([damaged("A", 0, 3), damaged("B", 4, 3).withGuest(alice({ stay: IN_FIVE_NIGHTS })), damaged("C", 8, 3).withStaff(true)], []);

  assert.equal(mayRepair(hotel.bedroom("A"), hotel.withIdleStaff(0)), false);
  assert.equal(mayRepair(hotel.bedroom("B"), hotel), false);
  assert.equal(mayRepair(hotel.bedroom("C"), hotel), false);
});

/** @spec repair.idle-staff @spec attend.best-expected */
test("one staff member goes where it brings most: the repair for a new guest rather than attentions", () => {
  const bob = aGuest("Bob", { bonus: 6, stay: IN_FIVE_NIGHTS });
  const hotel = hotelWith([damaged("A", 0, 3), aBedroom("B", 4, bob)], [alice()]);

  assert.deepEqual(planOf(hotel), ["repair A", "assign Alice A"]);
  assert.deepEqual(planOf(hotel.withIdleStaff(2)), ["repair A", "assign Alice A", "attend B"]);
});

/** @spec repair.deferred-placement */
test("a bedroom under repair takes nothing but a guest of the queue: no move, no equipment", () => {
  const hotel = hotelWith([damaged("A", 0, 2), aBedroom("B", 4, aGuest("Bob", { stay: IN_FIVE_NIGHTS }))], [alice()], 0);
  const repairing = hotel.withBedroom(hotel.bedroom("A").withRepairUntil(GameHour.of(NOON + 0.1)));

  assert.deepEqual(repairing.freeBedrooms(), []);
  assert.equal(repairing.bedroom("A").acceptsEquipmentAt("radiator", repairing.now), false);
  assert.deepEqual(planOf(repairing), ["assign Alice A"]);
  assert.equal(searchBestPlan(repairing, NEVER_OUT_OF_TIME).optimality, "proven");
});

/** @spec repair.value @spec departure.destruction-cost */
test("a bedroom repaired then destroyed at departure costs its 5 points, not 5 less its damage of today", () => {
  const zed = aGuest("Zed", { stay: Stay.waiting(5), isVip: true });
  const hotel = hotelWith([damaged("A", 0, 3)], [zed]);
  const placed = new AssignAction({ guest: "Zed", bedroom: "A" });

  const asItIs = Outcome.of(hotel, [placed]);
  const repaired = Outcome.of(hotel, [new RepairAction({ bedroom: "A", points: 3 }), placed]);

  assert.equal(repaired.satisfactions.get("Zed")!.value, 0);
  assert.deepEqual([asItIs.departureCosts.amount, repaired.departureCosts.amount], [12, 30]);
});

/** @spec repair.value @spec repair.idle-staff */
test("once the guests are placed, an idle staff member repairs an empty bedroom for the guest of the queue it helps most", () => {
  const hotel = hotelWith([damaged("A", 0, 3)], [aGuest("Bob", { stay: Stay.waiting(5) }), alice()]);

  const worked = withStaffWork(Outcome.of(hotel, []));

  assert.deepEqual(worked.actions.map(action => action.describe()), ["repair A", "assign Alice A"]);
});
