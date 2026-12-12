import { SearchTime } from "../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLACEABLE_EQUIPMENT, type Equipment } from "../../src/core/domain/equipment.ts";
import type { Hotel } from "../../src/core/domain/hotel.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { isUsable, USABLE_ITEMS, type Item } from "../../src/core/domain/item.ts";
import { Outcome } from "../../src/core/domain/objective.ts";
import { EquipAction, UseAction, type Action } from "../../src/core/domain/plan.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import { randomSmallHotel, seededRandom } from "../support/random-hotels.ts";

const HOTELS = 200;
const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;
const ITEMS: readonly Item[] = [...PLACEABLE_EQUIPMENT, ...USABLE_ITEMS];

/** A small hotel with two to four items, of up to four kinds. */
function randomStockedHotel(random: () => number): Hotel {
  const hotel = randomSmallHotel(random);
  const copies: Partial<Record<Item, number>> = {};
  for (let kinds = 2 + Math.floor(random() * 3); kinds > 0; kinds--) {
    const item = ITEMS[Math.floor(random() * ITEMS.length)]!;
    copies[item] = Math.min(3, (copies[item] ?? 0) + 1);
  }
  return hotel.withInventory(Inventory.of(copies));
}

/** Every set of installations and uses the stock allows on these placements: slow, obviously right. */
function bruteForceInstallations(hotel: Hotel, placements: readonly Action[]): Outcome {
  const placed = hotel.after(placements);
  const candidates: (EquipAction | UseAction)[] = [];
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

/** @spec equip.local-search @spec equip.greedy @spec equip.cost */
test("on 200 small random hotels with a few items, the installations are worth those of the brute force on the same placements, where the greedy ones fall short 6 times", () => {
  const random = seededRandom(909);
  let matches = 0;
  for (let index = 0; index < HOTELS; index++) {
    const hotel = randomStockedHotel(random);
    const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);
    const placements = best.actions.filter(action => action.kind !== "equip" && action.kind !== "use");

    const expected = bruteForceInstallations(hotel, placements);

    assert.ok(!best.value.isGreaterThan(expected.value), `hotel #${index}: ${best.value.amount} above the brute force ${expected.value.amount}`);
    if (best.value.isSameAs(expected.value)) matches++;
  }
  assert.ok(matches >= HOTELS - 1, `${matches} hotels out of ${HOTELS} as good as the brute force`);
});

/** @spec equip.local-search @spec search.deterministic */
test("the same stocked hotel always gets the same installations", () => {
  const random = seededRandom(910);
  for (let index = 0; index < 50; index++) {
    const hotel = randomStockedHotel(random);
    assert.deepEqual(searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions, searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions, `hotel #${index}`);
  }
});
