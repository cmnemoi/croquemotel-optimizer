import { SearchTime } from "../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mayAttend } from "../../src/core/domain/attention.ts";
import type { Equipment } from "../../src/core/domain/equipment.ts";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Guest } from "../../src/core/domain/guest.ts";
import { ItemValuation } from "../../src/core/domain/item.ts";
import { HotelLevel } from "../../src/core/domain/values/hotel-level.ts";
import { Money } from "../../src/core/domain/values/money.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { isUsable, type Item } from "../../src/core/domain/item.ts";
import { Outcome } from "../../src/core/domain/objective.ts";
import { AssignAction, AttendAction, CollectAction, EquipAction, RepairAction, UseAction, type Action, type StockAction } from "../../src/core/domain/plan.ts";
import { mayRepair } from "../../src/core/domain/repair.ts";
import { provenBest } from "../../src/core/domain/proof.ts";
import { hasIndependentReceptions } from "../../src/core/domain/independent-proof.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import * as fc from "fast-check";
import { check, derived, roomDamages, sampled, smallHotel, stock } from "../support/hotel-arbitraries.ts";

const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;
const NO_MOVES = { moveCap: 0 };

/** A small hotel with one to three items, a staff member in the hall now and then, and some damaged bedrooms. */
const stockedHotel = fc.tuple(smallHotel, stock(1, 3, 2), roomDamages(0.3, 3), fc.integer({ min: 0, max: 1 })).map(derived((source, inventory, damages, idleStaff) =>
  source.bedrooms.reduce((hotel, bedroom, index) =>
    !bedroom.hasStaff && damages[index]! > 0 ? hotel.withBedroom(bedroom.withDamage(Damage.of(damages[index]!))) : hotel,
  source).withInventory(inventory).withIdleStaff(idleStaff)));

/** No Bomb and no Hysteric: their gifts and screams reach beyond a bedroom. */
const ordinary = (guest: Guest) => new Guest({ ...guest, family: guest.family === "bomb" || guest.isHysteric() ? "witch" : guest.family });

