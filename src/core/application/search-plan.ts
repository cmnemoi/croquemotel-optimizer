import type { Hotel } from "../domain/hotel.ts";
import { sacrificesAfter } from "../domain/lab-sacrifice.ts";
import { idealParcel, type ParcelSuggestion } from "../domain/parcel-advice.ts";
import type { Action } from "../domain/plan.ts";
import { canBuyAnything, withPurchases } from "../domain/purchases.ts";
import { searchBestPlan, type Optimality } from "../domain/search.ts";
import type { ProofCounts, SearchOptions } from "../domain/search-options.ts";
import type { SearchTime } from "../domain/search-time.ts";

/**
 * The search, the parcel and the purchase may use this share of the budget;
 * the rest is left to the greedy installation, which always goes to the end,
 * in the proposed plan and in the plans rebuilt around a parcel or an item.
 */
const SEARCH_SHARE = 0.85;

/** With tokens to spend, the share of the search's time left to the plan before purchases rebuild it. */
const PLACEMENT_SHARE_WHEN_BUYING = 0.5;

/** What the search found: everything else in a proposed plan follows from it. */
export type SearchMetrics = ProofCounts & { bestPlanMs: number; planMs: number; parcelMs: number; purchaseMs: number };
export type FoundPlan = {
  metrics?: SearchMetrics;
  execution?: "worker" | "fallback";
  workerWaitMs?: number;
  actions: readonly Action[];
  optimality: Optimality;
  bestParcel: ParcelSuggestion | null;
  parcelSearchFinished: boolean;
  /** Whether every item worth trying was tried before the budget ran out. */
  purchaseSearchFinished: boolean;
};

/** Runs the search, here or elsewhere: in the userscript, a Web Worker keeps the game running meanwhile. */
export type PlanSearcher = (hotel: Hotel, options: SearchOptions, preview?: (plan: FoundPlan) => void) => Promise<FoundPlan>;

/**
 * The plan, the parcel and the purchases, within the budget. The purchases
 * come first in the plan, the sacrifices last: they change neither the
 * placements nor the parcel.
 *
 * @spec search.budget
 * @spec purchase.opt-in
 */
export function searchPlan(hotel: Hotel, budget: SearchTime, options: SearchOptions, now?: () => number, preview?: (plan: FoundPlan) => void): FoundPlan {
  const time = budget.first(SEARCH_SHARE);
  const counts = { dispositions: 0, localEvaluations: 0, cacheHits: 0 };
  const start = now?.() ?? 0;
  // Time the incumbent entering proof and each improvement. A heuristic
  // result is available when the heuristic returns, including after fallback.
  let incumbentAt: number | undefined;
  const onProofBest = () => { incumbentAt = now?.(); };
  const buys = options.buys === true && canBuyAnything(hotel);
  const placing = buys ? time.first(PLACEMENT_SHARE_WHEN_BUYING) : time;
  const { best, optimality } = searchBestPlan(hotel, placing, now ? { ...options, counts, onProofBest } : options);
  const placed = now?.() ?? 0;
  preview?.({ actions: best.actions, optimality, bestParcel: null, parcelSearchFinished: false, purchaseSearchFinished: false });
  const parcel = idealParcel(hotel, best, time, options);
  const parcelDone = now?.() ?? 0;
  const purchased = buys ? withPurchases(hotel, best, time, options, PLACEMENT_SHARE_WHEN_BUYING) : { best, triedEveryCandidate: true };
  const bestPlanMs = (incumbentAt ?? placed) - start;
  const metrics = now ? { ...counts, bestPlanMs, planMs: placed - start, parcelMs: parcelDone - placed, purchaseMs: now() - parcelDone } : undefined;
  return {
    metrics, actions: [...purchased.best.actions, ...sacrificesAfter(hotel, purchased.best.actions)], optimality,
    bestParcel: parcel.suggestion, parcelSearchFinished: parcel.triedEveryEffect,
    purchaseSearchFinished: purchased.triedEveryCandidate,
  };
}

/** A searcher that runs the search right here, within this budget. */
export function searchingWithin(budget: SearchTime, now?: () => number): PlanSearcher {
  return async (hotel, options) => searchPlan(hotel, budget, options, now);
}
