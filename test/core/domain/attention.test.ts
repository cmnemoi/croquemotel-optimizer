import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { attentionChance, attentionCost, attentionEndFor, mayAttend } from "../../../src/core/domain/attention.ts";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { AttendAction } from "../../../src/core/domain/plan.ts";
import { ResearchBonuses } from "../../../src/core/domain/research.ts";
import { searchBestPlan } from "../../../src/core/domain/search.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

const NOON = 5000 * 24 + 12;
const TOMORROW_AT_TEN = Stay.lodgedUntil(GameHour.of(5001 * 24 + 10));
const IN_FIVE_NIGHTS = Stay.lodgedUntil(GameHour.of(5005 * 24 + 10));
const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;

function hotelWith(guests: { id: string; bonus?: number; family?: "witch" | "deafFish" | "bomb"; stay?: Stay }[], idleStaff = 1, at = NOON): Hotel {
  const bedrooms = guests.map((guest, index) => aBedroom(`R${index}`, index * 2, aGuest(guest.id, { bonus: guest.bonus ?? 0, family: guest.family ?? "witch", stay: guest.stay ?? TOMORROW_AT_TEN })));
  const hotel = aHotel(bedrooms);
  return new Hotel({ ...hotel, now: GameHour.of(at), idleStaff });
}

function withBonus(hotel: Hotel, bedroomId: string): Hotel {
  const bedroom = hotel.bedroom(bedroomId);
  return hotel.withBedroom(bedroom.withGuest(bedroom.guest!.withExtraBonus(1)));
}

const NO_TALENTS = new ResearchBonuses({ satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 });
const EVERY_TALENT = new ResearchBonuses({ satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0, attendCost: 3, attendChance: 3, attendDuration: 3 });

/** @spec attend.expected-value */
test("attentions ending before midnight are worth 40 % of the +1 on every payment, less their 10 C€", () => {
  const hotel = hotelWith([{ id: "Ann" }]);
  const without = Outcome.of(hotel, []).value.amount;
  const withPoint = Outcome.of(withBonus(hotel, "R0"), []).value.amount;

  const attended = Outcome.of(hotel, [new AttendAction("R0")]).value.amount;

  assert.ok(Math.abs(attended - (0.6 * without + 0.4 * withPoint - 10)) < 1e-9, `${attended}`);
});

/** @spec attend.expected-value */
test("attentions ending after midnight miss that midnight's payment, not the departure's", () => {
  const atNoon = hotelWith([{ id: "Ann" }]);
  const atTenPm = hotelWith([{ id: "Ann" }], 1, NOON + 10);
  const gainOf = (hotel: Hotel) => Outcome.of(hotel, [new AttendAction("R0")]).value.amount - Outcome.of(hotel, []).value.amount;

  assert.ok(gainOf(atTenPm) < gainOf(atNoon), `${gainOf(atTenPm)} after midnight, ${gainOf(atNoon)} before`);
  assert.ok(gainOf(atTenPm) > -10, "the departure payment still gets the +1");
});

/** @spec attend.expected-value */
test("attentions last 4 hours, 7 for a Deaf Fish, half as long with the highest talent", () => {
  const hotel = hotelWith([{ id: "Ann" }, { id: "Fin", family: "deafFish" }]);
  const quick = new Hotel({ ...hotel, research: EVERY_TALENT });

  assert.equal(attentionEndFor(hotel.bedroom("R0").guest!, hotel).hours, NOON + 4);
  assert.equal(attentionEndFor(hotel.bedroom("R1").guest!, hotel).hours, NOON + 7);
  assert.equal(attentionEndFor(quick.bedroom("R0").guest!, quick).hours, NOON + 2);
});

/** @spec attend.expected-value */
test("attentions succeed 40 % of the time for 10 C€, 70 % for 4 C€ with the highest talents", () => {
  assert.equal(attentionChance(NO_TALENTS), 0.4);
  assert.equal(attentionCost(NO_TALENTS).amount, 10);
  assert.ok(Math.abs(attentionChance(EVERY_TALENT) - 0.7) < 1e-9);
  assert.equal(attentionCost(EVERY_TALENT).amount, 4);
});

