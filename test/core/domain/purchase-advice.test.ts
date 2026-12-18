import { test } from "node:test";
import assert from "node:assert/strict";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { bestPurchase } from "../../../src/core/domain/purchase-advice.ts";
import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { randomSmallHotel, seededRandom } from "../../support/random-hotels.ts";

/** @spec purchase.out-of-time */
test("with no time left, no item is tried and the advice says so", () => {
  const hotel = randomSmallHotel(seededRandom(1));

  const advice = bestPurchase(hotel, Outcome.of(hotel, []), SearchTime.SPENT);

  assert.deepEqual(advice, { suggestion: null, triedEveryItem: false });
});
