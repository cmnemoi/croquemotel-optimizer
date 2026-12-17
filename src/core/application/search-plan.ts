import type { Hotel } from "../domain/hotel.ts";
import { idealParcel, type ParcelSuggestion } from "../domain/parcel-advice.ts";
import type { Action } from "../domain/plan.ts";
import { searchBestPlan, type Optimality } from "../domain/search.ts";
import type { ProofCounts, SearchOptions } from "../domain/search-options.ts";
import type { SearchTime } from "../domain/search-time.ts";

/**
 * The search and the parcel may use this share of the budget; the rest is
 * left to the greedy installation, which always goes to the end, in the
 * proposed plan and in the plan rebuilt around a parcel.
 */
const SEARCH_SHARE = 0.85;

/** What the search found: everything else in a proposed plan follows from it. */
export type SearchMetrics = ProofCounts & {
  totalDispositions: number;
  proofLimit: number;
  stopReason: "proven" | "budget" | "disposition-limit";
  bestPlanMs: number;
  planMs: number;
  parcelMs: number;
};
export type FoundPlan = {
  metrics?: SearchMetrics;
  execution?: "worker" | "fallback";
  workerWaitMs?: number;
  actions: readonly Action[];
  optimality: Optimality;
  bestParcel: ParcelSuggestion | null;
  parcelSearchFinished: boolean;
};

/** Runs the search, here or elsewhere: in the userscript, a Web Worker keeps the game running meanwhile. */
export type PlanSearcher = (hotel: Hotel, options: SearchOptions, preview?: (plan: FoundPlan) => void) => Promise<FoundPlan>;

/**
 * The plan and the parcel, within the budget.
 *
 * @spec search.budget
 */
export function searchPlan(hotel: Hotel, budget: SearchTime, options: SearchOptions, now?: () => number, preview?: (plan: FoundPlan) => void): FoundPlan {
  const time = budget.first(SEARCH_SHARE);
  const counts = { dispositions: 0, localEvaluations: 0, cacheHits: 0 };
  const start = now?.() ?? 0;
  // Time the incumbent entering proof and each improvement. A heuristic
  // result is available when the heuristic returns, including after fallback.
  let incumbentAt: number | undefined;
  const onProofBest = () => { incumbentAt = now?.(); };
  const { best, optimality, totalDispositions, proofLimit, stopReason } = searchBestPlan(hotel, time, now ? { ...options, counts, onProofBest } : options);
  const placed = now?.() ?? 0;
  preview?.({ actions: best.actions, optimality, bestParcel: null, parcelSearchFinished: false });
  const parcel = idealParcel(hotel, best, time, options);
  const bestPlanMs = (incumbentAt ?? placed) - start;
  const metrics = now ? { ...counts, totalDispositions, proofLimit, stopReason, bestPlanMs, planMs: placed - start, parcelMs: now() - placed } : undefined;
  return { metrics, actions: best.actions, optimality, bestParcel: parcel.suggestion, parcelSearchFinished: parcel.triedEveryEffect };
}

/** A searcher that runs the search right here, within this budget. */
export function searchingWithin(budget: SearchTime, now?: () => number): PlanSearcher {
  return async (hotel, options) => searchPlan(hotel, budget, options, now);
}
