import type { Hotel } from "../domain/hotel.ts";
import { Outcome } from "../domain/objective.ts";
import type { Action } from "../domain/plan.ts";
import { idealParcel, parcelsWaitingIn, type ParcelSuggestion } from "../domain/parcel.ts";
import { searchBestPlan } from "../domain/search.ts";
import type { Money } from "../domain/values/money.ts";
import type { Satisfaction } from "../domain/values/satisfaction.ts";
import type { HotelGateway } from "./hotel-gateway.ts";

export type ProposedPlan = {
  /** The latest snapshot on which the plan is valid. */
  basis: Hotel;
  fromCache: boolean;
  actions: readonly Action[];
  guaranteedOptimal: boolean;
  revenueBefore: Money;
  revenueAfter: Money;
  predictedSatisfactions: ReadonlyMap<string, Satisfaction>;
  /** The parcel a friend should send; when it lets waiting guests in, it needs another plan, which this one does not count on. */
  bestParcel: ParcelSuggestion | null;
  /** False when the budget ran out before every parcel could be tried. */
  parcelSearchFinished: boolean;
  /** Parcels still waiting in the queue once the plan is applied. */
  parcelsWaiting: number;
};

/** @spec panel.plan-cache */
export async function proposePlan(
  gateway: HotelGateway,
  search: { isOutOfTime: () => boolean },
  previousPlan?: ProposedPlan,
): Promise<ProposedPlan> {
  const hotel = await gateway.snapshot();
  if (previousPlan && hotel.planningFingerprint() === previousPlan.basis.planningFingerprint()) {
    return { ...previousPlan, basis: hotel, fromCache: true };
  }
  const { best, guaranteedOptimal } = searchBestPlan(hotel, search.isOutOfTime);
  const parcel = idealParcel(hotel, best, search.isOutOfTime);
  return {
    basis: hotel,
    fromCache: false,
    actions: best.actions,
    guaranteedOptimal,
    revenueBefore: Outcome.of(hotel, []).revenue,
    revenueAfter: best.revenue,
    predictedSatisfactions: best.satisfactions,
    bestParcel: parcel.suggestion,
    parcelSearchFinished: parcel.triedEveryEffect,
    parcelsWaiting: parcelsWaitingIn(hotel.after(best.actions)),
  };
}
