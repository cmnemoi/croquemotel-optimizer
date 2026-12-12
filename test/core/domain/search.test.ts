import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { canChangeAnythingWith } from "../../../src/core/domain/equipment.ts";
import { CollectAction, EquipAction, UseAction } from "../../../src/core/domain/plan.ts";
import { DEFAULT_MOVE_CAP, dispositionsOf, searchBestPlan } from "../../../src/core/domain/search.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { Effects } from "../../../src/core/domain/values/effects.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";
import { randomBusyHotel, randomSmallHotel, seededRandom } from "../../support/random-hotels.ts";

const HOTELS = 200;
const NEVER_OUT_OF_TIME = () => false;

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

function eachRandomHotel(check: (hotel: Hotel, label: string) => void, hotels = HOTELS): void {
  const random = seededRandom(20261201);
  for (let index = 0; index < hotels; index++) check(randomSmallHotel(random), `random hotel #${index}`);
}

/** Each hotel is searched twice: fewer of them are enough to show the draws repeat. */
const REPEATED_HOTELS = 50;

/** @spec search.exact-first @spec move.free-destination @spec move.sets-penalty @spec move.staff-follows @spec plan.cycle-buffer */
test("on 200 small random hotels, trying every disposition finds the brute-force plan, moves included, and says it is optimal", () => {
  eachRandomHotel((hotel, label) => {
    const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);
    const expected = bruteForceBest(hotel);

    assert.equal(optimality, "proven", label);
    assert.ok(best.value.isSameAs(expected.value), `${label}: ${best.value.amount} instead of ${expected.value.amount}`);
    assert.equal(best.guestsAtTen, expected.guestsAtTen, label);
  });
});

/** @spec objective.never-worse */
test("on 200 small random hotels, the plan is never worth less than collecting only", () => {
  eachRandomHotel((hotel, label) => {
    const collectOnly = Outcome.of(hotel, hotel.bedrooms.filter(bedroom => bedroom.forgottenItem).map(bedroom => new CollectAction(bedroom.id)));
    const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

    assert.ok(best.value.amount >= collectOnly.value.amount, label);
  });
});

/** @spec search.deterministic */
test("the same hotel always gives the same plan", () => {
  eachRandomHotel((hotel, label) => {
    assert.deepEqual(searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions, searchBestPlan(hotel, NEVER_OUT_OF_TIME).best.actions, label);
  }, REPEATED_HOTELS);
});

/** No disposition is tried: only the local search is left. */
const LOCAL_ONLY = { moveCap: DEFAULT_MOVE_CAP, maxDispositions: 0 };

/** @spec search.fallback */
test("with no disposition tried, the tabu search finds the brute-force plan on nearly every small hotel", () => {
  let matches = 0;
  eachRandomHotel((hotel, label) => {
    const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME, LOCAL_ONLY);
    const expected = bruteForceBest(hotel);

    assert.ok(!best.value.isGreaterThan(expected.value), label);
    if (best.value.isSameAs(expected.value)) matches++;
    assert.equal(optimality, "best-found", label);
  });
  assert.ok(matches >= HOTELS * 0.95, `${matches} plans out of ${HOTELS} as good as the brute force`);
});

/** @spec search.fallback @spec search.deterministic */
test("the tabu search always gives the same plan", () => {
  eachRandomHotel((hotel, label) => {
    assert.deepEqual(searchBestPlan(hotel, NEVER_OUT_OF_TIME, LOCAL_ONLY).best.actions, searchBestPlan(hotel, NEVER_OUT_OF_TIME, LOCAL_ONLY).best.actions, label);
  }, REPEATED_HOTELS);
});

/** @spec search.fallback @spec move.cap */
test("the tabu search keeps to the move cap", () => {
  eachRandomHotel((hotel, label) => {
    const { best } = searchBestPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: 1, maxDispositions: 0 });
    assert.ok(best.actions.filter(action => action.kind === "move").length <= 1, label);
  });
});

/** @spec search.exact-first */
test("a search that runs out of time keeps a plan but does not claim it is optimal", () => {
  const hotel = randomSmallHotel(seededRandom(7));
  const withGuests = hotel.withWaitingGuest(randomSmallHotel(seededRandom(11)).waitingGuests[0]!);

  const { optimality } = searchBestPlan(withGuests, () => true);

  assert.equal(optimality, "best-found");
});

/** @spec search.exact-first */
test("the dispositions count each way the waiting guests may stay or settle, and the movable ones settle", () => {
  assert.equal(dispositionsOf(0, 3, 0), 1);
  assert.equal(dispositionsOf(1, 1, 0), 2);
  assert.equal(dispositionsOf(2, 1, 0), 3);
  assert.equal(dispositionsOf(1, 1, 1), 2 + 2);
  assert.equal(dispositionsOf(3, 4, 4), 122_640);
});

/** @spec search.exact-first */
test("one disposition more than the threshold, and the plan is no longer tried every way", () => {
  const hotel = aHotel([aBedroom("A", 0), aBedroom("B", 1)], [aGuest("Bob"), aGuest("Carol")]);
  const dispositions = dispositionsOf(2, 2, 0);

  assert.equal(searchBestPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: DEFAULT_MOVE_CAP, maxDispositions: dispositions }).optimality, "proven");
  assert.equal(searchBestPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: DEFAULT_MOVE_CAP, maxDispositions: dispositions - 1 }).optimality, "best-found");
});

/** @spec search.exact-first */
test("a search that runs out of time at once still places an obvious guest", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob")]);

  const { best, optimality } = searchBestPlan(hotel, () => true);

  assert.equal(optimality, "best-found");
  assert.deepEqual(best.actions.map(action => action.describe()), ["assign Bob A"]);
});

/** @spec search.equipment-not-guaranteed */
test("with equipment in stock, even every disposition tried leaves the plan only the best found", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob")], Inventory.of({ radiator: 1 }));

  const { optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

  assert.equal(optimality, "best-found");
});

/** @spec move.cap */
test("the plan moves no more guests than the cap allows", () => {
  const tomorrow = Stay.lodgedUntil(GameHour.of(5001 * 24 + 10));
  const cold = (id: string) => aGuest(id, { stay: tomorrow, likes: Effects.of("heat") });
  const hotel = aHotel([
    aBedroom("A", 0, cold("Ann")),
    aBedroom("B", 10, cold("Ben")),
    aBedroom("C", 20, null, ["radiator"]),
    aBedroom("D", 30, null, ["radiator"]),
  ]);
  const movesWithCap = (moveCap: number) => searchBestPlan(hotel, NEVER_OUT_OF_TIME, { moveCap }).best.actions.filter(action => action.kind === "move").length;

  assert.equal(movesWithCap(10), 2);
  assert.equal(movesWithCap(1), 1);
  assert.equal(movesWithCap(0), 0);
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
test("on 300 busy hotels, the installations are those of a greedy pass that keeps nothing from one round to the next", () => {
  const random = seededRandom(5);
  for (let index = 0; index < 300; index++) {
    const hotel = randomBusyHotel(random);
    const { best } = searchBestPlan(hotel, () => true);
    const placements = best.actions.filter(action => action.kind !== "equip" && action.kind !== "use");

    const expected = referenceInstallation(Outcome.of(hotel, placements));

    assert.deepEqual(best.actions.map(action => action.describe()), expected.actions.map(action => action.describe()), `busy hotel #${index}`);
  }
});
