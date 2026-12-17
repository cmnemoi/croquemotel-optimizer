import { proposePlan } from "../../../src/core/application/propose-plan.ts";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { HotelLevel } from "../../../src/core/domain/values/hotel-level.ts";
import { InMemoryHotelGateway } from "../../drivers/unit/in-memory-gateway.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { smallStockedHotel } from "../../support/small-stocked-hotel.ts";
import { searchPlan } from "../../../src/core/application/search-plan.ts";
import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { diagnosticReport, snapshotForReplay, restoreHotel } from "../../../src/infrastructure/userscript/diagnostic.ts";

/** @spec panel.diagnostic */
test("replay preserves search inputs but replaces room and guest identifiers", () => {
  const hotel = smallStockedHotel();
  const snapshot = JSON.parse(JSON.stringify(snapshotForReplay(hotel)));

  const restored = restoreHotel(snapshot);

  assert.equal(restored.now.hours, hotel.now.hours);
  assert.equal(restored.waitingGuests.length, 5);
  assert.equal(restored.bedrooms.length, 7);
  assert.doesNotMatch(JSON.stringify(snapshot), /Abominanoze|Inflafique|Frankenpouf|Stryleur|Volcagus/);
  assert.ok(restored.bedrooms.every(room => !hotel.bedrooms.some(original => original.id === room.id)));
  assert.deepEqual(snapshotForReplay(restored), snapshot);
});

/** @spec panel.diagnostic */
test("the plan and parcel are timed separately and each search starts with fresh counters", () => {
  const hotel = smallStockedHotel();
  const readings = [10, 30, 35];
  const options = { moveCap: 0, maxDispositions: 0 };
  const plan = searchPlan(hotel, SearchTime.SPENT, options, () => readings.shift()!);

  assert.equal(plan.metrics?.planMs, 20);
  assert.equal(plan.metrics?.parcelMs, 5);
  assert.equal(plan.metrics?.dispositions, 0);
});

/** @spec panel.diagnostic */
test("the cached report retains the original inputs, timings and execution mode without exporting the server response", async () => {
  const hotel = aHotel([aBedroom("private-room", 0)], [aGuest("private-guest")]);
  const gateway = new InMemoryHotelGateway(hotel);
  const settings = { budget: Duration.ofSeconds(15), moveCap: 1, tokenRate: 3 };
  const readings = [5, 25, 100];
  const plan = await proposePlan(gateway, async (basis, options) => ({
    ...searchPlan(basis, SearchTime.UNLIMITED, options, () => 0),
    execution: "fallback", workerWaitMs: 15,
  }), undefined, settings, () => readings.shift()!);

  const cached = await proposePlan(gateway, async () => { throw new Error("unexpected search"); }, plan, settings);
  const json = diagnosticReport(cached, "1.2.3").json();
  const report = JSON.parse(json);

  assert.doesNotMatch(json, /private-room|private-guest/);
  assert.equal(report.fromCache, true);
  assert.equal(report.version, "1.2.3");
  assert.equal(report.execution, "fallback");
  assert.equal(report.workerWaitMs, 15);
  assert.equal(report.readMs, 20);
  assert.equal(report.totalMs, 95);
  assert.equal(report.settings.budgetMs, 15000);
  assert.equal(report.hotel.waitingGuests.length, 1);
  assert.equal(report.hotel.bedrooms[0].guest, null);
  assert.equal(report.actionCount, 1);
  assert.equal(report.metrics.totalDispositions, 2);
  assert.equal(report.metrics.stopReason, "proven");
});

/** @spec panel.diagnostic */
test("replaying an occupied hotel preserves the optimum, queue and stock while counting local work", () => {
  const original = new Hotel({
    ...aHotel([aBedroom("A", 0, aGuest("Bob", { stay: Stay.lodgedUntil(GameHour.of(5003 * 24 + 10)) })), aBedroom("B", 2)],
      [aGuest("Alice")], Inventory.of({ present: 1, isolation: 1 }, 4)),
    level: HotelLevel.of(3),
  });
  const replay = restoreHotel(JSON.parse(JSON.stringify(snapshotForReplay(original))));
  const run = (hotel: Hotel) => {
    let tick = 0;
    return searchPlan(hotel, SearchTime.UNLIMITED, { moveCap: 0 }, () => tick++);
  };

  const first = run(original);
  const second = run(replay);

  assert.equal(second.optimality, "proven");
  assert.equal(Outcome.of(replay, second.actions).value.amount, Outcome.of(original, first.actions).value.amount);
  assert.ok(second.metrics!.bestPlanMs > 0);
  assert.ok(second.metrics!.bestPlanMs < second.metrics!.planMs);
  assert.ok(second.metrics!.dispositions > 0);
  assert.ok(second.metrics!.cacheHits > 0);
  assert.ok(second.metrics!.localEvaluations > 0);
  assert.deepEqual(second.metrics, first.metrics);
});

