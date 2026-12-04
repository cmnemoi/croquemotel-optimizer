import assert from "node:assert/strict";
import type { ApplicationView, HotelDriver, ParcelView, PlanView, UnlockingParcelView } from "./hotel-driver.ts";

/** Business language for asking a plan and checking it. */
export class OptimizerDsl {
  readonly #driver: HotelDriver;
  #plan: PlanView | null = null;
  #application: ApplicationView | null = null;

  constructor(driver: HotelDriver) {
    this.#driver = driver;
  }

  async proposesPlan(): Promise<void> {
    this.#plan = await this.#driver.proposePlan();
  }

  async appliesPlan(): Promise<void> {
    this.#application = await this.#driver.applyLastPlan();
    if (this.#application.kind === "outdated") this.#plan = this.#application.newPlan;
  }

  async appliesPlanWithDoubleClick(): Promise<void> {
    this.#application = await this.#driver.applyLastPlanWithDoubleClick();
  }

  async thenPlanValueBeforeIs(expected: number): Promise<void> {
    assert.equal(this.#proposed().valueBefore, expected, "net value of the hotel before the plan, in C€");
  }

  async thenGapIsShownFor(guest: string, gap: { figure: "satisfaction" | "gain"; server: number; computed: number }): Promise<void> {
    assert.deepEqual(this.#proposed().gaps, [{ guest, ...gap }], "gaps with the server shown to the player");
  }

  async thenPlacementGainIs(guest: string, gain: number): Promise<void> {
    assert.equal(this.#proposed().placementGains.get(guest), gain, `what placing ${guest} brings to the hotel over the stay, in C€`);
  }

  async thenBestParcelIs(parcel: ParcelView): Promise<void> {
    assert.deepEqual(this.#proposed().bestParcel, parcel, "the ideal parcel");
  }

  async thenParcelWouldUnlock(parcel: UnlockingParcelView): Promise<void> {
    assert.deepEqual(this.#proposed().unlockingParcel, parcel, "the parcel that would let waiting guests be placed");
  }

  async thenNoParcelUnlocksAnyone(): Promise<void> {
    assert.equal(this.#proposed().unlockingParcel, null, "no parcel should be pointed out for the queue");
  }

  async thenParcelsWaitingAre(count: number): Promise<void> {
    assert.equal(this.#proposed().parcelsWaiting, count, "parcels still waiting once the plan is applied");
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

  async thenPlanIsGuaranteedOptimal(): Promise<void> {
    assert.equal(this.#proposed().guaranteedOptimal, true, "the plan should be guaranteed optimal");
  }

  async thenPlanPlaces(guest: string, room: string): Promise<void> {
    const placement = this.#proposed().actions.find(action => action.kind === "assign" && action.guest === guest);
    assert.deepEqual(placement, { kind: "assign", guest, room }, `${guest} should be placed in ${room}`);
  }

  async thenPlanLeavesWaiting(guest: string): Promise<void> {
    const placement = this.#proposed().actions.find(action => action.kind === "assign" && action.guest === guest);
    assert.equal(placement, undefined, `${guest} should stay in the queue`);
  }

  async thenPlanStartsByCollectingIn(room: string): Promise<void> {
    assert.deepEqual(this.#proposed().actions[0], { kind: "collect", room }, `the plan should first collect in ${room}`);
  }

  async thenPlanValueIs(expected: number): Promise<void> {
    assert.equal(this.#proposed().valueAfter, expected, "net value of the hotel after the plan, in C€");
  }

  async thenPredictedSatisfactionIs(guest: string, expected: number): Promise<void> {
    assert.equal(this.#proposed().predictedSatisfactions.get(guest), expected, `predicted satisfaction of ${guest}`);
  }

  #proposed(): PlanView {
    if (!this.#plan) throw new Error("Ask for a plan first");
    return this.#plan;
  }
}
