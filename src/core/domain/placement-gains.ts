import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import type { Action } from "./plan.ts";
import type { Money } from "./values/money.ts";

/**
 * What each placement of the plan brings to the hotel per night: one night
 * with the whole plan, minus one night with the plan without that placement.
 * A parcel pays nothing, yet it is worth what its neighbours gain.
 *
 * @spec panel.placement-gain
 */
export function placementGains(hotel: Hotel, actions: readonly Action[]): Map<string, Money> {
  const withWholePlan = Outcome.of(hotel, actions).nightValue;
  return new Map(
    actions.flatMap(action => {
      if (action.kind !== "assign") return [];
      const withoutIt = Outcome.of(hotel, actions.filter(other => other !== action)).nightValue;
      return [[action.guestId, withWholePlan.minus(withoutIt)] as const];
    }),
  );
}