/** @spec attend.too-late */
test("a guest who leaves before the attentions end gets none", () => {
  const hotel = hotelWith([{ id: "Ann", stay: Stay.lodgedUntil(GameHour.of(NOON + 3)) }, { id: "Bob", stay: Stay.lodgedUntil(GameHour.of(NOON + 4)) }]);

  assert.equal(mayAttend(hotel.bedroom("R0"), hotel), false);
  assert.equal(mayAttend(hotel.bedroom("R1"), hotel), false);
});

/** @spec attend.idle-staff */
test("no staff in the hall, or a bedroom that already has staff, gets no attentions", () => {
  const hotel = hotelWith([{ id: "Ann" }, { id: "Bob" }], 0);
  const free = hotelWith([{ id: "Ann" }]);
  const staffed = free.withBedroom(free.bedroom("R0").withStaff(true));

  assert.equal(mayAttend(hotel.bedroom("R0"), hotel), false);
  assert.equal(mayAttend(free.bedroom("R0"), free), true);
  assert.equal(mayAttend(staffed.bedroom("R0"), staffed), false);
});

/** @spec attend.ongoing */
test("attentions already under way count on average, with no new cost", () => {
  const hotel = hotelWith([{ id: "Ann" }]);
  const bedroom = hotel.bedroom("R0");
  const underWay = hotel.withBedroom(bedroom.withGuest(bedroom.guest!.withAttentionUntil(GameHour.of(NOON + 2))).withStaff(true));
  const without = Outcome.of(hotel, []).value.amount;
  const withPoint = Outcome.of(withBonus(hotel, "R0"), []).value.amount;

  assert.ok(Math.abs(Outcome.of(underWay, []).value.amount - (0.6 * without + 0.4 * withPoint)) < 1e-9);
});

/** @spec attend.best-expected */
test("with one staff member for two guests, the plan sends them where the attentions bring most, last", () => {
  const hotel = hotelWith([{ id: "Ann", bonus: 3, stay: IN_FIVE_NIGHTS }, { id: "Bob", bonus: 6, stay: IN_FIVE_NIGHTS }]);
  const gainIn = (bedroomId: string) => Outcome.of(hotel, [new AttendAction(bedroomId)]).value.amount - Outcome.of(hotel, []).value.amount;

  const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

  assert.ok(gainIn("R1") > gainIn("R0") && gainIn("R0") > 0, `${gainIn("R0")} for Ann, ${gainIn("R1")} for Bob`);
  assert.deepEqual(best.actions.map(action => action.describe()), ["attend R1"]);
  assert.equal(optimality, "proven");
});

/** @spec attend.best-expected */
test("a guest at 10, or one leaving tomorrow, gets no attentions: the +1 does not make up for their cost", () => {
  for (const guest of [{ id: "Ann", bonus: 10, stay: IN_FIVE_NIGHTS }, { id: "Bob", bonus: 6 }]) {
    const { best } = searchBestPlan(hotelWith([guest]), NEVER_OUT_OF_TIME);

    assert.deepEqual(best.actions, [], guest.id);
  }
});

/** @spec attend.best-expected @spec plan.ordered */
test("attentions come last in the plan, after the guests are placed", () => {
  const lodged = hotelWith([{ id: "Bob", bonus: 6, stay: IN_FIVE_NIGHTS }]);
  const hotel = new Hotel({ ...lodged, bedrooms: [...lodged.bedrooms, aBedroom("R9", 9)], waitingGuests: [aGuest("Carl", { stay: Stay.waiting(1) })] });

  const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

  assert.deepEqual(best.actions.map(action => action.describe()), ["assign Carl R9", "attend R0"]);
});

/** @spec departure.bomb @spec attend.expected-value */
test("attentions that bring a Bomb from 9 to 10 make it blow up at midnight: they cost more than they are paid", () => {
  const hotel = hotelWith([{ id: "Bea", family: "bomb", bonus: 6, stay: IN_FIVE_NIGHTS }]);
  const unattended = Outcome.of(hotel, []);

  const attended = Outcome.of(hotel, [new AttendAction("R0")]);

  assert.equal(unattended.satisfactions.get("Bea")!.value, 9);
  assert.ok(attended.value.amount < unattended.value.amount - attentionCost(NO_TALENTS).amount, `${attended.value.amount} attended, ${unattended.value.amount} left alone`);
});
