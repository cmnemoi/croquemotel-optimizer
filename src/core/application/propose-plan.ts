import type { Hotel } from "../domain/hotel.ts";
import { sacrificeCostsIn } from "../domain/lab-sacrifice.ts";
import { Outcome } from "../domain/objective.ts";
import type { Action } from "../domain/plan.ts";
import { parcelsWaitingIn } from "../domain/parcel.ts";
import type { ParcelSuggestion } from "../domain/parcel-advice.ts";
import type { PurchaseSuggestion } from "../domain/purchase-advice.ts";
import type { Optimality } from "../domain/search.ts";
import { DEFAULT_MOVE_CAP, type SearchOptions } from "../domain/search-options.ts";
import type { Duration } from "../domain/values/duration.ts";
import type { Money } from "../domain/values/money.ts";
import type { Satisfaction } from "../domain/values/satisfaction.ts";
import type { HotelGateway } from "./hotel-gateway.ts";
import type { FoundPlan, PlanSearcher, SearchMetrics } from "./search-plan.ts";

/**
 * Every setting the player chose for the plan: the search options, how long
 * the search may run (no limit when absent), what a token is worth.
 */
export type PlanSettings = SearchOptions & { budget?: Duration; tokenRate?: number };

export type ProposedPlan = {
  /** The latest snapshot on which the plan is valid. */
  basis: Hotel;
  diagnostic?: {
    basis: Hotel;
    readMs: number;
    totalMs: number;
    metrics: SearchMetrics;
    execution: "worker" | "fallback";
    workerWaitMs: number;
  };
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
  /** The Supermarket item that tonight's placements would use best; the plan does not count on it. */
  bestPurchase: PurchaseSuggestion | null;
  /** False when the budget ran out before every item could be tried. */
  purchaseSearchFinished: boolean;
  /** The settings the plan was worked out with. */
  settings: PlanSettings;
  /** By bedroom: what each attention of the plan adds on average. */
  attentionGains: ReadonlyMap<string, Money>;
  /** By guest sacrificed: what the other guests' trouble costs on average. */
  sacrificeCosts: ReadonlyMap<string, Money>;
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
  now?: () => number,
  preview?: (plan: ProposedPlan) => void,
): Promise<ProposedPlan> {
  const { budget: _budget, tokenRate: _tokenRate, ...options } = settings;
  const started = now?.() ?? 0;
  const hotel = await gateway.snapshot();
  const readMs = (now?.() ?? 0) - started;
  if (previousPlan && isStillTheBestFor(hotel, previousPlan, settings)) return { ...previousPlan, basis: hotel, fromCache: true };
  const found = await searcher(hotel, options, preview ? partial => preview(proposal(hotel, settings, partial)) : undefined);
  const plan = proposal(hotel, settings, found);
  if (now && found.metrics && found.execution) {
    plan.diagnostic = {
      basis: hotel, readMs, totalMs: now() - started, metrics: found.metrics,
      execution: found.execution, workerWaitMs: found.workerWaitMs ?? 0,
    };
  }
  return plan;
}

function proposal(hotel: Hotel, settings: PlanSettings, found: FoundPlan): ProposedPlan {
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
    bestPurchase: found.bestPurchase,
    purchaseSearchFinished: found.purchaseSearchFinished,
    settings,
    attentionGains: attentionGainsIn(hotel, best),
    sacrificeCosts: sacrificeCostsIn(hotel, found.actions),
  };
}

/** Nothing the plan depends on changed: neither the hotel, nor any setting. */
function isStillTheBestFor(hotel: Hotel, plan: ProposedPlan, settings: PlanSettings): boolean {
  return contentOf(settings) === contentOf(plan.settings) && hotel.planningFingerprint() === plan.basis.planningFingerprint();
}

/** The settings as text, whatever the order they were given in: two equal settings give the same text. */
function contentOf(settings: PlanSettings): string {
  const given = Object.entries(settings).filter(([, value]) => value !== undefined);
  return JSON.stringify(given.toSorted(([first], [second]) => first.localeCompare(second)));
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
