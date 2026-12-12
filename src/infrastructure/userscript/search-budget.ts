import { SearchTime } from "../../core/domain/search-time.ts";
import { Duration } from "../../core/domain/values/duration.ts";

/**
 * The time a search may take, on this clock. It starts at the search's
 * first check, not when the player clicked: reading the hotel beforehand
 * costs nothing.
 *
 * @spec search.budget-starts-with-search
 * @spec search.budget
 */
export function searchTimeWithin(budget: Duration, now: () => number = Date.now): SearchTime {
  let startedAt: number | null = null;
  return new SearchTime(share => {
    startedAt ??= now();
    return Duration.between(startedAt, now()).milliseconds > budget.milliseconds * share;
  });
}
