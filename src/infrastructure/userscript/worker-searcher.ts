import type { FoundPlan, PlanSearcher } from "../../core/application/search-plan.ts";
import type { Hotel } from "../../core/domain/hotel.ts";
import type { SearchOptions } from "../../core/domain/search-options.ts";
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
  const worker = new LazyWorker(setup);
  return async (hotel, options, preview) => {
    const started = performance.now();
    try {
      const plan = await worker.search(hotel, options, preview);
      return { ...plan, execution: "worker" };
    } catch {
      const workerWaitMs = performance.now() - started;
      return { ...await setup.fallback(hotel, options), execution: "fallback", workerWaitMs };
    }
  };
}

type PendingSearch = { preview?: (plan: FoundPlan) => void; resolve: (found: FoundPlan) => void; reject: (failure: Error) => void };

/** The worker, started at the first search and given up for good once it fails. */
class LazyWorker {
  readonly #setup: Setup;
  readonly #pending = new Map<number, PendingSearch>();
  /** Undefined before the first search; null when the browser refused it or it failed. */
  #worker: SearchWorker | null | undefined;
  #nextId = 0;

  constructor(setup: Setup) {
    this.#setup = setup;
  }

  /** Rejects when there is no worker, when it fails or stays silent. */
  search(hotel: Hotel, options: SearchOptions, preview?: (plan: FoundPlan) => void): Promise<FoundPlan> {
    const worker = this.#started();
    if (!worker) return Promise.reject(new Error("No search worker"));
    return new Promise((resolve, reject) => {
      const id = this.#nextId++;
      const budget = this.#setup.budget();
      const silence = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error("The search worker stayed silent"));
      }, budget.milliseconds + SILENCE_MARGIN_MILLISECONDS);
      const settle =
        <Value>(done: (value: Value) => void) =>
        (value: Value) => {
          clearTimeout(silence);
          done(value);
        };
      this.#pending.set(id, { preview, resolve: settle(resolve), reject: settle(reject) });
      worker.postMessage({
        id,
        answers: this.#setup.answers(),
        fingerprint: hotel.fingerprint(),
        tokenRate: this.#setup.tokenRate(),
        budgetMilliseconds: budget.milliseconds,
        moveCap: options.moveCap,
        buys: options.buys === true,
      });
    });
  }

  #started(): SearchWorker | null {
    if (this.#worker !== undefined) return this.#worker;
    try {
      this.#worker = this.#setup.startWorker();
    } catch {
      this.#worker = null;
    }
    if (this.#worker) this.#listenTo(this.#worker);
    return this.#worker;
  }

  #listenTo(worker: SearchWorker): void {
    worker.onmessage = ({ data: reply }) => {
      const search = this.#pending.get(reply.id);
      if ("preview" in reply) return search?.preview?.(decodeFoundPlan(reply.preview));
      this.#pending.delete(reply.id);
      if ("found" in reply) search?.resolve(decodeFoundPlan(reply.found));
      else search?.reject(new Error(reply.failure));
    };
    worker.onerror = () => {
      this.#worker = null;
      for (const search of this.#pending.values()) search.reject(new Error("The search worker failed"));
      this.#pending.clear();
    };
  }
}
