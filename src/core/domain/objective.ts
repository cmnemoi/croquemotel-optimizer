import { departureCostOf, repairCostOf, wardrobeGainOf } from "./departure.ts";
import type { Hotel } from "./hotel.ts";
import { EquipAction, UseAction, type Action } from "./plan.ts";
import { forecastStays } from "./stays.ts";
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
  /** The hotel before the actions, and once they are done, so that one more action does not replay them all. */
  readonly #start: Hotel;
  readonly #reached: Hotel;

  private constructor(start: Hotel, reached: Hotel, outcome: Pick<Outcome, "actions" | "revenue" | "departureCosts" | "value" | "guestsAtTen" | "satisfactions">) {
    this.#start = start;
    this.#reached = reached;
    this.actions = outcome.actions;
    this.revenue = outcome.revenue;
    this.departureCosts = outcome.departureCosts;
    this.value = outcome.value;
    this.guestsAtTen = outcome.guestsAtTen;
    this.satisfactions = outcome.satisfactions;
  }

  static of(hotel: Hotel, actions: readonly Action[]): Outcome {
    return Outcome.#reachedBy(hotel, hotel.after(actions), actions);
  }

  /** The outcome of the same actions followed by this one. */
  then(action: Action): Outcome {
    return Outcome.#reachedBy(this.#start, this.#reached.after([action]), [...this.actions, action]);
  }

  /** @spec objective.net-value @spec equip.cost @spec item.repair-kit */
  static #reachedBy(start: Hotel, after: Hotel, actions: readonly Action[]): Outcome {
    const { satisfactionsNow: satisfactions, revenue, departures } = forecastStays(after);
    const installs = actions.flatMap(action => (action instanceof EquipAction ? [action] : []));
    const departureCosts = Money.sum(
      departures.map(departure => {
        const installedHere = installs.filter(install => install.bedroomId === departure.bedroom.id).map(install => install.equipment);
        return departureCostOf(departure, after, installedHere);
      }),
    );
    const uses = actions.flatMap(action => (action instanceof UseAction ? [action] : []));
    const usedUp = Money.sum([
      ...installs.map(install => after.valuation.valueOf(install.equipment)),
      ...uses.map(use => after.valuation.valueOf(use.item)),
    ]);
    const repairsAvoided = Money.sum(
      uses.filter(use => use.item === "repairKit").map(use => repairCostOf(start.bedroom(use.bedroomId), start.research, start.bedroom(use.bedroomId).damage.points)),
    );
    const expectedItems = Money.sum(departures.map(departure => wardrobeGainOf(departure, after)));
    const guestsAtTen = [...satisfactions.values()].filter(satisfaction => satisfaction.isHighest()).length;
    return new Outcome(start, after, { actions, revenue, departureCosts, value: revenue.minus(departureCosts).plus(expectedItems).plus(repairsAvoided).minus(usedUp), guestsAtTen, satisfactions });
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
