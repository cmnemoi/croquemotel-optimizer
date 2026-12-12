import type { Hotel } from "../domain/hotel.ts";
import { Outcome } from "../domain/objective.ts";
import type { Action } from "../domain/plan.ts";
import { idealParcel, parcelsWaitingIn, type ParcelSuggestion } from "../domain/parcel.ts";
import { searchBestPlan, type Optimality } from "../domain/search.ts";
import { DEFAULT_MOVE_CAP, type SearchOptions } from "../domain/search-options.ts";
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
  /** By bedroom: what each attention of the plan adds on average. */
  attentionGains: ReadonlyMap<string, Money>;
};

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
 * The plan and the parcel, within the budget.
 *
 * @spec search.budget
 */
export function searchPlan(hotel: Hotel, search: TimeBudget, options: SearchOptions): FoundPlan {
  const hasSpent = (share = 1) => search.hasSpent(SEARCH_SHARE * share);
  const isOutOfTime = () => hasSpent();
  const { best, optimality } = searchBestPlan(hotel, hasSpent, options);
  const parcel = idealParcel(hotel, best, isOutOfTime, options);
  return { actions: best.actions, optimality, bestParcel: parcel.suggestion, parcelSearchFinished: parcel.triedEveryEffect };
}

/** A searcher that runs the search right here, within this budget. */
export function searchingWithin(search: TimeBudget): PlanSearcher {
  return async (hotel, options) => searchPlan(hotel, search, options);
}

/**
 * @spec panel.plan-cache
 * @spec panel.settings
 */
export async function proposePlan(
  gateway: HotelGateway,
  searcher: PlanSearcher,
  previousPlan?: ProposedPlan,
  options: SearchOptions = { moveCap: DEFAULT_MOVE_CAP },
): Promise<ProposedPlan> {
  const hotel = await gateway.snapshot();
  if (previousPlan && isStillTheBestFor(hotel, previousPlan, options)) return { ...previousPlan, basis: hotel, fromCache: true };
  const found = await searcher(hotel, options);
  const best = Outcome.of(hotel, found.actions);
  return {
    basis: hotel,
    fromCache: false,
    actions: found.actions,
    optimality: found.optimality,
    revenueBefore: Outcome.of(hotel, []).revenue,
    revenueAfter: best.revenue,
    departureCosts: best.departureCosts,
    predictedSatisfactions: best.satisfactions,
    bestParcel: found.bestParcel,
    parcelSearchFinished: found.parcelSearchFinished,
    parcelsWaiting: parcelsWaitingIn(hotel.after(found.actions)),
    moveCap: options.moveCap,
    attentionGains: attentionGainsIn(hotel, best),
  };
}

/** Nothing the plan depends on changed: neither the hotel, nor what the player allows. */
function isStillTheBestFor(hotel: Hotel, plan: ProposedPlan, options: SearchOptions): boolean {
  return plan.moveCap === options.moveCap && hotel.planningFingerprint() === plan.basis.planningFingerprint();
}

/**
 * What each attention adds to the plan on average: the plan's value with it,
 * less the value of the same plan without it.
 *
 * @spec panel.attend-label
 */
function attentionGainsIn(hotel: Hotel, plan: Outcome): ReadonlyMap<string, Money> {
  return new Map(
    plan.actions
      .filter(action => action.kind === "attend")
      .map(attention => [attention.bedroomId, plan.value.minus(Outcome.of(hotel, plan.actions.filter(action => action !== attention)).value)]),
  );
}
