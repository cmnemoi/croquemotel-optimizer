import type { Hotel } from "../domain/hotel.ts";
import { idealParcel, type ParcelSuggestion } from "../domain/parcel-advice.ts";
import type { Action } from "../domain/plan.ts";
import { searchBestPlan, type Optimality } from "../domain/search.ts";
import { withIdleStaffBackAtReception } from "../domain/staff-work.ts";
import type { SearchOptions } from "../domain/search-options.ts";
import type { SearchTime } from "../domain/search-time.ts";

/**
 * The search and the parcel may use this share of the budget; the rest is
 * left to the greedy installation, which always goes to the end, in the
 * proposed plan and in the plan rebuilt around a parcel.
 */
const SEARCH_SHARE = 0.85;

/** What the search found: everything else in a proposed plan follows from it. */
export type FoundPlan = {
  actions: readonly Action[];
  optimality: Optimality;
  bestParcel: ParcelSuggestion | null;
  parcelSearchFinished: boolean;
};

/** Runs the search, here or elsewhere: in the userscript, a Web Worker keeps the game running meanwhile. */
export type PlanSearcher = (hotel: Hotel, options: SearchOptions) => Promise<FoundPlan>;

/**
 * The plan and the parcel, within the budget; the staff left idle go back
 * to the reception.
 *
 * @spec search.budget
 * @spec staff.back-to-reception
 */
export function searchPlan(hotel: Hotel, budget: SearchTime, options: SearchOptions): FoundPlan {
  const time = budget.first(SEARCH_SHARE);
  const { best, optimality } = searchBestPlan(hotel, time, options);
  const parcel = idealParcel(hotel, best, time, options);
  return { actions: withIdleStaffBackAtReception(best).actions, optimality, bestParcel: parcel.suggestion, parcelSearchFinished: parcel.triedEveryEffect };
}

/** A searcher that runs the search right here, within this budget. */
export function searchingWithin(budget: SearchTime): PlanSearcher {
  return async (hotel, options) => searchPlan(hotel, budget, options);
}
