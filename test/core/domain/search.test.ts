import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { ItemValuation } from "../../../src/core/domain/item.ts";
import { HotelLevel } from "../../../src/core/domain/values/hotel-level.ts";
import { Bedroom } from "../../../src/core/domain/bedroom.ts";
import { RoomLevel } from "../../../src/core/domain/values/room-level.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import { dispositionsOf } from "../../../src/core/domain/dispositions.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { proofScope, provenBest } from "../../../src/core/domain/proof.ts";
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

  assert.equal(proofScope(maxHotel(1), { moveCap: DEFAULT_MOVE_CAP }).mayProve, false);
  assert.equal(proofScope(small, { moveCap: DEFAULT_MOVE_CAP }).mayProve, true);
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

for (const level of [1, 3]) {
  /** @spec search.whole-proof @spec search.budget */
  test(`a proof cut short keeps its best plan without claiming optimality (hotel level ${level})`, () => {
    const hotel = new Hotel({
      ...aHotel([aBedroom("A", 0, aGuest("Ann", { likes: Effects.of("heat"), stay: Stay.lodgedUntil(GameHour.of(5005 * 24 + 10)) }))], [], Inventory.of({ radiator: 1, fireworks: 1 })),
      level: HotelLevel.of(level),
    });
    const overAtCheck = (last: number) => {
      let checks = 0;
      return new SearchTime(() => ++checks >= last);
    };
    const options = { moveCap: DEFAULT_MOVE_CAP };

    const whole = provenBest(hotel, SearchTime.UNLIMITED, options);
    const cutShort = Array.from({ length: 20 }, (_, index) => provenBest(hotel, overAtCheck(index + 1), options));

    assert.equal(whole.finished, true);
    assert.deepEqual(whole.best.actions.map(action => action.describe()), ["equip radiator A"]);
    const interrupted = cutShort.filter(proof => !proof.finished);
    assert.ok(interrupted.length > 0);
    assert.ok(interrupted.some(proof => proof.best.value.isGreaterThan(cutShort[0]!.best.value)), "an interrupted proof must keep an improvement it found");
    for (const [index, proof] of cutShort.entries()) {
      if (index > 0) assert.ok(!cutShort[index - 1]!.best.value.isGreaterThan(proof.best.value), "more search time cannot discard an improvement");
    }
    for (const proof of cutShort.filter(proof => proof.finished)) assert.ok(whole.best.value.isSameAs(proof.best.value));
  });
}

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

/** @spec search.whole-proof @spec search.budget */
test("when the independent proof spends its time, the remaining search can still improve the greedy placement", () => {
  const hotel = new Hotel({
    ...aHotel([
      aBedroom("Plain", 0),
      new Bedroom({ ...aBedroom("Luxury", 2), level: RoomLevel.of(2) }),
    ], [aGuest("Short"), aGuest("Long", { stay: Stay.waiting(3) })], Inventory.of({ humidifier: 1 })),
    level: HotelLevel.of(3),
  });
  const timeForFallbackOnly = new SearchTime(share => share < 1);

  const { best, optimality } = searchBestPlan(hotel, timeForFallbackOnly);

  assert.equal(optimality, "best-found");
  assert.equal(best.reached.bedroomOf("Long").id, "Luxury");
  assert.equal(best.reached.bedroomOf("Short").id, "Plain");
});

/** @spec search.whole-proof @spec search.budget */
test("when the independent search runs out of its entire budget it still returns a valid placement without claiming proof", () => {
  const hotel = new Hotel({
    ...aHotel([aBedroom("A", 0)], [aGuest("Alice")], Inventory.of({ present: 1 })),
    level: HotelLevel.of(3),
  });
  let started = false;
  const time = new SearchTime(() => {
    const spent = started;
    started = true;
    return spent;
  });

  const { best, optimality } = searchBestPlan(hotel, time);

  assert.equal(optimality, "best-found");
  assert.equal(best.reached.bedroomOf("Alice").id, "A");
});

/** @spec search.whole-proof @spec objective.ranking */
test("an equally valuable present is used if it makes the guest reach ten", () => {
  const hotel = new Hotel({
    ...aHotel([aBedroom("A", 0)], [aGuest("Alice", { masteryBonus: 6 })], Inventory.of({ present: 1 })),
    level: HotelLevel.of(3),
    valuation: ItemValuation.atRate(Money.of(10)),
  });

  const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

  assert.equal(optimality, "proven");
  assert.equal(best.value.amount, 80);
  assert.equal(best.guestsAtTen, 1);
  assert.deepEqual(best.actions.map(action => action.describe()), ["assign Alice A", "use present A"]);
});

/** @spec search.whole-proof @spec objective.ranking */
test("an equally valuable present is kept in stock if it does not make the guest reach ten", () => {
  const hotel = new Hotel({
    ...aHotel([aBedroom("A", 0)], [aGuest("Alice")], Inventory.of({ present: 1 })),
    level: HotelLevel.of(3),
  });

  const { best, optimality } = searchBestPlan(hotel, NEVER_OUT_OF_TIME);

  assert.equal(optimality, "proven");
  assert.equal(best.value.amount, 14);
  assert.deepEqual(best.actions.map(action => action.describe()), ["assign Alice A"]);
});

