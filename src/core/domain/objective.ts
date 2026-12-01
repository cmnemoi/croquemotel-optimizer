import { paymentOf } from "./gain.ts";
import type { HotelSnapshot } from "./hotel.ts";
import { afterActions, describeActions, type Action } from "./plan.ts";
import { satisfactionsIn } from "./satisfaction.ts";
import { paymentsLeft } from "./stay.ts";
import { Money } from "./values/money.ts";
import type { Satisfaction } from "./values/satisfaction.ts";

/** Sums of money closer than this are equal: they only differ by float rounding. */
const SAME_VALUE_TOLERANCE = 1e-6;

/** How good a list of actions is, and everything needed to rank it. */
export type Outcome = {
  actions: readonly Action[];
  value: Money;
  guestsAtTen: number;
  satisfactions: ReadonlyMap<string, Satisfaction>;
};

/** @spec objective.net-value */
export function outcomeOf(hotel: HotelSnapshot, actions: readonly Action[]): Outcome {
  const after = afterActions(hotel, actions);
  const satisfactions = satisfactionsIn(after);
  let value = 0;
  for (const bedroom of after.bedrooms) {
    const guest = bedroom.guest;
    if (!guest) continue;
    const satisfaction = satisfactions.get(guest.id)!;
    value += paymentOf(guest, bedroom, satisfaction, after.research).amount * paymentsLeft(guest, after.now);
  }
  const guestsAtTen = [...satisfactions.values()].filter(satisfaction => satisfaction.value === 10).length;
  return { actions, value: Money.of(value), guestsAtTen, satisfactions };
}

/**
 * Highest value, then most guests at 10, then fewest actions, then a stable
 * order of the actions.
 *
 * @spec objective.ranking
 */
export function isBetter(candidate: Outcome, incumbent: Outcome): boolean {
  const valueGap = candidate.value.amount - incumbent.value.amount;
  if (Math.abs(valueGap) > SAME_VALUE_TOLERANCE) return valueGap > 0;
  if (candidate.guestsAtTen !== incumbent.guestsAtTen) return candidate.guestsAtTen > incumbent.guestsAtTen;
  if (candidate.actions.length !== incumbent.actions.length) return candidate.actions.length < incumbent.actions.length;
  return describeActions(candidate.actions) < describeActions(incumbent.actions);
}
