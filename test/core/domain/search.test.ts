import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { AssignAction, CollectAction, type Action } from "../../../src/core/domain/plan.ts";
import { searchBestPlan } from "../../../src/core/domain/search.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";
import { randomSmallHotel, seededRandom } from "../../support/random-hotels.ts";

const HOTELS = 200;
const NEVER_OUT_OF_TIME = () => false;

/** Tries every placement, without any pruning: slow, obviously right. */
function bruteForceBest(hotel: Hotel): Outcome {
  const collects: Action[] = hotel.bedrooms
    .filter(bedroom => bedroom.forgottenItem)
    .map(bedroom => new CollectAction(bedroom.id))
    .sort((first, second) => (first.bedroomId < second.bedroomId ? -1 : 1));
  const freeIds = hotel.bedrooms
    .filter(bedroom => bedroom.withoutForgottenItem().acceptsGuestAt(hotel.now))
    .map(bedroom => bedroom.id);
  const guestIds = hotel.waitingGuests.map(guest => guest.id).sort();
  let best: Outcome | null = null;
  const tryAll = (index: number, placements: Action[], used: Set<string>) => {
    if (index === guestIds.length) {
      const candidate = Outcome.of(hotel, [...collects, ...placements]);
      if (!best || candidate.isBetterThan(best)) best = candidate;
      return;
    }
    tryAll(index + 1, placements, used);
    for (const bedroomId of freeIds.filter(id => !used.has(id))) {
      const placement = new AssignAction({ guest: guestIds[index]!, bedroom: bedroomId });
      tryAll(index + 1, [...placements, placement], new Set([...used, bedroomId]));
    }
  };
  tryAll(0, [], new Set());
  return best!;
}

function eachRandomHotel(check: (hotel: Hotel, label: string) => void): void {
  const random = seededRandom(20261201);
  for (let index = 0; index < HOTELS; index++) check(randomSmallHotel(random), `random hotel #${index}`);
}

/** @spec search.exact-first */
test("on 200 small random hotels, the exact search finds the brute-force plan", () => {
  eachRandomHotel((hotel, label) => {
    const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);
    const expected = bruteForceBest(hotel);

    assert.equal(optimality, "proven", label);
    assert.deepEqual(best.actions, expected.actions, label);
  });
});

/** @spec objective.never-worse */
test("on 200 small random hotels, the plan is never worth less than collecting only", () => {
  eachRandomHotel((hotel, label) => {
    const collectOnly = Outcome.of(hotel, hotel.bedrooms.filter(bedroom => bedroom.forgottenItem).map(bedroom => new CollectAction(bedroom.id)));
    const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

    assert.ok(best.value.amount >= collectOnly.value.amount, label);
  });
});

/** @spec search.deterministic */
test("the same hotel always gives the same plan", () => {
  eachRandomHotel((hotel, label) => {
    assert.deepEqual(searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions, searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions, label);
  });
});

/** @spec search.exact-first */
test("a search that runs out of time keeps a plan but does not claim it is optimal", () => {
  const hotel = randomSmallHotel(seededRandom(7));
  const withGuests = hotel.withWaitingGuest(randomSmallHotel(seededRandom(11)).waitingGuests[0]!);

  const { optimality } = searchBestPlan(withGuests, () => true);

  assert.equal(optimality, "out-of-time");
});

/** @spec search.exact-first */
test("a search that runs out of time at once still places an obvious guest", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob")]);

  const { best, optimality } = searchBestPlan(hotel, () => true);

  assert.equal(optimality, "out-of-time");
  assert.deepEqual(best.actions.map(action => action.describe()), ["assign Bob A"]);
});

/** @spec search.equipment-not-guaranteed */
test("with equipment in stock and time to spare, only the placements are proven optimal", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob")], Inventory.of({ radiator: 1 }));

  const { optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

  assert.equal(optimality, "placements-only");
});

/** @spec search.exact-first @spec search.equipment-not-guaranteed */
test("with equipment in stock, a search that runs out of time says so", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob")], Inventory.of({ radiator: 1 }));

  const { optimality } = searchBestPlan(hotel, () => true);

  assert.equal(optimality, "out-of-time");
});
