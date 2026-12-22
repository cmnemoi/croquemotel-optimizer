import { ItemValuation } from "../../../src/core/domain/item.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import { proposePlan } from "../../../src/core/application/propose-plan.ts";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Lab } from "../../../src/core/domain/lab.ts";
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
test("replay keeps the Institutes under construction or in service; older diagnostics had none", () => {
  const hotel = new Hotel({ ...smallStockedHotel(), labs: [
    new Lab({ id: "private-1", constructionEnd: null, serviceEnd: GameHour.of(5) }),
    new Lab({ id: "private-2", constructionEnd: GameHour.of(8), serviceEnd: null }),
  ] });
  const { labs, ...older } = JSON.parse(JSON.stringify(snapshotForReplay(hotel)));

  assert.deepEqual(labs, [{ id: "L0000", constructionEnd: null, serviceEnd: 5 }, { id: "L0001", constructionEnd: 8, serviceEnd: null }]);
  assert.deepEqual(snapshotForReplay(restoreHotel({ ...older, labs })).labs, labs);
  assert.deepEqual(restoreHotel(older).labs, []);
});

/** @spec panel.diagnostic @spec snapshot.tax */
test("replay keeps what the till has left after the tax; older diagnostics did not say", () => {
  const { moneyAfterTax, ...older } = JSON.parse(JSON.stringify(snapshotForReplay(new Hotel({ ...smallStockedHotel(), moneyAfterTax: Money.of(-40) }))));

  assert.equal(moneyAfterTax, -40);
  assert.equal(restoreHotel({ ...older, moneyAfterTax }).moneyAfterTax!.amount, -40);
  assert.equal(restoreHotel(older).moneyAfterTax, null);
});

/** @spec panel.diagnostic */
test("the plan, parcel and purchase are timed separately and each search starts with fresh counters", () => {
  const hotel = smallStockedHotel();
  const readings = [10, 30, 35, 42];
  const options = { moveCap: 0, maxDispositions: 0 };
  const plan = searchPlan(hotel, SearchTime.SPENT, options, () => readings.shift()!);

  assert.equal(plan.metrics?.planMs, 20);
  assert.equal(plan.metrics?.parcelMs, 5);
  assert.equal(plan.metrics?.purchaseMs, 7);
  assert.equal(plan.metrics?.dispositions, 0);
});

/** @spec panel.diagnostic */
test("the cached report retains the original inputs, timings and execution mode without exporting the server response", async () => {
  const hotel = aHotel([aBedroom("private-room", 0)], [aGuest("private-guest")]);
  const gateway = new InMemoryHotelGateway(hotel);
  const settings = { budget: Duration.ofSeconds(15), moveCap: 1, tokenRate: 3, buys: true };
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
  assert.equal(report.settings.buys, true);
  assert.equal(report.hotel.waitingGuests.length, 1);
  assert.equal(report.hotel.bedrooms[0].guest, null);
  assert.equal(report.actionCount, 1);
  assert.equal(report.purchaseSearchFinished, true);
  assert.match(diagnosticReport(cached, "1.2.3").lines.join("\n"), / · colis \d+ ms · achat \d+ ms/);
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
      ...base, level: HotelLevel.of(scenario.level), inventory: Inventory.of({ present: 1 }), valuation: ItemValuation.atRate(Money.of(3)),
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
