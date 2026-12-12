import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { HotelLevel } from "../../../src/core/domain/values/hotel-level.ts";
import { AssignAction, EquipAction } from "../../../src/core/domain/plan.ts";
import { Effects } from "../../../src/core/domain/values/effects.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

/** @spec objective.ranking */
test("at equal value, the outcome with more guests at 10 is better", () => {
  const oneDelighted = aHotel([aBedroom("A", 0, aGuest("Ann", { bonus: 7 }))]);
  const twoContent = aHotel([aBedroom("A", 0, aGuest("Ben", { bonus: 5 })), aBedroom("C", 2, aGuest("Cat", { bonus: 2 }))]);
  const delighted = Outcome.of(oneDelighted, []);
  const content = Outcome.of(twoContent, []);

  assert.ok(delighted.value.isSameAs(content.value), "both hotels are worth the same");
  assert.equal(delighted.isBetterThan(content), true);
  assert.equal(content.isBetterThan(delighted), false);
});

/** @spec objective.ranking */
test("at equal value and equal guests at 10, fewer actions is better", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob", { troubles: 3 })]);
  const doNothing = Outcome.of(hotel, []);
  const placeForNothing = Outcome.of(hotel, [new AssignAction({ guest: "Bob", bedroom: "A" })]);

  assert.equal(doNothing.isBetterThan(placeForNothing), true);
  assert.equal(placeForNothing.isBetterThan(doNothing), false);
});

/** @spec objective.ranking */
test("an outcome is never better than itself", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob")]);
  const outcome = Outcome.of(hotel, [new AssignAction({ guest: "Bob", bedroom: "A" })]);

  assert.equal(outcome.isBetterThan(outcome), false);
});

/** @spec item.cupboard @spec item.expected-drop */
test("a Labyrinthine Wardrobe adds 30 points of chance of a forgotten item, at the average value of an item", () => {
  const withWardrobe = new Hotel({ ...aHotel([aBedroom("A", 0, aGuest("Ann"), ["cupboard"])]), level: HotelLevel.of(2) });
  const without = new Hotel({ ...aHotel([aBedroom("A", 0, aGuest("Ann"))]), level: HotelLevel.of(2) });

  const gain = Outcome.of(withWardrobe, []).value.minus(Outcome.of(without, []).value);

  assert.ok(gain.isSameAs(withWardrobe.valuation.expectedForgottenItem().times(0.3)));
});

/** @spec item.cupboard */
test("a beginner with at most 4 items always gets one on departure: the Wardrobe adds nothing", () => {
  const beginner = aHotel([aBedroom("A", 0, aGuest("Ann"), ["cupboard"])], [], Inventory.of({ radiator: 1 }, 3));
  const without = aHotel([aBedroom("A", 0, aGuest("Ann"))], [], Inventory.of({ radiator: 1 }, 3));

  assert.ok(Outcome.of(beginner, []).value.isSameAs(Outcome.of(without, []).value));
});

/** @spec equip.local-search @spec equip.cost */
test("an outcome rearranged by hand to other installations is worth what those installations are worth once played", () => {
  const hotel = aHotel([aBedroom("A", 0, aGuest("Ann", { likes: Effects.of("heat", "humidity"), troubles: 2 }))], [], Inventory.of({ radiator: 1, humidifier: 1 }));
  const radiatorOnly = Outcome.of(hotel, [new EquipAction({ equipment: "radiator", bedroom: "A" })]);
  const both = [new EquipAction({ equipment: "humidifier", bedroom: "A" }), new EquipAction({ equipment: "radiator", bedroom: "A" })];

  const rearranged = radiatorOnly.rearrangedTo(hotel.after(both), both);

  assert.equal(rearranged.value.amount, Outcome.of(hotel, both).value.amount);
  assert.deepEqual(rearranged.actions, both);
});
