import { SearchTime } from "../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Equipment } from "../../src/core/domain/equipment.ts";
import type { Hotel } from "../../src/core/domain/hotel.ts";
import { isUsable, type Item } from "../../src/core/domain/item.ts";
import { Outcome } from "../../src/core/domain/objective.ts";
import { EquipAction, UseAction, type Action, type StockAction } from "../../src/core/domain/plan.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import * as fc from "fast-check";
import { check, derived, sampled, smallHotel, stock } from "../support/hotel-arbitraries.ts";

const HOTELS = 200;
const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;
/** A small hotel with two to four items, of up to four kinds. */
const stockedHotel = fc.tuple(smallHotel, stock(2, 4, 3)).map(derived((hotel, inventory) => hotel.withInventory(inventory)));

/** Every set of installations and uses the stock allows on these placements: slow, obviously right. */
function bruteForceInstallations(hotel: Hotel, placements: readonly Action[]): Outcome {
  const placed = hotel.after(placements);
  const candidates: StockAction[] = [];
  for (const item of Object.keys(placed.inventory.copies) as Item[]) {
    for (const bedroom of placed.bedrooms) {
      candidates.push(isUsable(item) ? new UseAction({ item, bedroom: bedroom.id }) : new EquipAction({ equipment: item as Equipment, bedroom: bedroom.id }));
    }
  }
  let best = Outcome.of(hotel, placements);
  const tryFrom = (index: number, reached: Hotel, chosen: Action[]) => {
    if (index === candidates.length) {
      const candidate = Outcome.of(hotel, [...placements, ...chosen]);
      if (candidate.value.isGreaterThan(best.value)) best = candidate;
      return;
    }
    tryFrom(index + 1, reached, chosen);
    const action = candidates[index]!;
    const bedroom = reached.bedroom(action.bedroomId);
    const allowed =
      action instanceof EquipAction
        ? reached.inventory.has(action.equipment) && bedroom.acceptsEquipmentAt(action.equipment, reached.now)
        : action instanceof UseAction && reached.inventory.has(action.item) && bedroom.acceptsUseOf(action.item, reached.now);
    if (allowed) tryFrom(index + 1, action.appliedTo(reached), [...chosen, action]);
  };
  tryFrom(0, placed, []);
  return best;
}

/** The installations of the best plan, and those of the brute force on its placements. */
function installationsAgainstBruteForce(hotel: Hotel) {
  const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);
  const placements = best.actions.filter(action => action.kind !== "equip" && action.kind !== "use");
  return { found: best, expected: bruteForceInstallations(hotel, placements) };
}

/** @spec equip.local-search @spec equip.greedy @spec equip.cost */
test("on 200 small random hotels with a few items, the installations are never worth more than those of the brute force on the same placements", async () => {
  await check(fc.property(stockedHotel, hotel => {
    const { found, expected } = installationsAgainstBruteForce(hotel);
    assert.ok(!found.value.isGreaterThan(expected.value), `${found.value.amount} above the brute force ${expected.value.amount}`);
  }), HOTELS);
});

/** @spec equip.local-search @spec equip.greedy @spec equip.cost */
test("on 200 small random hotels with a few items, the installations are worth those of the brute force on all of them but one at most", async () => {
  const matches = (await sampled(stockedHotel, HOTELS)).filter(hotel => {
    const { found, expected } = installationsAgainstBruteForce(hotel);
    return found.value.isSameAs(expected.value);
  }).length;
  assert.ok(matches >= HOTELS - 1, `${matches} hotels out of ${HOTELS} as good as the brute force`);
});

/** @spec equip.local-search @spec search.deterministic */
test("the same stocked hotel always gets the same installations", async () => {
  await check(fc.property(stockedHotel, hotel => {
    assert.deepEqual(searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions, searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions);
  }), 50);
});
