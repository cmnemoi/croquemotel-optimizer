import { SearchTime } from "../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Outcome } from "../../src/core/domain/objective.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import { InMemoryHotelGateway } from "../drivers/unit/in-memory-gateway.ts";
import * as fc from "fast-check";
import { check, smallHotel } from "../support/hotel-arbitraries.ts";

/** @spec plan.ordered */
test("on 200 small random hotels, the game accepts every action of the plan, in order, and ends as predicted", async () => {
  await check(fc.asyncProperty(smallHotel, async hotel => {
    const { best } = searchBestPlan(hotel, SearchTime.UNLIMITED);
    const game = new InMemoryHotelGateway(hotel);

    for (const action of best.actions) await game.execute(action);

    const reached = Outcome.of(await game.snapshot(), []);
    assert.equal(reached.value.amount, best.value.amount);
  }), 200);
});
