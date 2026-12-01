import { test } from "node:test";
import assert from "node:assert/strict";
import type { HotelSnapshot } from "../../../src/core/domain/hotel.ts";
import { isBetter, outcomeOf, type Outcome } from "../../../src/core/domain/objective.ts";
import type { Action } from "../../../src/core/domain/plan.ts";
import { acceptsGuest } from "../../../src/core/domain/rooms.ts";
import { searchBestPlan } from "../../../src/core/domain/search.ts";
import { randomSmallHotel, seededRandom } from "../../support/random-hotels.ts";

const HOTELS = 200;
const NEVER_OUT_OF_TIME = () => false;

/** Tries every placement, without any pruning: slow, obviously right. */
function bruteForceBest(hotel: HotelSnapshot): Outcome {
  const collects: Action[] = hotel.bedrooms
    .filter(bedroom => bedroom.forgottenItem)
    .map(bedroom => ({ kind: "collect" as const, bedroomId: bedroom.id }))
    .sort((first, second) => (first.bedroomId < second.bedroomId ? -1 : 1));
  const freeIds = hotel.bedrooms
    .filter(bedroom => acceptsGuest({ ...bedroom, forgottenItem: null }, hotel.now))
    .map(bedroom => bedroom.id);
  const guestIds = hotel.waitingGuests.map(guest => guest.id).sort();
  let best: Outcome | null = null;
  const tryAll = (index: number, placements: Action[], used: Set<string>) => {
    if (index === guestIds.length) {
      const candidate = outcomeOf(hotel, [...collects, ...placements]);
      if (!best || isBetter(candidate, best)) best = candidate;
      return;
    }
    tryAll(index + 1, placements, used);
    for (const bedroomId of freeIds.filter(id => !used.has(id))) {
      const placement: Action = { kind: "assign", guestId: guestIds[index]!, bedroomId };
      tryAll(index + 1, [...placements, placement], new Set([...used, bedroomId]));
    }
  };
  tryAll(0, [], new Set());
  return best!;
}

function eachRandomHotel(check: (hotel: HotelSnapshot, label: string) => void): void {
  const random = seededRandom(20261201);
  for (let index = 0; index < HOTELS; index++) check(randomSmallHotel(random), `random hotel #${index}`);
}

/** @spec search.exact-first */
test("on 200 small random hotels, the exact search finds the brute-force plan", () => {
  eachRandomHotel((hotel, label) => {
    const { best, guaranteedOptimal } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);
    const expected = bruteForceBest(hotel);

    assert.equal(guaranteedOptimal, true, label);
    assert.deepEqual(best.actions, expected.actions, label);
  });
});

/** @spec objective.never-worse */
test("on 200 small random hotels, the plan is never worth less than collecting only", () => {
  eachRandomHotel((hotel, label) => {
    const collectOnly = outcomeOf(hotel, hotel.bedrooms.filter(bedroom => bedroom.forgottenItem).map(bedroom => ({ kind: "collect", bedroomId: bedroom.id })));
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
  const withGuests: HotelSnapshot = { ...hotel, waitingGuests: randomSmallHotel(seededRandom(11)).waitingGuests.slice(0, 1).concat(hotel.waitingGuests) };

  const { guaranteedOptimal } = searchBestPlan(withGuests, () => true);

  assert.equal(guaranteedOptimal, false);
});
