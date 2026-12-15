import { SearchTime } from "../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mayAttend } from "../../src/core/domain/attention.ts";
import { PLACEABLE_EQUIPMENT, type Equipment } from "../../src/core/domain/equipment.ts";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Guest } from "../../src/core/domain/guest.ts";
import { ItemValuation } from "../../src/core/domain/item.ts";
import { HotelLevel } from "../../src/core/domain/values/hotel-level.ts";
import { Money } from "../../src/core/domain/values/money.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { isUsable, USABLE_ITEMS, type Item } from "../../src/core/domain/item.ts";
import { Outcome } from "../../src/core/domain/objective.ts";
import { AssignAction, AttendAction, CollectAction, EquipAction, RepairAction, UseAction, type Action } from "../../src/core/domain/plan.ts";
import { mayRepair } from "../../src/core/domain/repair.ts";
import { provenBest } from "../../src/core/domain/proof.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { randomSmallHotel, seededRandom } from "../support/random-hotels.ts";

const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;
const NO_MOVES = { moveCap: 0 };
const ITEMS: readonly Item[] = [...PLACEABLE_EQUIPMENT, ...USABLE_ITEMS];

/** A small hotel with one to three items, a staff member in the hall now and then, and some damaged bedrooms. */
function stockedHotel(random: () => number): Hotel {
  let hotel = randomSmallHotel(random);
  const copies: Partial<Record<Item, number>> = {};
  for (let kinds = 1 + Math.floor(random() * 3); kinds > 0; kinds--) {
    const item = ITEMS[Math.floor(random() * ITEMS.length)]!;
    copies[item] = Math.min(2, (copies[item] ?? 0) + 1);
  }
  for (const bedroom of hotel.bedrooms) {
    if (!bedroom.hasStaff && random() < 0.3) hotel = hotel.withBedroom(bedroom.withDamage(Damage.of(1 + Math.floor(random() * 3))));
  }
  return hotel.withInventory(Inventory.of(copies)).withIdleStaff(random() < 0.5 ? 1 : 0);
}

/**
 * Every plan without moves, worked out whole each time: each set of repairs,
 * each placement of the waiting guests, each item of the stock in each
 * bedroom, whether it can change anything or not, each set of attentions.
 * Slow, obviously right.
 */
function bruteForce(hotel: Hotel): Outcome {
  const collects: Action[] = hotel.bedroomsWithForgottenItems().map(bedroom => new CollectAction(bedroom.id));
  const start = hotel.after(collects);
  let best = Outcome.of(hotel, collects);
  const keep = (actions: Action[]) => {
    const candidate = Outcome.of(hotel, actions);
    if (candidate.isBetterThan(best)) best = candidate;
  };
  const attentions = (reached: Hotel, actions: Action[], from: number) => {
    keep(actions);
    const rooms = reached.occupiedBedrooms();
    for (let index = from; index < rooms.length; index++) {
      if (!mayAttend(reached.bedroom(rooms[index]!.id), reached)) continue;
      const action = new AttendAction(rooms[index]!.id);
      attentions(action.appliedTo(reached), [...actions, action], index + 1);
    }
  };
  const installations = (reached: Hotel, actions: Action[]) => {
    const candidates: Action[] = [];
    for (const item of Object.keys(reached.inventory.copies) as Item[]) {
      for (const bedroom of reached.bedrooms) {
        candidates.push(isUsable(item) ? new UseAction({ item, bedroom: bedroom.id }) : new EquipAction({ equipment: item as Equipment, bedroom: bedroom.id }));
      }
    }
    const tryFrom = (index: number, current: Hotel, chosen: Action[]) => {
      if (index === candidates.length) return attentions(current, chosen, 0);
      tryFrom(index + 1, current, chosen);
      const action = candidates[index]!;
      const bedroom = current.bedroom(action.bedroomId);
      const allowed =
        action instanceof EquipAction
          ? current.inventory.has(action.equipment) && bedroom.guest !== null && bedroom.acceptsEquipmentAt(action.equipment, current.now)
          : action instanceof UseAction && current.inventory.has(action.item) && bedroom.acceptsUseOf(action.item, current.now);
      if (allowed) tryFrom(index + 1, action.appliedTo(current), [...chosen, action]);
    };
    tryFrom(0, reached, actions);
  };
  const placements = (reached: Hotel, actions: Action[], guestIndex: number) => {
    const guests = start.waitingGuests;
    if (guestIndex === guests.length) return installations(reached, actions);
    placements(reached, actions, guestIndex + 1);
    for (const bedroom of reached.bedrooms.filter(candidate => candidate.acceptsGuestAt(reached.now) || candidate.awaitsGuestAfterRepair())) {
      const action = new AssignAction({ guest: guests[guestIndex]!.id, bedroom: bedroom.id });
      placements(action.appliedTo(reached), [...actions, action], guestIndex + 1);
    }
  };
  const repairs = start.waitingGuests.length === 0 ? [] : start.bedrooms.filter(bedroom => mayRepair(bedroom, start));
  const repairSets = (index: number, reached: Hotel, actions: Action[]) => {
    if (index === repairs.length) return placements(reached, actions, 0);
    repairSets(index + 1, reached, actions);
    if (!mayRepair(reached.bedroom(repairs[index]!.id), reached)) return;
    const action = new RepairAction({ bedroom: repairs[index]!.id, points: repairs[index]!.damage.points });
    repairSets(index + 1, action.appliedTo(reached), [...actions, action]);
  };
  repairSets(0, start, collects);
  return best;
}

