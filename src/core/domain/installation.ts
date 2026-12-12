import { SearchTime } from "./search-time.ts";
import type { Hotel } from "./hotel.ts";
import { greedyInstallations } from "./installation/greedy-installations.ts";
import { installationSearch } from "./installation/installation-search.ts";
import { tableInstallations } from "./installation/table-installations.ts";
import { improves } from "./installation/worth.ts";
import type { Outcome } from "./objective.ts";

/**
 * The installations and uses for these placements: the greedy ones, or
 * those chosen from a table of gains when they are worth more, then
 * bettered by a tabu search on the true values.
 *
 * @spec equip.greedy
 * @spec equip.local-search
 */
export function withInstallations(hotel: Hotel, placed: Outcome, time: SearchTime): Outcome {
  const greedy = greedyInstallations(hotel, placed);
  const tabled = time.isOver() ? null : tableInstallations(hotel, placed, time);
  const completed = tabled && !time.isOver() ? greedyInstallations(hotel, tabled, time) : tabled;
  const seed = completed && improves(completed, greedy) ? completed : greedy;
  return installationSearch(hotel, placed, seed, time);
}
