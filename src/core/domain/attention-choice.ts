import { mayAttend } from "./attention.ts";
import type { Hotel } from "./hotel.ts";
import type { Outcome } from "./objective.ts";
import { AttendAction } from "./plan.ts";

/**
 * The attentions worth most on average, one per idle staff member, after
 * every other action: each priced on its own, then kept in that order as
 * long as it still adds to the plan.
 *
 * @spec attend.best-expected
 * @spec attend.idle-staff
 * @spec attend.too-late
 */
export function withAttentions(hotel: Hotel, outcome: Outcome): Outcome {
  const reached = outcome.reached;
  if (reached.idleStaff === 0) return outcome;
  const gains = reached
    .occupiedBedrooms()
    .filter(bedroom => mayAttend(bedroom, reached))
    .map(bedroom => {
      const action = new AttendAction(bedroom.id);
      return { action, gain: outcome.then(action).value.minus(outcome.value).amount };
    })
    .filter(({ gain }) => gain > 0)
    .sort((first, second) => second.gain - first.gain);
  let best = outcome;
  for (const { action } of gains) {
    if (best.reached.idleStaff === 0) break;
    const candidate = best.then(action);
    if (candidate.value.isGreaterThan(best.value)) best = candidate;
  }
  return best;
}
