import { SearchTime } from "../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Outcome } from "../../src/core/domain/objective.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import { InMemoryHotelGateway } from "../drivers/unit/in-memory-gateway.ts";
import { randomSmallHotel, seededRandom } from "../support/random-hotels.ts";

/** @spec plan.ordered */
test("on 200 small random hotels, the game accepts every action of the plan, in order, and ends as predicted", async () => {
  const random = seededRandom(424242);
  for (let index = 0; index < 200; index++) {
    const hotel = randomSmallHotel(random);
    const { best } = searchBestPlan(hotel, SearchTime.UNLIMITED);
    const game = new InMemoryHotelGateway(hotel);

    for (const action of best.actions) await game.execute(action);

    const reached = Outcome.of(await game.snapshot(), []);
    assert.equal(reached.value.amount, best.value.amount, `random hotel #${index}`);
  }
});
