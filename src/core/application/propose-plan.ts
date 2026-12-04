import type { Hotel } from "../domain/hotel.ts";
import { Outcome } from "../domain/objective.ts";
import type { Action } from "../domain/plan.ts";
import { bestParcel, parcelsWaitingIn, parcelUnlockingQueue, type ParcelSuggestion, type UnlockingParcel } from "../domain/parcel.ts";
import { placementGains } from "../domain/placement-gains.ts";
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
  valueBefore: Money;
  valueAfter: Money;
  predictedSatisfactions: ReadonlyMap<string, Satisfaction>;
  /** What each placement brings to the stay value of the hotel. */
  placementGains: ReadonlyMap<string, Money>;
  /** The parcel a friend should send, once the plan is applied. */
  bestParcel: ParcelSuggestion | null;
  /** A parcel that a plan rebuilt around it would use to place guests this plan leaves waiting; the plan does not count on it. */
  unlockingParcel: UnlockingParcel | null;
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
  return {
    basis: hotel,
    fromCache: false,
    actions: best.actions,
    guaranteedOptimal,
    valueBefore: Outcome.of(hotel, []).value,
    valueAfter: best.value,
    predictedSatisfactions: best.satisfactions,
    placementGains: placementGains(hotel, best.actions),
    bestParcel: bestParcel(hotel.after(best.actions)),
    unlockingParcel: parcelUnlockingQueue(hotel, best, search.isOutOfTime),
    parcelsWaiting: parcelsWaitingIn(hotel.after(best.actions)),
  };
}
