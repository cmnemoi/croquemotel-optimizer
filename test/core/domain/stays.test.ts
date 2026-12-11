import assert from "node:assert/strict";
import { test } from "node:test";
import type { Hotel } from "../../../src/core/domain/hotel.ts";
import { AssignAction, EquipAction, UseAction, type Action } from "../../../src/core/domain/plan.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { StaysEvaluation } from "../../../src/core/domain/stays.ts";
import { randomBusyHotel, seededRandom } from "../../support/random-hotels.ts";
import { referenceForecast } from "../../support/reference-stays.ts";

/** Any action the game would accept on this hotel. */
function someAction(hotel: Hotel, random: () => number): Action | null {
  const pick = <Item>(items: readonly Item[]): Item | undefined => items[Math.floor(random() * items.length)];
  const candidates: Action[] = [];
  const guest = pick(hotel.waitingGuests);
  const free = pick(hotel.freeBedrooms());
  if (guest && free) candidates.push(new AssignAction({ guest: guest.id, bedroom: free.id }));
  const occupied = pick(hotel.occupiedBedrooms());
  const equipment = pick(hotel.inventory.equipment());
  if (occupied && equipment && occupied.acceptsEquipmentAt(equipment, hotel.now)) {
    candidates.push(new EquipAction({ equipment, bedroom: occupied.id }));
  }
  const item = pick(hotel.inventory.usableItems());
  const target = pick(hotel.bedrooms);
  if (item && target?.acceptsUseOf(item, hotel.now)) candidates.push(new UseAction({ item, bedroom: target.id }));
  return pick(candidates) ?? null;
}

/** @spec objective.known-consequences @spec stay.night-items-before-payment @spec hysteria.cascade */
test("on 300 busy random hotels, the evaluation kept action after action agrees with the whole night-by-night simulation", () => {
  const random = seededRandom(8);
  for (let sample = 0; sample < 300; sample++) {
    let hotel = randomBusyHotel(random);
    let evaluation = StaysEvaluation.of(hotel);
    assert.deepEqual(evaluation.forecast, referenceForecast(hotel), `sample ${sample}, before any action`);
    for (let step = 0; step < 6; step++) {
      const action = someAction(hotel, random);
      if (!action) break;
      hotel = action.appliedTo(hotel);
      evaluation = evaluation.after(hotel);
      assert.deepEqual(evaluation.forecast, referenceForecast(hotel), `sample ${sample}, after ${action.describe()}`);
    }
  }
});

/** @spec objective.net-value @spec equip.cost @spec item.repair-kit @spec departure.destruction-cost */
test("on 300 busy random hotels, an outcome extended action after action is worth what the same actions are worth at once", () => {
  const random = seededRandom(13);
  for (let sample = 0; sample < 300; sample++) {
    const start = randomBusyHotel(random);
    let outcome = Outcome.of(start, []);
    for (let step = 0; step < 6; step++) {
      const action = someAction(outcome.reached, random);
      if (!action) break;
      outcome = outcome.then(action);
      const atOnce = Outcome.of(start, outcome.actions);
      const where = `sample ${sample}, after ${outcome.actions.map(done => done.describe()).join(", ")}`;
      assert.ok(outcome.value.isSameAs(atOnce.value), `${where}: value ${outcome.value.amount} ≠ ${atOnce.value.amount}`);
      assert.ok(outcome.revenue.isSameAs(atOnce.revenue), `${where}: revenue`);
      assert.ok(outcome.departureCosts.isSameAs(atOnce.departureCosts), `${where}: departure costs`);
      assert.equal(outcome.guestsAtTen, atOnce.guestsAtTen, `${where}: guests at 10`);
    }
  }
});
