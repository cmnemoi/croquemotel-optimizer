import { SearchTime } from "../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Outcome } from "../../src/core/domain/objective.ts";
import { canChangeAnythingWith } from "../../src/core/domain/equipment.ts";
import { CollectAction, EquipAction, UseAction } from "../../src/core/domain/plan.ts";
import { searchBestPlan } from "../../src/core/domain/search.ts";
import { DEFAULT_MOVE_CAP } from "../../src/core/domain/search-options.ts";
import * as fc from "fast-check";
import { busyHotel, check, sampled, smallHotel } from "../support/hotel-arbitraries.ts";

const HOTELS = 200;
const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;

/**
 * Tries every layout, without any pruning: slow, obviously right. Each
 * waiting guest ends up in a free bedroom or stays waiting; each lodged guest
 * who may move ends up in their bedroom or in another one, which sets their
 * move penalty and takes their staff along. Guests may move only when a
 * bedroom is free, which also lets any swap go round through it.
 */
function bruteForceBest(hotel: Hotel): Outcome {
  const collected = hotel.after(hotel.bedrooms.filter(bedroom => bedroom.forgottenItem).map(bedroom => new CollectAction(bedroom.id)));
  const free = collected.bedrooms.filter(bedroom => bedroom.acceptsGuestAt(hotel.now));
  const movable = free.length === 0 ? [] : collected.occupiedBedrooms().filter(bedroom => bedroom.guest!.canMoveAt(hotel.now));
  const emptied = movable.reduce((emptying, bedroom) => emptying.withBedroom(bedroom.withGuest(null).withStaff(false)), collected);
  const rooms = [...free, ...movable].map(bedroom => bedroom.id);
  const origins = new Map(movable.map(bedroom => [bedroom.guest!.id, bedroom]));
  const guests = [...collected.waitingGuests, ...movable.map(bedroom => bedroom.guest!)];

  let best: Outcome | null = null;
  const tryAll = (index: number, layout: Map<string, string>) => {
    if (index === guests.length) {
      let reached = emptied;
      for (const [guestId, bedroomId] of layout) {
        const origin = origins.get(guestId);
        if (origin?.id === bedroomId) {
          reached = reached.withBedroom(origin);
        } else if (origin) {
          reached = reached.withBedroom(reached.bedroom(bedroomId).withGuest(origin.guest!.withMovePenalty(-2)).withStaff(origin.hasStaff));
        } else {
          const guest = reached.waitingGuest(guestId);
          reached = reached.withoutWaitingGuest(guest).withBedroom(reached.bedroom(bedroomId).withGuest(guest));
        }
      }
      const candidate = Outcome.of(reached, []);
      const isBetter = !best || candidate.value.isGreaterThan(best.value) || (candidate.value.isSameAs(best.value) && candidate.guestsAtTen > best.guestsAtTen);
      if (isBetter) best = candidate;
      return;
    }
    const guest = guests[index]!;
    if (!origins.has(guest.id)) tryAll(index + 1, layout);
    for (const bedroomId of rooms.filter(id => ![...layout.values()].includes(id))) tryAll(index + 1, new Map([...layout, [guest.id, bedroomId]]));
  };
  tryAll(0, new Map());
  return best!;
}

/** Each hotel is searched twice: fewer of them are enough to show the draws repeat. */
const REPEATED_HOTELS = 50;

/** @spec search.exact-first @spec move.free-destination @spec move.sets-penalty @spec move.staff-follows @spec plan.cycle-buffer */
test("on 200 small random hotels, trying every disposition finds the brute-force plan, moves included, and says it is optimal", async () => {
  await check(fc.property(smallHotel, hotel => {
    const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);
    const expected = bruteForceBest(hotel);

    assert.equal(optimality, "proven");
    assert.ok(best.value.isSameAs(expected.value), `${best.value.amount} instead of ${expected.value.amount}`);
    assert.equal(best.guestsAtTen, expected.guestsAtTen);
  }), HOTELS);
});

