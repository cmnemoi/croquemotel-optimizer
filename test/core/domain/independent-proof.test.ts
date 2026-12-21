import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { hasIndependentReceptions, independentProof } from "../../../src/core/domain/independent-proof.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { Damage } from "../../../src/core/domain/values/damage.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { HotelLevel } from "../../../src/core/domain/values/hotel-level.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

const NOON = 5000 * 24 + 12;

/** A level 3 hotel at noon, where the independent proof applies. */
function ordinary(hotel: Hotel, idleStaff: number): Hotel {
  return new Hotel({ ...hotel, level: HotelLevel.of(3), now: GameHour.of(NOON), idleStaff });
}

const proven = (hotel: Hotel) => {
  const { best, finished } = independentProof(hotel, SearchTime.UNLIMITED, { moveCap: 0 }, Outcome.of(hotel, []));
  assert.ok(finished);
  return best.actions.map(action => action.describe());
};

/** @spec search.whole-proof @spec repair.deferred-placement */
test("a free staff member repairs the wrecked bedroom first, and the guest of the queue enters at the end", () => {
  const wrecked = aBedroom("A", 0).withDamage(Damage.of(5));
  const hotel = ordinary(aHotel([wrecked], [aGuest("Alice", { stay: Stay.waiting(5) })]), 1);

  assert.ok(hasIndependentReceptions(hotel));
  assert.deepEqual(proven(hotel), ["repair A", "assign Alice A"]);
});

/** @spec search.whole-proof @spec attend.best-expected */
test("a free staff member attends to a lodged guest when nothing needs repairing", () => {
  // At 9, an attention that takes her to 10 pays 10 C€ more on each of her four nights.
  const lodged = aBedroom("A", 0, aGuest("Alice", { bonus: 6, stay: Stay.lodgedUntil(GameHour.of(NOON + 5 * 24 - 2)) }));
  const hotel = ordinary(aHotel([lodged], []), 1);

  assert.deepEqual(proven(hotel), ["attend A"]);
});