/** @spec search.whole-proof @spec move.cap @spec plan.cycle-buffer */
test("swapping two lodged guests through a third bedroom cannot be proven as a two-move plan", () => {
  const stay = Stay.lodgedUntil(GameHour.of(5002 * 24 + 10));
  const hotel = new Hotel({
    ...aHotel([
      aBedroom("A", 0, aGuest("Alice", { stay, likes: Effects.of("heat") }), ["humidifier"]),
      aBedroom("B", 2, aGuest("Bob", { stay, likes: Effects.of("humidity") }), ["radiator"]),
      aBedroom("Buffer", 4),
    ], [], Inventory.of({ friend: 1 })),
    level: HotelLevel.of(3),
  });

  const withTwoMoves = searchBestPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: 2 });
  const withThreeMoves = searchBestPlan(hotel, NEVER_OUT_OF_TIME, { moveCap: 3 });

  assert.equal(withTwoMoves.optimality, "proven");
  assert.equal(withThreeMoves.optimality, "proven");
  assert.ok(withThreeMoves.best.value.isGreaterThan(withTwoMoves.best.value));
  assert.ok(withTwoMoves.best.actions.filter(action => action.kind === "move").length <= 2);
  assert.equal(withThreeMoves.best.actions.filter(action => action.kind === "move").length, 3);
  assert.equal(withThreeMoves.best.reached.bedroomOf("Alice").id, "B");
  assert.equal(withThreeMoves.best.reached.bedroomOf("Bob").id, "A");
});

/** @spec search.whole-proof @spec search.budget @spec attend.best-expected */
test("the proof of a hotel with hysterics and staff never claims optimality after its budget expires", () => {
  const hotel = aHotel([
    aBedroom("H", 0, aGuest("Helga", { family: "hysteric", bonus: 6, stay: Stay.lodgedUntil(GameHour.of(5005 * 24 + 10)) })),
    aBedroom("A", 2, aGuest("Alice", { bonus: 6, stay: Stay.lodgedUntil(GameHour.of(5005 * 24 + 10)) })),
  ]).withIdleStaff(2);
  const options = { moveCap: 0 };
  const expected = provenBest(hotel, NEVER_OUT_OF_TIME, options);
  assert.equal(expected.finished, true);
  assert.deepEqual(expected.best.actions.map(action => action.describe()).sort(), ["attend A", "attend H"]);

  for (let until = 1; until <= 15; until++) {
    let checks = 0;
    const time = new SearchTime(() => ++checks >= until);

    const proof = provenBest(hotel, time, options);

    if (checks >= until) assert.equal(proof.finished, false);
    if (proof.finished) assert.deepEqual(proof.best.actions.map(action => action.describe()).sort(), ["attend A", "attend H"]);
    assert.ok(!proof.best.value.isGreaterThan(expected.best.value));
  }
});

/** @spec search.whole-proof @spec satisfaction.zombie-joy */
test("the proof skips isolation when the only influence is zombie joy", () => {
  const stay = Stay.lodgedUntil(GameHour.of(5002 * 24));
  const rooms = [aBedroom("A", 0, aGuest("Z", { family: "zombie", stay })), aBedroom("B", 1, aGuest("W", { stay }))];
  const hotel = new Hotel({ ...aHotel(rooms, [], Inventory.of({ isolation: 1 })), level: HotelLevel.of(3) });
  const counts = { dispositions: 0, localEvaluations: 0, cacheHits: 0 };

  const proof = provenBest(hotel, NEVER_OUT_OF_TIME, { moveCap: 0, counts });

  assert.ok(proof.finished);
  assert.deepEqual(proof.best.actions, []);
  assert.equal(counts.localEvaluations, 2);
});

for (const available of ["source", "recipient"]) {
  /** @spec search.whole-proof @spec isolation.blocks-incoming @spec isolation.blocks-outgoing */
  test(`isolation remains worth installing when only the ${available} has a free slot`, () => {
    const stay = Stay.lodgedUntil(GameHour.of(5002 * 24));
    const source = aGuest("Loud", { stay, emits: Effects.of("noise") });
    const recipient = aGuest("Quiet", { stay, dislikes: Effects.of("noise") });
    const rooms = [
      aBedroom("source", 0, source, available === "source" ? [] : ["radiator", "buffet"]),
      aBedroom("recipient", 1, recipient, available === "recipient" ? [] : ["radiator", "buffet"]),
    ];
    const hotel = new Hotel({ ...aHotel(rooms, [], Inventory.of({ isolation: 1 })), level: HotelLevel.of(3) });

    const proof = provenBest(hotel, NEVER_OUT_OF_TIME, { moveCap: 0 });

    assert.ok(proof.finished);
    assert.deepEqual(proof.best.actions.map(action => action.describe()), [`equip isolation ${available}`]);
  });
}
