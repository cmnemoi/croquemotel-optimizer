import assert from "node:assert/strict";
import type { Equipment } from "../../src/core/domain/equipment.ts";
import type { Item, UsableItem } from "../../src/core/domain/item.ts";
import type { ApplicationView, HotelDriver, ParcelView, PlannedAction, PlanView, SearchSettingsView } from "./hotel-driver.ts";

/** Business language for asking a plan and checking it. */
export class OptimizerDsl {
  readonly #driver: HotelDriver;
  #plan: PlanView | null = null;
  #application: ApplicationView | null = null;
  #serviceStatus = "";

  constructor(driver: HotelDriver) {
    this.#driver = driver;
  }

  async proposesPlan(): Promise<void> {
    this.#plan = await this.#driver.proposePlan();
  }

  async setsTokenRate(rate: number): Promise<void> {
    await this.#driver.setTokenRate(rate);
  }

  async setsSearchBudget(seconds: number): Promise<void> {
    await this.#driver.setSearchBudget(seconds);
  }

  async setsMoveCap(moves: number): Promise<void> {
    await this.#driver.setMoveCap(moves);
  }

  async allowsPurchases(): Promise<void> {
    await this.#driver.setBuys(true);
  }

  async forbidsPurchases(): Promise<void> {
    await this.#driver.setBuys(false);
  }

  async allowsRoomService(): Promise<void> {
    this.#serviceStatus = await this.#driver.allowRoomService();
  }

