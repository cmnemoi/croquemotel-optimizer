import type { Hotel } from "../domain/hotel.ts";
import { Outcome } from "../domain/objective.ts";
import type { Action } from "../domain/plan.ts";
import { parcelsWaitingIn } from "../domain/parcel.ts";
import type { ParcelSuggestion } from "../domain/parcel-advice.ts";
import type { Optimality } from "../domain/search.ts";
import { DEFAULT_MOVE_CAP, type SearchOptions } from "../domain/search-options.ts";
import type { Duration } from "../domain/values/duration.ts";
import type { Money } from "../domain/values/money.ts";
import type { Satisfaction } from "../domain/values/satisfaction.ts";
import type { HotelGateway } from "./hotel-gateway.ts";
import type { PlanSearcher } from "./search-plan.ts";

/** What the player allows the search: the options, and how long it may run (no limit when absent). */
export type PlanSettings = SearchOptions & { budget?: Duration };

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
  /** How long the search could run when the plan was worked out; null without limit. */
  budget: Duration | null;
  /** By bedroom: what each attention of the plan adds on average. */
  attentionGains: ReadonlyMap<string, Money>;
};

/**
 * @spec panel.plan-cache
 * @spec panel.settings
 */
export async function proposePlan(
  gateway: HotelGateway,
  searcher: PlanSearcher,
  previousPlan?: ProposedPlan,
  settings: PlanSettings = { moveCap: DEFAULT_MOVE_CAP },
): Promise<ProposedPlan> {
  const { budget, ...options } = settings;
  const hotel = await gateway.snapshot();
  if (previousPlan && isStillTheBestFor(hotel, previousPlan, settings)) return { ...previousPlan, basis: hotel, fromCache: true };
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
    budget: budget ?? null,
    attentionGains: attentionGainsIn(hotel, best),
  };
}

/** Nothing the plan depends on changed: neither the hotel, nor what the player allows; and more time would not find better. */
function isStillTheBestFor(hotel: Hotel, plan: ProposedPlan, settings: PlanSettings): boolean {
  return plan.moveCap === settings.moveCap && hotel.planningFingerprint() === plan.basis.planningFingerprint() && hadEnoughTime(plan, settings.budget ?? null);
}

/** A proven plan needs no more time; another one does, when the player now allows more than it had. */
function hadEnoughTime(plan: ProposedPlan, budget: Duration | null): boolean {
  if (plan.optimality === "proven" || plan.budget === null) return true;
  return budget !== null && budget.milliseconds <= plan.budget.milliseconds;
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