/** @spec objective.never-worse */
test("on 200 small random hotels, the plan is never worth less than collecting only", async () => {
  await check(fc.property(smallHotel, hotel => {
    const collectOnly = Outcome.of(hotel, hotel.bedrooms.filter(bedroom => bedroom.forgottenItem).map(bedroom => new CollectAction(bedroom.id)));
    const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

    assert.ok(best.value.amount >= collectOnly.value.amount);
  }), HOTELS);
});

/** @spec search.deterministic */
test("the same hotel always gives the same plan", async () => {
  await check(fc.property(smallHotel, hotel => {
    assert.deepEqual(searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions, searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions);
  }), REPEATED_HOTELS);
});

/** No disposition is tried: only the local search is left. */
const LOCAL_ONLY = { moveCap: DEFAULT_MOVE_CAP, maxDispositions: 0 };

/** @spec search.fallback */
test("with no disposition tried, the tabu search never beats the brute force and never claims to be optimal", async () => {
  await check(fc.property(smallHotel, hotel => {
    const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME, LOCAL_ONLY);

    assert.ok(!best.value.isGreaterThan(bruteForceBest(hotel).value));
    assert.equal(optimality, "best-found");
  }), HOTELS);
});

/** @spec search.fallback */
test("with no disposition tried, the tabu search finds the brute-force plan on nearly every small hotel", async () => {
  const matches = (await sampled(smallHotel, HOTELS)).filter(hotel =>
    searchBestPlan(hotel, NEVER_OUT_OF_TIME, LOCAL_ONLY).best.value.isSameAs(bruteForceBest(hotel).value)).length;
  assert.ok(matches >= HOTELS * 0.95, `${matches} plans out of ${HOTELS} as good as the brute force`);
});

/** @spec search.fallback @spec search.deterministic */
test("the tabu search always gives the same plan", async () => {
  await check(fc.property(smallHotel, hotel => {
    assert.deepEqual(searchBestPlan(hotel, NEVER_OUT_OF_TIME, LOCAL_ONLY).best.actions, searchBestPlan(hotel, NEVER_OUT_OF_TIME, LOCAL_ONLY).best.actions);
  }), REPEATED_HOTELS);
});

/** @spec search.fallback @spec move.cap */
test("the tabu search keeps to the move cap", async () => {
  await check(fc.property(smallHotel, hotel => {
    const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: 1, maxDispositions: 0 });
    assert.ok(best.actions.filter(action => action.kind === "move").length <= 1);
  }), HOTELS);
});

/** Installs or uses, one at a time, the item that raises the value most, each candidate worked out again from the plan so far, with nothing kept from one round to the next. */
function referenceInstallation(placed: Outcome): Outcome {
  let best = placed;
  for (;;) {
    const current = best.reached;
    let improved = best;
    for (const equipment of current.inventory.equipment()) {
      for (const bedroom of current.occupiedBedrooms().filter(occupied => canChangeAnythingWith(equipment, occupied.guest!) && occupied.acceptsEquipmentAt(equipment, current.now))) {
        const candidate = best.then(new EquipAction({ equipment, bedroom: bedroom.id }));
        if (candidate.isBetterThan(improved)) improved = candidate;
      }
    }
    for (const item of current.inventory.usableItems()) {
      for (const bedroom of current.bedrooms.filter(candidate => candidate.acceptsUseOf(item, current.now))) {
        const candidate = best.then(new UseAction({ item, bedroom: bedroom.id }));
        if (candidate.isBetterThan(improved)) improved = candidate;
      }
    }
    if (improved === best) return best;
    best = improved;
  }
}

/** @spec equip.greedy @spec equip.global-effect */
test("on 300 busy hotels out of time, the installations are those of a greedy pass that keeps nothing from one round to the next", async () => {
  await check(fc.property(busyHotel, hotel => {
    const { best } = searchBestPlan(hotel, SearchTime.SPENT);
    const placements = best.actions.filter(action => action.kind !== "equip" && action.kind !== "use");

    const expected = referenceInstallation(Outcome.of(hotel, placements));

    assert.deepEqual(best.actions.map(action => action.describe()), expected.actions.map(action => action.describe()));
  }), 300);
});