  async thenServiceStatusSays(expected: string): Promise<void> {
    assert.ok(this.#serviceStatus.includes(expected), `the panel should say "${expected}"; it says: ${this.#serviceStatus}`);
  }

  async thenSearchSettingsShownAre(expected: SearchSettingsView): Promise<void> {
    assert.deepEqual(await this.#driver.shownSearchSettings(), expected, "search settings shown in the panel");
  }

  async thenSearchRanInAWorker(): Promise<void> {
    assert.ok((await this.#driver.runningWorkers()) > 0, "the search should run in a Web Worker");
  }

  async revisitsGame(): Promise<void> {
    await this.#driver.revisitGame();
  }

  async thenTokenRateShownIs(expected: number): Promise<void> {
    assert.equal(await this.#driver.shownTokenRate(), expected, "token rate shown in the panel, in C€");
  }

  async appliesPlan(): Promise<void> {
    this.#application = await this.#driver.applyLastPlan();
    if (this.#application.kind === "outdated") this.#plan = this.#application.newPlan;
  }

  async appliesPlanWithDoubleClick(): Promise<void> {
    this.#application = await this.#driver.applyLastPlanWithDoubleClick();
  }

  async thenPlanValueBeforeIs(expected: number): Promise<void> {
    assert.equal(this.#proposed().valueBefore, expected, "revenue left before the plan, in C€");
  }

  async thenGapIsShownFor(guest: string, gap: { figure: "satisfaction" | "gain"; server: number; computed: number }): Promise<void> {
    assert.deepEqual(this.#proposed().gaps, [{ guest, ...gap }], "gaps with the server shown to the player");
  }

  async thenBestParcelIs(parcel: Omit<ParcelView, "unlocks"> & Partial<Pick<ParcelView, "unlocks">>): Promise<void> {
    assert.deepEqual(this.#proposed().bestParcel, { unlocks: [], ...parcel }, "the ideal parcel");
  }

  async thenParcelsWaitingAre(count: number): Promise<void> {
    assert.equal(this.#proposed().parcelsWaiting, count, "parcels still waiting once the plan is applied");
  }

  async thenPlanBuys(items: Item[]): Promise<void> {
    const bought = this.#proposed().actions.flatMap(action => (action.kind === "buy" ? [action.item] : []));
    assert.deepEqual(bought, items, "what the plan buys");
  }

  async thenNoParcelIsSuggested(): Promise<void> {
    assert.equal(this.#proposed().bestParcel, null, "no parcel should be suggested");
  }

  async thenSearchTimeIsShown(): Promise<void> {
    assert.equal(this.#proposed().searchTimeShown, true, "the panel should say how long the search took");
  }

  async thenCacheHitIsShown(): Promise<void> {
    assert.equal(this.#proposed().cacheHitShown, true, "the panel should say the plan came from the cache");
  }

  async thenApplyButtonSays(label: string): Promise<void> {
    assert.equal(this.#proposed().applyButton, label, "label of the apply button");
  }

  async thenNoGapIsShown(): Promise<void> {
    assert.deepEqual(this.#proposed().gaps, [], "no gap with the server should be shown");
  }

  async thenApplicationSucceeded(): Promise<void> {
    assert.deepEqual(this.#applied(), { kind: "applied" });
  }

  async thenApplicationStoppedOn(guest: string, reason: string, already: { placed: string[] }): Promise<void> {
    const application = this.#applied();
    assert.equal(application.kind, "refused", "the application should have stopped on a refusal");
    if (application.kind !== "refused") return;
    assert.equal(application.refusedGuest, guest, "refused guest");
    assert.equal(application.reason, reason, "message shown to the player");
    const placed = application.done.flatMap(action => (action.kind === "assign" ? [action.guest] : []));
    assert.deepEqual(placed, already.placed, "guests placed before the refusal");
  }

  async thenPlanWasOutdated(): Promise<void> {
    assert.equal(this.#applied().kind, "outdated", "the plan should have been recomputed instead of applied");
  }

  #applied(): ApplicationView {
    if (!this.#application) throw new Error("Apply a plan first");
    return this.#application;
  }

  async thenPlanHasNoAction(): Promise<void> {
    assert.deepEqual(this.#proposed().actions, [], "the plan should do nothing");
  }

  async thenPlanIsOptimal(): Promise<void> {
    assert.equal(this.#proposed().optimality, "proven", "the plan should be said optimal");
  }

  async thenPlanIsOnlyTheBestFound(): Promise<void> {
    assert.equal(this.#proposed().optimality, "best-found", "the plan should be the best found, without a guarantee");
  }

  async thenPlanIs(actions: PlannedAction[]): Promise<void> {
    assert.deepEqual(this.#proposed().actions, actions, "the plan's actions, in order");
  }

  async thenPlanEquips(room: string, equipment: Equipment[]): Promise<void> {
    const placed = this.#proposed().actions.flatMap(action => (action.kind === "equip" && action.room === room ? [action.equipment] : []));
    assert.deepEqual(placed, equipment, `equipment the plan places in ${room}`);
  }

  async thenPlanEquipsNothing(): Promise<void> {
    const equips = this.#proposed().actions.filter(action => action.kind === "equip");
    assert.deepEqual(equips, [], "the plan should place no equipment");
  }

  async thenPlanUses(item: UsableItem, rooms: string[]): Promise<void> {
    const used = this.#proposed().actions.flatMap(action => (action.kind === "use" && action.item === item ? [action.room] : []));
    assert.deepEqual(used, rooms, `bedrooms where the plan uses ${item}`);
  }

  async thenPlanUsesNothing(): Promise<void> {
    const uses = this.#proposed().actions.filter(action => action.kind === "use");
    assert.deepEqual(uses, [], "the plan should use no item");
  }

  async thenPlanPlaces(guest: string, room: string): Promise<void> {
    const placement = this.#proposed().actions.find(action => action.kind === "assign" && action.guest === guest);
    assert.deepEqual(placement, { kind: "assign", guest, room }, `${guest} should be placed in ${room}`);
  }

  async thenPlanMoves(guest: string, room: string): Promise<void> {
    const moves = this.#proposed().actions.filter(action => action.kind === "move").filter(action => action.guest === guest);
    assert.equal(moves.at(-1)?.room, room, `last bedroom the plan moves ${guest} to`);
  }

  async thenPlanHasMoves(count: number): Promise<void> {
    assert.equal(this.#proposed().actions.filter(action => action.kind === "move").length, count, "moves in the plan");
  }

  async thenPlanMovesNobody(): Promise<void> {
    const moves = this.#proposed().actions.filter(action => action.kind === "move");
    assert.deepEqual(moves, [], "the plan should move nobody");
  }

  async thenPlanLeavesWaiting(guest: string): Promise<void> {
    const placement = this.#proposed().actions.find(action => action.kind === "assign" && action.guest === guest);
    assert.equal(placement, undefined, `${guest} should stay in the queue`);
  }

  async thenPlanSacrifices(sacrifices: Array<{ guest: string; lab: string; cost: number }>): Promise<void> {
    const planned = this.#proposed().actions.filter(action => action.kind === "sacrifice");
    assert.deepEqual(planned, sacrifices.map(sacrifice => ({ kind: "sacrifice", ...sacrifice })), "the plan's sacrifices");
  }

  async thenPlanSacrificesNobody(): Promise<void> {
    await this.thenPlanSacrifices([]);
  }

  async thenPlanStartsByCollectingIn(room: string): Promise<void> {
    assert.deepEqual(this.#proposed().actions[0], { kind: "collect", room }, `the plan should first collect in ${room}`);
  }

  async thenPlanValueIs(expected: number): Promise<void> {
    assert.equal(this.#proposed().valueAfter, expected, "revenue left after the plan, in C€");
  }

  async thenDepartureCostsAre(expected: number): Promise<void> {
    assert.equal(this.#proposed().departureCosts, expected, "departure costs expected once the plan is applied, in C€");
  }

  async thenPredictedSatisfactionIs(guest: string, expected: number): Promise<void> {
    assert.equal(this.#proposed().predictedSatisfactions.get(guest), expected, `predicted satisfaction of ${guest}`);
  }

  #proposed(): PlanView {
    if (!this.#plan) throw new Error("Ask for a plan first");
    return this.#plan;
  }
}
