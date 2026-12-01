import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import type { Action } from "./plan.ts";
import type { Money } from "./values/money.ts";

/**
 * What each placement of the plan brings to the stay value of the hotel: the
 * value with the whole plan, minus the value with the plan without that
 * placement. A parcel pays nothing, yet it is worth what its neighbours gain.
 *
 * @spec panel.placement-gain
 */
export function placementGains(hotel: Hotel, actions: readonly Action[]): Map<string, Money> {
  const withWholePlan = Outcome.of(hotel, actions).value;
  return new Map(
    actions.flatMap(action => {
      if (action.kind !== "assign") return [];
      const withoutIt = Outcome.of(hotel, actions.filter(other => other !== action)).value;
      return [[action.guestId, withWholePlan.minus(withoutIt)] as const];
    }),
  );
}
