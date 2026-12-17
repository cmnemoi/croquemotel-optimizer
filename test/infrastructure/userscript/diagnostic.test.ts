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
