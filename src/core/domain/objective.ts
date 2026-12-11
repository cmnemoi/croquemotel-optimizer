import { departureCostOf, explosionOf } from "./departure.ts";
import { paymentOf } from "./gain.ts";
import type { Hotel } from "./hotel.ts";
import { EquipAction, type Action } from "./plan.ts";
import { satisfactionsIn } from "./satisfaction.ts";
import { Money } from "./values/money.ts";
import type { Satisfaction } from "./values/satisfaction.ts";

/** What a list of actions leads to, and everything needed to rank it. */
export class Outcome {
  readonly actions: readonly Action[];
  /** What the guests will pay until they leave: what the player expects to cash. */
  readonly revenue: Money;
  /** Repairs and lost equipment the departures will cost. */
  readonly departureCosts: Money;
  /** The revenue, less the items the plan uses up: what ranks plans. */
  readonly value: Money;
  readonly guestsAtTen: number;
  readonly satisfactions: ReadonlyMap<string, Satisfaction>;
  /** The hotel once the actions are done, so that one more action does not replay them all. */
  readonly #reached: Hotel;

  private constructor(reached: Hotel, outcome: Pick<Outcome, "actions" | "revenue" | "departureCosts" | "value" | "guestsAtTen" | "satisfactions">) {
    this.#reached = reached;
    this.actions = outcome.actions;
    this.revenue = outcome.revenue;
    this.departureCosts = outcome.departureCosts;
    this.value = outcome.value;
    this.guestsAtTen = outcome.guestsAtTen;
    this.satisfactions = outcome.satisfactions;
  }

  static of(hotel: Hotel, actions: readonly Action[]): Outcome {
    return Outcome.#reachedBy(hotel.after(actions), actions);
  }

  /** The outcome of the same actions followed by this one. */
  then(action: Action): Outcome {
    return Outcome.#reachedBy(this.#reached.after([action]), [...this.actions, action]);
  }

  /** @spec objective.net-value @spec equip.cost */
  static #reachedBy(after: Hotel, actions: readonly Action[]): Outcome {
    const satisfactions = satisfactionsIn(after);
    const revenue = Money.sum(
      after.occupiedBedrooms().map(bedroom => {
        const guest = bedroom.guest!;
        const satisfaction = satisfactions.get(guest.id)!;
        const payment = paymentOf(guest, bedroom, satisfaction, after.research);
        const explosion = explosionOf(guest, satisfaction, after.now);
        return payment.times(explosion ? after.now.midnightsUntil(explosion) : guest.paymentsLeftAt(after.now));
      }),
    );
    const installs = actions.flatMap(action => (action instanceof EquipAction ? [action] : []));
    const departureCosts = Money.sum(
      after.occupiedBedrooms().map(bedroom => {
        const installedHere = installs.filter(install => install.bedroomId === bedroom.id).map(install => install.equipment);
        return departureCostOf(bedroom, satisfactions.get(bedroom.guest!.id)!, after, installedHere);
      }),
    );
    const usedUp = Money.sum(installs.map(install => after.valuation.valueOf(install.equipment)));
    const guestsAtTen = [...satisfactions.values()].filter(satisfaction => satisfaction.isHighest()).length;
    return new Outcome(after, { actions, revenue, departureCosts, value: revenue.minus(departureCosts).minus(usedUp), guestsAtTen, satisfactions });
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
