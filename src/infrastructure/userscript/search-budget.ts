import { Duration } from "../../core/domain/values/duration.ts";

/**
 * How long a search may run. The budget starts at the search's first check,
 * not when the player clicked: reading the hotel beforehand costs nothing.
 *
 * @spec search.budget-starts-with-search
 */
export class SearchBudget {
  readonly #duration: Duration;
  readonly #now: () => number;
  #startedAt: number | null = null;

  constructor(duration: Duration, now: () => number = Date.now) {
    this.#duration = duration;
    this.#now = now;
  }

  /** A bound function: the core receives it on its own, detached from the budget. */
  readonly isOutOfTime = (): boolean => this.hasSpent(1);

  /** @spec search.budget */
  readonly hasSpent = (share: number): boolean => {
    this.#startedAt ??= this.#now();
    return Duration.between(this.#startedAt, this.#now()).milliseconds > this.#duration.milliseconds * share;
  };
}
