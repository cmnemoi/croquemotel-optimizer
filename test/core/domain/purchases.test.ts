import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { withPurchases } from "../../../src/core/domain/purchases.ts";
import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { randomSmallHotel, seededRandom } from "../../support/random-hotels.ts";

/** @spec purchase.out-of-time */
test("with no time left, nothing is bought and the plan says so", () => {
  const hotel = new Hotel({ ...randomSmallHotel(seededRandom(1)), tokens: 50 });
  const proposed = Outcome.of(hotel, []);

  const purchased = withPurchases(hotel, proposed, SearchTime.SPENT, { moveCap: 0 });

  assert.equal(purchased.best, proposed);
  assert.equal(purchased.triedEveryCandidate, false);
});
