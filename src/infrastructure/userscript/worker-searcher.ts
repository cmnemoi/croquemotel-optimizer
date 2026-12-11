import type { FoundPlan, PlanSearcher } from "../../core/application/propose-plan.ts";
import type { Hotel } from "../../core/domain/hotel.ts";
import type { SearchOptions } from "../../core/domain/search.ts";
import type { Duration } from "../../core/domain/values/duration.ts";
import { decodeFoundPlan } from "./plan-codec.ts";
import type { GameAnswers } from "./recording-http.ts";
import type { SearchReply, SearchRequest } from "./worker-search.ts";

/** The little of a Web Worker the searcher uses. */
export type SearchWorker = {
  postMessage(request: SearchRequest): void;
  onmessage: ((event: { data: SearchReply }) => void) | null;
  onerror: ((event: unknown) => void) | null;
};

/** How long past its budget a worker may stay silent before the page searches on its own. */
const SILENCE_MARGIN_MILLISECONDS = 3_000;

type Setup = {
  /** Null when the browser refuses workers. */
  startWorker: () => SearchWorker | null;
  answers: () => GameAnswers;
  tokenRate: () => number;
  budget: () => Duration;
  /** Searches in the page, when the worker cannot. */
  fallback: PlanSearcher;
};

/**
 * Searches in a Web Worker, so that the game goes on running meanwhile. If
 * the browser refuses the worker, if it fails or stays silent, the page
 * searches on its own: slower for the game, but a plan all the same.
 *
 * @spec search.in-worker
 */
export function workerSearcher(setup: Setup): PlanSearcher {
  let worker: SearchWorker | null | undefined;
  let nextId = 0;
  const waiting = new Map<number, { resolve: (found: FoundPlan) => void; reject: (failure: Error) => void }>();
  const started = (): SearchWorker | null => {
    if (worker !== undefined) return worker;
    try {
      worker = setup.startWorker();
    } catch {
      worker = null;
    }
    if (worker) {
      worker.onmessage = ({ data }) => {
        const pending = waiting.get(data.id);
        waiting.delete(data.id);
        if ("found" in data) pending?.resolve(decodeFoundPlan(data.found));
        else pending?.reject(new Error(data.failure));
      };
      worker.onerror = () => {
        worker = null;
        for (const pending of waiting.values()) pending.reject(new Error("The search worker failed"));
        waiting.clear();
      };
    }
    return worker;
  };
  const inWorker = (searching: SearchWorker, hotel: Hotel, options: SearchOptions): Promise<FoundPlan> =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const budget = setup.budget();
      const silence = setTimeout(() => {
        waiting.delete(id);
        reject(new Error("The search worker stayed silent"));
      }, budget.milliseconds + SILENCE_MARGIN_MILLISECONDS);
      const settle = <Value>(done: (value: Value) => void) => (value: Value) => {
        clearTimeout(silence);
        done(value);
      };
      waiting.set(id, { resolve: settle(resolve), reject: settle(reject) });
      searching.postMessage({
        id,
        answers: setup.answers(),
        fingerprint: hotel.fingerprint(),
        tokenRate: setup.tokenRate(),
        budgetMilliseconds: budget.milliseconds,
        moveCap: options.moveCap,
      });
    });
  return async (hotel, options) => {
    const searching = started();
    if (!searching) return setup.fallback(hotel, options);
    try {
      return await inWorker(searching, hotel, options);
    } catch {
      return setup.fallback(hotel, options);
    }
  };
}