for (const scenario of [
  { phase: "general proof", level: 1, elapsedShare: 0.5, optimality: "proven" },
  { phase: "independent proof", level: 3, elapsedShare: 0, optimality: "proven" },
  { phase: "fallback after interrupted proof", level: 3, elapsedShare: 0.8, optimality: "best-found" },
]) {
  /** @spec panel.diagnostic @spec search.fallback */
  test(`the diagnostic dates the improvement over the seed during ${scenario.phase}`, () => {
    const base = smallStockedHotel();
    const hotel = new Hotel({
      ...base, level: HotelLevel.of(scenario.level), inventory: Inventory.of({ present: 1 }),
      bedrooms: base.bedrooms.slice(0, 4), waitingGuests: base.waitingGuests.slice(0, 3),
    });
    const budget = new SearchTime(share => share <= scenario.elapsedShare);
    let tick = 0;

    const result = searchPlan(hotel, budget, { moveCap: 0 }, () => tick++);

    assert.equal(result.optimality, scenario.optimality);
    assert.equal(Outcome.of(hotel, result.actions).value.amount, 74);
    // The first tick after the start records the seed.
    assert.ok(result.metrics!.bestPlanMs > 1);
    assert.ok(result.metrics!.bestPlanMs < result.metrics!.planMs);
  });
}

/** @spec panel.diagnostic @spec search.fallback */
test("a fallback that ties the seed preserves the original time of selection", () => {
  const hotel = new Hotel({
    ...aHotel([aBedroom("A", 0)], [aGuest("Alice")], Inventory.of({ radiator: 1 })),
    level: HotelLevel.of(3),
  });
  const budget = new SearchTime(share => share <= 0.8);
  let tick = 0;

  const result = searchPlan(hotel, budget, { moveCap: 0 }, () => tick++);

  assert.equal(result.optimality, "best-found");
  assert.equal(result.actions.length, 1);
  assert.equal(result.metrics!.bestPlanMs, 1);
});

function intermediateHotel(extraRooms = 0): Hotel {
  const stay = Stay.lodgedUntil(GameHour.of(5002 * 24));
  const bedrooms = Array.from({ length: 7 + extraRooms }, (_, index) =>
    aBedroom(String(index), index, index < 2 ? aGuest("resident" + index, { stay }) : null));
  const queue = Array.from({ length: 5 }, (_, index) => aGuest("visitor" + index));
  return new Hotel({ ...aHotel(bedrooms, queue, Inventory.of({ radiator: 1 })), level: HotelLevel.of(3) });
}

/** @spec search.exact-first @spec search.budget @spec panel.diagnostic */
test("the 64,932 layouts get a proof after the heuristic, keeping its plan when interrupted", () => {
  const hotel = intermediateHotel();
  const options = { moveCap: 10 };
  const seed = searchPlan(hotel, SearchTime.UNLIMITED, { ...options, maxDispositions: 0 }, () => 0);
  let checks = 0;
  const interrupted = searchPlan(hotel, new SearchTime(() => ++checks > 2000), options, () => 0);

  assert.equal(interrupted.metrics!.totalDispositions, 64_932);
  assert.equal(interrupted.metrics!.proofLimit, 500_000);
  assert.equal(interrupted.metrics!.stopReason, "budget");
  assert.ok(interrupted.metrics!.dispositions > 0 && interrupted.metrics!.dispositions < 64_932);
  assert.equal(interrupted.optimality, "best-found");
  assert.ok(!Outcome.of(hotel, seed.actions).isBetterThan(Outcome.of(hotel, interrupted.actions)));

  const complete = searchPlan(hotel, SearchTime.UNLIMITED, options, () => 0);
  assert.equal(complete.metrics!.dispositions, 64_932);
  assert.equal(complete.metrics!.stopReason, "proven");
  assert.equal(complete.optimality, "proven");
  assert.deepEqual(complete.actions, seed.actions);
});

/** @spec search.exact-first @spec panel.diagnostic */
test("oversized and coupled hotels and explicit parcel limits still skip proof", () => {
  const hotel = intermediateHotel();
  for (const [basis, options, limit] of [
    [intermediateHotel(3), { moveCap: 10 }, 500_000],
    [hotel.withInventory(Inventory.of({ repairKit: 1 })), { moveCap: 10 }, 50_000],
    [hotel, { moveCap: 10, maxDispositions: 1000 }, 1000],
  ] as const) {
    const plan = searchPlan(basis, SearchTime.UNLIMITED, options, () => 0);

    assert.equal(plan.metrics!.proofLimit, limit);
    assert.equal(plan.metrics!.stopReason, "disposition-limit");
    assert.equal(plan.metrics!.dispositions, 0);
    assert.equal(plan.optimality, "best-found");
  }
});
