import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { ItemValuation } from "../../../src/core/domain/item.ts";
import { HotelLevel } from "../../../src/core/domain/values/hotel-level.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import { dispositionsOf } from "../../../src/core/domain/dispositions.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { canProve, provenBest } from "../../../src/core/domain/proof.ts";
import { searchBestPlan } from "../../../src/core/domain/search.ts";
import { DEFAULT_MOVE_CAP } from "../../../src/core/domain/search-options.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { Effects } from "../../../src/core/domain/values/effects.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";
import { maxHotel } from "../../support/max-hotel.ts";
import { randomSmallHotel, seededRandom } from "../../support/random-hotels.ts";

const NEVER_OUT_OF_TIME = SearchTime.UNLIMITED;

/** @spec search.exact-first */
test("a search that runs out of time keeps a plan but does not claim it is optimal", () => {
  const hotel = randomSmallHotel(seededRandom(7));
  const withGuests = hotel.withWaitingGuest(randomSmallHotel(seededRandom(11)).waitingGuests[0]!);

  const { optimality } = searchBestPlan(withGuests, SearchTime.SPENT);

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

  const { best, optimality } = searchBestPlan(hotel, SearchTime.SPENT);

  assert.equal(optimality, "best-found");
  assert.deepEqual(best.actions.map(action => action.describe()), ["assign Bob A"]);
});

/** @spec search.whole-proof */
test("with equipment in stock in a small hotel, every installation is tried and the plan is optimal", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob")], Inventory.of({ radiator: 1 }));

  const { optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

  assert.equal(optimality, "proven");
});

/** @spec search.whole-proof */
test("the proof is not started when the dispositions are too many to try them all, and is otherwise", () => {
  const small = aHotel([aBedroom("A", 0)], [aGuest("Bob")], Inventory.of({ radiator: 1 }));

  assert.equal(canProve(maxHotel(1), { moveCap: DEFAULT_MOVE_CAP }), false);
  assert.equal(canProve(small, { moveCap: DEFAULT_MOVE_CAP }), true);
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

/** @spec search.whole-proof @spec search.budget */
test("a proof cut short keeps its best plan without claiming optimality", () => {
  const hotel = aHotel([aBedroom("A", 0, aGuest("Ann", { likes: Effects.of("heat"), stay: Stay.lodgedUntil(GameHour.of(5005 * 24 + 10)) }))], [], Inventory.of({ radiator: 1, fireworks: 1 }));
  const overAtCheck = (last: number) => {
    let checks = 0;
    return new SearchTime(() => ++checks >= last);
  };
  const options = { moveCap: DEFAULT_MOVE_CAP };
  const whole = provenBest(hotel, SearchTime.UNLIMITED, options);
  const cutShort = Array.from({ length: 10 }, (_, index) => provenBest(hotel, overAtCheck(index + 1), options));

  assert.equal(whole.finished, true);
  assert.deepEqual(whole.best.actions.map(action => action.describe()), ["equip radiator A"]);
  const interrupted = cutShort.filter(proof => !proof.finished);
  assert.ok(interrupted.length > 0);
  assert.ok(interrupted.some(proof => proof.best.value.isSameAs(whole.best.value)), "an interrupted proof must keep the improvement it found");
  for (const proof of cutShort.filter(proof => proof.finished)) assert.ok(whole.best.value.isSameAs(proof.best.value));
});

/** @spec search.whole-proof @spec item.mattress @spec item.fireworks */
test("the mattress can add a lasting bonus even when fireworks destroy it that night", () => {
  const hotel = new Hotel({
    ...aHotel([aBedroom("A", 0)], [aGuest("Ann", { dislikes: Effects.of("heat") })], Inventory.of({ mattress: 1, fireworks: 1 })),
    level: HotelLevel.of(3),
    valuation: ItemValuation.atRate(Money.of(1)),
  });

  const { best, finished } = provenBest(hotel, NEVER_OUT_OF_TIME, { moveCap: 0 });

  assert.equal(finished, true);
  assert.equal(best.value.amount, 70);
  assert.deepEqual(best.actions.filter(action => action.kind === "equip").map(action => action.equipment).sort(), ["fireworks", "mattress"]);
});
