import type { Hotel } from "../domain/hotel.ts";
import { Outcome } from "../domain/objective.ts";
import type { Action } from "../domain/plan.ts";
import { idealParcel, parcelsWaitingIn, type ParcelSuggestion } from "../domain/parcel.ts";
import { DEFAULT_MOVE_CAP, searchBestPlan, type Optimality, type SearchOptions } from "../domain/search.ts";
import type { Money } from "../domain/values/money.ts";
import type { Satisfaction } from "../domain/values/satisfaction.ts";
import type { HotelGateway } from "./hotel-gateway.ts";
import type { TimeBudget } from "./time-budget.ts";

export type ProposedPlan = {
  /** The latest snapshot on which the plan is valid. */
  basis: Hotel;
  fromCache: boolean;
  actions: readonly Action[];
  optimality: Optimality;
  revenueBefore: Money;
  revenueAfter: Money;
  /** What the departures will cost once the plan is applied: repairs and lost equipment. */
  departureCosts: Money;
  predictedSatisfactions: ReadonlyMap<string, Satisfaction>;
  /** The parcel a friend should send; when it lets waiting guests in, it needs another plan, which this one does not count on. */
  bestParcel: ParcelSuggestion | null;
  /** False when the budget ran out before every parcel could be tried. */
  parcelSearchFinished: boolean;
  /** Parcels still waiting in the queue once the plan is applied. */
  parcelsWaiting: number;
  /** The most moves the player allowed when the plan was worked out. */
  moveCap: number;
};

/**
 * The placements and the parcel may use this share of the budget; the rest
 * is left to installing the equipment, which always goes to the end, in the
 * proposed plan and in the plan rebuilt around a parcel.
 */
const SEARCH_SHARE = 0.85;

/**
 * @spec panel.plan-cache
 * @spec panel.settings
 * @spec search.budget
 */
export async function proposePlan(
  gateway: HotelGateway,
  search: TimeBudget,
  previousPlan?: ProposedPlan,
  options: SearchOptions = { moveCap: DEFAULT_MOVE_CAP },
): Promise<ProposedPlan> {
  const hotel = await gateway.snapshot();
  if (previousPlan && previousPlan.moveCap === options.moveCap && hotel.planningFingerprint() === previousPlan.basis.planningFingerprint()) {
    return { ...previousPlan, basis: hotel, fromCache: true };
  }
  const isOutOfTime = () => search.hasSpent(SEARCH_SHARE);
  const { best, optimality } = searchBestPlan(hotel, isOutOfTime, options);
  const parcel = idealParcel(hotel, best, isOutOfTime, options);
  return {
    basis: hotel,
    fromCache: false,
    actions: best.actions,
    optimality,
    revenueBefore: Outcome.of(hotel, []).revenue,
    revenueAfter: best.revenue,
    departureCosts: best.departureCosts,
    predictedSatisfactions: best.satisfactions,
    bestParcel: parcel.suggestion,
    parcelSearchFinished: parcel.triedEveryEffect,
    parcelsWaiting: parcelsWaitingIn(hotel.after(best.actions)),
    moveCap: options.moveCap,
  };
}
