import { paymentOf } from "./gain.ts";
import type { Hotel } from "./hotel.ts";
import type { Action } from "./plan.ts";
import { satisfactionsIn } from "./satisfaction.ts";
import { Money } from "./values/money.ts";
import type { Satisfaction } from "./values/satisfaction.ts";

/** What a list of actions leads to, and everything needed to rank it. */
export class Outcome {
  readonly actions: readonly Action[];
  readonly value: Money;
  /** What one night pays: every lodged guest's next payment. */
  readonly nightValue: Money;
  readonly guestsAtTen: number;
  readonly satisfactions: ReadonlyMap<string, Satisfaction>;

  private constructor(outcome: Pick<Outcome, "actions" | "value" | "nightValue" | "guestsAtTen" | "satisfactions">) {
    this.actions = outcome.actions;
    this.value = outcome.value;
    this.nightValue = outcome.nightValue;
    this.guestsAtTen = outcome.guestsAtTen;
    this.satisfactions = outcome.satisfactions;
  }

  /** @spec objective.net-value */
  static of(hotel: Hotel, actions: readonly Action[]): Outcome {
    const after = hotel.after(actions);
    const satisfactions = satisfactionsIn(after);
    const payments = after.occupiedBedrooms().map(bedroom => {
      const guest = bedroom.guest!;
      return { guest, payment: paymentOf(guest, bedroom, satisfactions.get(guest.id)!, after.research) };
    });
    const value = Money.sum(payments.map(({ guest, payment }) => payment.times(guest.paymentsLeftAt(after.now))));
    const nightValue = Money.sum(payments.map(({ payment }) => payment));
    const guestsAtTen = [...satisfactions.values()].filter(satisfaction => satisfaction.isHighest()).length;
    return new Outcome({ actions, value, nightValue, guestsAtTen, satisfactions });
  }

  /**
   * Highest value, then most guests at 10, then fewest actions, then a stable
   * order of the actions.
   *
   * @spec objective.ranking
   */
  isBetterThan(other: Outcome): boolean {
    if (!this.value.isSameAs(other.value)) return this.value.isGreaterThan(other.value);
    if (this.guestsAtTen !== other.guestsAtTen) return this.guestsAtTen > other.guestsAtTen;
    if (this.actions.length !== other.actions.length) return this.actions.length < other.actions.length;
    return this.#description() < other.#description();
  }

  #description(): string {
    return this.actions.map(action => action.describe()).join(" ; ");
  }
}
