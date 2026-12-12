import { SearchTime } from "../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Hotel } from "../../src/core/domain/hotel.ts";
import { Outcome } from "../../src/core/domain/objective.ts";
import { CollectAction, deferredPlacementsOf, RepairAction, type Action } from "../../src/core/domain/plan.ts";
import { mayRepair } from "../../src/core/domain/repair.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { InMemoryHotelGateway } from "../drivers/unit/in-memory-gateway.ts";
import { randomSmallHotel, seededRandom } from "../support/random-hotels.ts";

const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;

/** A small random hotel whose empty bedrooms are often damaged, with one or two staff members in the hall. */
function damagedHotel(random: () => number): Hotel {
  let hotel = randomSmallHotel(random);
  for (const bedroom of hotel.bedrooms) {
    if (!bedroom.guest && !bedroom.hasStaff && random() < 0.6) hotel = hotel.withBedroom(bedroom.withDamage(Damage.of(1 + Math.floor(random() * 4))));
  }
  return hotel.withIdleStaff(1 + Math.floor(random() * 2));
}

/**
 * The best plan over every set of bedrooms to repair: each set made clean
 * and paid, the placements searched, then kept only if every repaired
 * bedroom takes a guest of the queue and nothing else, as the game allows.
 */
function bruteForce(hotel: Hotel): number {
  const start = hotel.after(hotel.bedroomsWithForgottenItems().map(bedroom => new CollectAction(bedroom.id)));
  const repairable = start.bedrooms.filter(bedroom => mayRepair(bedroom, start)).map(bedroom => bedroom.id);
  let best = Outcome.of(hotel, []).value.amount;
  const trySets = (index: number, chosen: string[]): void => {
    if (chosen.length > hotel.idleStaff) return;
    if (index < repairable.length) {
      trySets(index + 1, chosen);
      trySets(index + 1, [...chosen, repairable[index]!]);
      return;
    }
    const clean = chosen.reduce((cleaning, id) => cleaning.withBedroom(cleaning.bedroom(id).withDamage(Damage.of(0))), hotel.withIdleStaff(hotel.idleStaff - chosen.length));
    const actions = searchBestPlan(clean, NEVER_OUT_OF_TIME).best.actions;
    const onlyAGuest = chosen.every(id => {
      const there = actions.filter(action => "bedroomId" in action && action.bedroomId === id);
      return there.length === 1 && there[0]!.kind === "assign";
    });
    if (!onlyAGuest) return;
    const real: Action[] = actions.flatMap(action =>
      action.kind === "assign" && chosen.includes(action.bedroomId) ? [new RepairAction({ bedroom: action.bedroomId, points: hotel.bedroom(action.bedroomId).damage.points }), action] : [action],
    );
    best = Math.max(best, Outcome.of(hotel, real).value.amount);
  };
  trySets(0, []);
  return best;
}

/** @spec repair.value @spec repair.idle-staff @spec repair.deferred-placement */
test("on 100 small damaged hotels, the plan is worth the best set of repairs tried one by one", () => {
  const random = seededRandom(20261212);
  let repairing = 0;
  for (let index = 0; index < 100; index++) {
    const hotel = damagedHotel(random);
    const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);
    if (best.actions.some(action => action instanceof RepairAction)) repairing++;

    assert.ok(best.value.amount >= bruteForce(hotel) - 1e-9, `damaged hotel #${index}: ${best.actions.map(action => action.describe()).join(", ")}`);
  }
  assert.ok(repairing >= 10, `${repairing} plans repair something`);
});

/** @spec plan.ordered @spec apply.deferred @spec repair.deferred-placement */
test("on 200 small damaged hotels, the game accepts every action sent, and the deferred guests are still waiting", async () => {
  const random = seededRandom(31337);
  for (let index = 0; index < 200; index++) {
    const hotel = damagedHotel(random);
    const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);
    const deferred = deferredPlacementsOf(hotel, best.actions);
    const game = new InMemoryHotelGateway(hotel);

    for (const action of best.actions.filter(action => !deferred.has(action))) await game.execute(action);

    const reached = await game.snapshot();
    for (const placement of deferred) assert.ok(reached.waitingGuests.some(guest => guest.id === (placement as { guestId: string }).guestId), `damaged hotel #${index}`);
  }
});

