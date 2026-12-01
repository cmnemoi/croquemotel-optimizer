import { test } from "node:test";
import assert from "node:assert/strict";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { AssignAction } from "../../../src/core/domain/plan.ts";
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