/** @spec search.whole-proof @spec search.exact-first */
test("on 100 small hotels with items and staff, the plan proven optimal is worth the brute force, which never does better", () => {
  const random = seededRandom(5734);
  let proven = 0;
  for (let index = 0; index < 100; index++) {
    const hotel = stockedHotel(random);
    const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    const brute = bruteForce(hotel);

    const proof = provenBest(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    assert.ok(proof.finished);
    assert.ok(proof.best.value.isSameAs(brute.value), `hotel #${index}: the proof alone misses the brute force's ${brute.value.amount}`);
    assert.ok(!brute.value.isGreaterThan(best.value), `hotel #${index}: brute force ${brute.value.amount} above ${best.value.amount} (${optimality})`);
    if (optimality === "proven") {
      proven++;
      assert.ok(best.value.isSameAs(brute.value), `hotel #${index}: proven ${best.value.amount}, brute force ${brute.value.amount}`);
    }
  }
  assert.ok(proven >= 95, `${proven} plans proven out of 100`);
});

/** @spec search.whole-proof @spec objective.ranking */
test("the independent proof matches brute force on ordinary hotels with gifts and night equipment", () => {
  const random = seededRandom(20261215);
  for (let index = 0; index < 60; index++) {
    const source = randomSmallHotel(random);
    const ordinary = (guest: Guest) => new Guest({ ...guest, family: guest.family === "bomb" || guest.isHysteric() ? "witch" : guest.family });
    const bedrooms = source.bedrooms.slice(0, 3).map(bedroom => bedroom.withGuest(bedroom.guest ? ordinary(bedroom.guest) : null));
    const nightItem: Equipment = index % 2 === 0 ? "fireworks" : "mattress";
    const hotel = new Hotel({
      ...source,
      bedrooms,
      waitingGuests: source.waitingGuests.slice(0, 2).map(ordinary),
      inventory: Inventory.of({ [nightItem]: 1, isolation: 1, present: 2, bigPresent: 1 }),
      level: HotelLevel.of(3),
      valuation: ItemValuation.atRate(Money.of(index % 4)),
    });

    const proof = provenBest(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    const brute = bruteForce(hotel);

    assert.ok(proof.finished);
    assert.ok(proof.best.value.isSameAs(brute.value), `hotel #${index}: ${proof.best.value.amount} != ${brute.value.amount}`);
    assert.equal(proof.best.guestsAtTen, brute.guestsAtTen, `hotel #${index}: guests at ten`);
    assert.equal(proof.best.actions.length, brute.actions.length, `hotel #${index}: actions`);
  }
});

/** @spec search.whole-proof @spec move.cap */
test("the local valuations follow guests through moves as well as placements", () => {
  const random = seededRandom(20261216);
  for (let index = 0; index < 30; index++) {
    const source = randomSmallHotel(random);
    const ordinary = (guest: Guest) => new Guest({ ...guest, family: guest.family === "bomb" || guest.isHysteric() ? "witch" : guest.family });
    const bedrooms = source.bedrooms.slice(0, 3).map(bedroom => bedroom.withGuest(bedroom.guest ? ordinary(bedroom.guest) : null));
    const hotel = new Hotel({
      ...source,
      bedrooms,
      waitingGuests: source.waitingGuests.slice(0, 2).map(ordinary),
      inventory: Inventory.of({ isolation: 1, fireworks: 1, present: 2 }, 10),
      level: HotelLevel.of(3),
    });
    // Levels 1 and 3 have the same luxury threshold. With this pocket,
    // none of the plans can trigger the beginner item-drop rule.
    const reference = new Hotel({ ...hotel, level: HotelLevel.of(1) });
    const options = { moveCap: 3 };

    const local = provenBest(hotel, NEVER_OUT_OF_TIME, options);
    const exhaustive = provenBest(reference, NEVER_OUT_OF_TIME, options);

    assert.ok(local.finished && exhaustive.finished);
    assert.ok(local.best.value.isSameAs(exhaustive.best.value), `hotel #${index}: local proof ${local.best.value.amount} != exhaustive ${exhaustive.best.value.amount}`);
    assert.equal(local.best.guestsAtTen, exhaustive.best.guestsAtTen, `hotel #${index}: guests at ten`);
    assert.equal(local.best.actions.length, exhaustive.best.actions.length, `hotel #${index}: actions`);
  }
});