/** At most three bedrooms and two waiting guests, all ordinary, at level 3. */
function ordinaryHotel(source: Hotel, inventory: Inventory, rate?: number): Hotel {
  return new Hotel({
    ...source,
    bedrooms: source.bedrooms.slice(0, 3).map(bedroom => bedroom.withGuest(bedroom.guest ? ordinary(bedroom.guest) : null)),
    waitingGuests: source.waitingGuests.slice(0, 2).map(ordinary),
    inventory,
    level: HotelLevel.of(3),
    valuation: rate === undefined ? source.valuation : ItemValuation.atRate(Money.of(rate)),
  });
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
    const candidates: StockAction[] = [];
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
test("on 100 small hotels with items and staff, the proof alone matches the brute force, and the search never does worse", async () => {
  await check(fc.property(stockedHotel, hotel => {
    const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    const brute = bruteForce(hotel);

    const proof = provenBest(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    assert.ok(proof.finished);
    assert.ok(proof.best.value.isSameAs(brute.value), `the proof alone misses the brute force's ${brute.value.amount}`);
    assert.ok(!brute.value.isGreaterThan(best.value), `brute force ${brute.value.amount} above ${best.value.amount} (${optimality})`);
    if (optimality === "proven") assert.ok(best.value.isSameAs(brute.value), `proven ${best.value.amount}, brute force ${brute.value.amount}`);
  }), 100);
});

/** What keeps the independent proof away from a hotel, one at a time. */
type Breach = "bomb" | "hysteric" | "level1";

/**
 * Ordinary stocked hotels that fail exactly one condition of the independent
 * proof: random hotels hit these edges only now and then. A night item is
 * always in the stock: without one, a Hysteric has nothing to scream at.
 */
const borderlineHotel = fc
  .tuple(smallHotel, stock(0, 2, 2), fc.constantFrom<Equipment>("fireworks", "mattress"), fc.constantFrom<Breach>("bomb", "hysteric", "level1"), fc.nat())
  .map(derived((source, drawn, night, breach, chosen) => {
    const inventory = Inventory.of({ ...drawn.copies, [night]: 1 });
    const hotel = ordinaryHotel(source, inventory);
    if (breach === "level1") return new Hotel({ ...hotel, level: HotelLevel.of(1) });
    const family = breach;
    const waiting = hotel.waitingGuests.length;
    const lodged = hotel.occupiedBedrooms();
    if (waiting + lodged.length === 0) return hotel;
    const index = chosen % (waiting + lodged.length);
    if (index < waiting) {
      return new Hotel({ ...hotel, waitingGuests: hotel.waitingGuests.map((guest, at) => (at === index ? new Guest({ ...guest, family }) : guest)) });
    }
    const bedroom = lodged[index - waiting]!;
    return hotel.withBedroom(bedroom.withGuest(new Guest({ ...bedroom.guest!, family })));
  }));

/** @spec search.whole-proof */
test("on 100 hotels just outside the independent proof, the proof still matches the brute force", async () => {
  await check(fc.property(borderlineHotel, hotel => {
    const proof = provenBest(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    const brute = bruteForce(hotel);

    assert.ok(proof.finished);
    assert.ok(proof.best.value.isSameAs(brute.value), `${proof.best.value.amount} != ${brute.value.amount}`);
  }), 100);
});

/** @spec search.whole-proof @spec search.exact-first */
test("on 100 small hotels with items and staff, at least 95 plans are proven optimal", async () => {
  const proven = (await sampled(stockedHotel, 100)).filter(hotel => searchBestPlan(hotel, NEVER_OUT_OF_TIME, NO_MOVES).optimality === "proven").length;
  assert.ok(proven >= 95, `${proven} plans proven out of 100`);
});

/** @spec search.whole-proof @spec objective.ranking */
test("the independent proof matches brute force on ordinary hotels with gifts and night equipment", async () => {
  const nightItem = fc.constantFrom<Equipment>("fireworks", "mattress");
  const hotels = fc.tuple(smallHotel, nightItem, fc.integer({ min: 0, max: 3 })).map(derived((source, night, rate) =>
    ordinaryHotel(source, Inventory.of({ [night]: 1, isolation: 1, present: 2, bigPresent: 1 }), rate)));
  await check(fc.property(hotels, hotel => {
    const proof = provenBest(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    const brute = bruteForce(hotel);

    assert.ok(proof.finished);
    assert.ok(proof.best.value.isSameAs(brute.value), `${proof.best.value.amount} != ${brute.value.amount}`);
    assert.equal(proof.best.guestsAtTen, brute.guestsAtTen, "guests at ten");
    assert.equal(proof.best.actions.length, brute.actions.length, "actions");
  }), 60);
});

/**
 * From level 2 on, a repair kit only changes its own bedroom: its guest's
 * satisfaction, its departure cost and the repair it saves.
 *
 * @spec search.whole-proof @spec item.repair-kit
 */
test("the independent proof matches brute force on ordinary hotels with damaged bedrooms and repair kits", async () => {
  const hotels = fc.tuple(smallHotel, roomDamages(0.5, 5), fc.integer({ min: 0, max: 3 })).map(derived((source, damages, rate) => {
    const hotel = ordinaryHotel(source, Inventory.of({ repairKit: 2, present: 1, isolation: 1 }), rate);
    return hotel.bedrooms.reduce((damaged, bedroom, index) =>
      !bedroom.hasStaff && damages[index]! > 0 ? damaged.withBedroom(bedroom.withDamage(Damage.of(damages[index]!))) : damaged, hotel);
  }));
  await check(fc.property(hotels, hotel => {
    assert.ok(hasIndependentReceptions(hotel), "the independent proof applies");
    const proof = provenBest(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    const brute = bruteForce(hotel);

    assert.ok(proof.finished);
    assert.ok(proof.best.value.isSameAs(brute.value), `${proof.best.value.amount} != ${brute.value.amount}`);
    assert.equal(proof.best.guestsAtTen, brute.guestsAtTen, "guests at ten");
    assert.equal(proof.best.actions.length, brute.actions.length, "actions");
  }), 60);
});

/**
 * A staff member repairs one empty bedroom or attends to one guest: either
 * only changes that bedroom, so the staff are a stock shared like the kits.
 *
 * @spec search.whole-proof @spec repair.idle-staff @spec attend.best-expected
 */
test("the independent proof matches brute force on ordinary hotels with free staff", async () => {
  const hotels = fc.tuple(smallHotel, roomDamages(0.5, 5), fc.integer({ min: 0, max: 3 }), fc.integer({ min: 1, max: 2 })).map(derived((source, damages, rate, staff) => {
    const hotel = ordinaryHotel(source, Inventory.of({ repairKit: 1, present: 1 }), rate).withIdleStaff(staff);
    return hotel.bedrooms.reduce((damaged, bedroom, index) =>
      !bedroom.hasStaff && damages[index]! > 0 ? damaged.withBedroom(bedroom.withDamage(Damage.of(damages[index]!))) : damaged, hotel);
  }));
  await check(fc.property(hotels, hotel => {
    assert.ok(hasIndependentReceptions(hotel), "the independent proof applies");
    const proof = provenBest(hotel, NEVER_OUT_OF_TIME, NO_MOVES);
    const brute = bruteForce(hotel);

    assert.ok(proof.finished);
    assert.ok(proof.best.value.isSameAs(brute.value), `${proof.best.value.amount} != ${brute.value.amount}`);
    assert.equal(proof.best.guestsAtTen, brute.guestsAtTen, "guests at ten");
    assert.equal(proof.best.actions.length, brute.actions.length, "actions");
  }), 60);
});

/** @spec search.whole-proof @spec move.cap */
test("the local valuations follow guests through moves as well as placements", async () => {
  const hotels = fc.tuple(smallHotel).map(derived(source => ordinaryHotel(source, Inventory.of({ isolation: 1, fireworks: 1, present: 2 }, 10))));
  await check(fc.property(hotels, hotel => {
    // Levels 1 and 3 have the same luxury threshold. With this pocket,
    // none of the plans can trigger the beginner item-drop rule.
    const reference = new Hotel({ ...hotel, level: HotelLevel.of(1) });
    const options = { moveCap: 3 };

    const local = provenBest(hotel, NEVER_OUT_OF_TIME, options);
    const exhaustive = provenBest(reference, NEVER_OUT_OF_TIME, options);

    assert.ok(local.finished && exhaustive.finished);
    assert.ok(local.best.value.isSameAs(exhaustive.best.value), `local proof ${local.best.value.amount} != exhaustive ${exhaustive.best.value.amount}`);
    assert.equal(local.best.guestsAtTen, exhaustive.best.guestsAtTen, "guests at ten");
    assert.equal(local.best.actions.length, exhaustive.best.actions.length, "actions");
  }), 30);
});
