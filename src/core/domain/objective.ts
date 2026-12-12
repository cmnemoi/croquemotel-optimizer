import { departureCostOf, isBeginnerHotel, repairCostOf, wardrobeGainOf } from "./departure.ts";
import type { Hotel } from "./hotel.ts";
import { attentionChance, attentionCost } from "./attention.ts";
import { AttendAction, EquipAction, RepairAction, UseAction, type Action } from "./plan.ts";
import { repairPriceOf } from "./repair.ts";
import { StaysEvaluation, type Departure } from "./stays.ts";
import { Money } from "./values/money.ts";
import type { Satisfaction } from "./values/satisfaction.ts";

/** What one lodged guest adds to the outcome, in plain numbers so that totals are cheap to update. */
type Line = { revenue: number; departureCost: number; expectedItems: number; atTen: boolean };

type Totals = { revenue: number; departureCosts: number; expectedItems: number; guestsAtTen: number };

type Ledger = Totals & {
  lines: ReadonlyMap<string, Line>;
  /** What the actions themselves bring: repairs a kit avoids, less the items they use up. */
  fromActions: number;
};

/** What a list of actions leads to, and everything needed to rank it. */
export class Outcome {
  readonly actions: readonly Action[];
  /** The hotel before the actions, and the stays once they are done, so that one more action does not replay them all. */
  readonly #start: Hotel;
  readonly #stays: StaysEvaluation;
  readonly #ledger: Ledger;
  /**
   * The bedrooms whose lines this outcome worked out again from the one it
   * extends; null when it worked out every line. Whatever else is kept.
   */
  readonly reworked: ReadonlySet<string> | null;

  private constructor(start: Hotel, stays: StaysEvaluation, actions: readonly Action[], ledger: Ledger, reworked: ReadonlySet<string> | null = null) {
    this.#start = start;
    this.#stays = stays;
    this.actions = actions;
    this.#ledger = ledger;
    this.reworked = reworked;
  }

  static of(hotel: Hotel, actions: readonly Action[]): Outcome {
    const stays = StaysEvaluation.of(hotel.after(actions));
    const fromActions = actions.reduce((total, action) => total + Outcome.#broughtBy(action, hotel, stays.hotel), 0);
    return new Outcome(hotel, stays, actions, Outcome.#ledgerOf(hotel, stays, null, fromActions));
  }

  /** The outcome of the same actions followed by this one. */
  then(action: Action): Outcome {
    return this.#extendedTo(action.appliedTo(this.reached), [...this.actions, action], this.#ledger.fromActions + Outcome.#broughtBy(action, this.#start, this.reached));
  }

  /**
   * The same actions, with the hotel changed by hand: for a search that
   * decides where guests end up before working out the actions that get them
   * there. Its value is that of the hotel reached, not of any plan yet.
   */
  reshapedTo(next: Hotel): Outcome {
    return this.#extendedTo(next, this.actions, this.#ledger.fromActions);
  }

  /**
   * Other actions, leading to this hotel, built by hand: for a search that
   * changes what a bedroom receives without replaying the plan. The items
   * the actions use up are counted again.
   */
  rearrangedTo(next: Hotel, actions: readonly Action[]): Outcome {
    return this.#extendedTo(next, actions, actions.reduce((total, action) => total + Outcome.#broughtBy(action, this.#start, next), 0));
  }

  #extendedTo(next: Hotel, actions: readonly Action[], fromActions: number): Outcome {
    const stays = this.#stays.after(next);
    const keepsLines = stays.reworked !== null && isBeginnerHotel(stays.hotel) === isBeginnerHotel(this.#stays.hotel);
    return new Outcome(this.#start, stays, actions, Outcome.#ledgerOf(this.#start, stays, keepsLines ? this.#ledger : null, fromActions), keepsLines ? stays.reworked : null);
  }

  /** What the guests will pay until they leave: what the player expects to cash. */
  get revenue(): Money {
    return Money.of(this.#ledger.revenue);
  }

  /** Repairs and lost equipment the departures will cost. */
  get departureCosts(): Money {
    return Money.of(this.#ledger.departureCosts);
  }

  /**
   * The revenue, less the departure costs and the items the plan uses up,
   * plus what the items are expected to bring: what ranks plans.
   *
   * @spec objective.net-value
   */
  get value(): Money {
    const { revenue, departureCosts, expectedItems, fromActions } = this.#ledger;
    return Money.of(revenue - departureCosts + expectedItems + fromActions);
  }

  get guestsAtTen(): number {
    return this.#ledger.guestsAtTen;
  }

  get satisfactions(): ReadonlyMap<string, Satisfaction> {
    return this.#stays.forecast.satisfactionsNow;
  }

  /** What this bedroom's guest brings, before what their departure costs: more than their share of the value. */
  stayValueIn(bedroomId: string): number {
    const line = this.#ledger.lines.get(bedroomId);
    return line ? line.revenue + line.expectedItems : 0;
  }

  /** What the actions themselves bring: repairs avoided, less the items used up. */
  get actionsValue(): number {
    return this.#ledger.fromActions;
  }

  /** The hotel once the actions are done. */
  get reached(): Hotel {
    return this.#stays.hotel;
  }

  /** @spec equip.cost @spec item.repair-kit @spec attend.expected-value @spec repair.value */
  static #broughtBy(action: Action, start: Hotel, after: Hotel): number {
    if (action instanceof AttendAction) return -attentionCost(after.research).amount;
    if (action instanceof RepairAction) return -repairPriceOf(start.bedroom(action.bedroomId), start, action.points).amount;
    if (action instanceof EquipAction) return -after.valuation.valueOf(action.equipment).amount;
    if (!(action instanceof UseAction)) return 0;
    const usedUp = after.valuation.valueOf(action.item).amount;
    if (action.item !== "repairKit") return -usedUp;
    const bedroom = start.bedroom(action.bedroomId);
    return repairCostOf(bedroom, start.research, bedroom.damage.points).amount - usedUp;
  }

  /** The lines of the bedrooms the stays worked out again; the others' are kept from `previous`. */
  static #ledgerOf(start: Hotel, stays: StaysEvaluation, previous: Ledger | null, fromActions: number): Ledger {
    const after = stays.hotel;
    const lines = new Map(previous?.lines);
    const totals: Totals = previous
      ? { revenue: previous.revenue, departureCosts: previous.departureCosts, expectedItems: previous.expectedItems, guestsAtTen: previous.guestsAtTen }
      : { revenue: 0, departureCosts: 0, expectedItems: 0, guestsAtTen: 0 };
    const reworked = previous ? stays.reworked! : after.bedrooms.map(bedroom => bedroom.id);
    for (const bedroomId of reworked) {
      const old = lines.get(bedroomId);
      if (old) {
        Outcome.#count(old, totals, -1);
        lines.delete(bedroomId);
      }
      if (!after.bedroom(bedroomId).guest) continue;
      const line = Outcome.#lineOf(bedroomId, start, stays);
      lines.set(bedroomId, line);
      Outcome.#count(line, totals, 1);
    }
    return { lines, ...totals, fromActions };
  }

  /** Adds the line to the totals, or takes it away. */
  static #count(line: Line, totals: Totals, sign: 1 | -1): void {
    totals.revenue += sign * line.revenue;
    totals.departureCosts += sign * line.departureCost;
    totals.expectedItems += sign * line.expectedItems;
    totals.guestsAtTen += line.atTen ? sign : 0;
  }

  /**
   * For a guest being attended to, the average of the stay with and without
   * the +1, weighted by the chance the attentions succeed.
   *
   * @spec attend.expected-value
   */
  static #lineOf(bedroomId: string, start: Hotel, stays: StaysEvaluation): Line {
    const after = stays.hotel;
    const stay = stays.stayIn(bedroomId);
    const before = start.bedroom(bedroomId).equipment;
    const installedByPlan = after.bedroom(bedroomId).equipment.filter(equipment => !before.includes(equipment));
    const amountsOf = ({ revenue, departure }: { revenue: Money; departure: Departure }) => ({
      revenue: revenue.amount,
      departureCost: departureCostOf(departure, after, installedByPlan).amount,
      expectedItems: wardrobeGainOf(departure, after).amount,
    });
    const without = amountsOf(stay);
    const atTen = stay.satisfactionNow.isHighest();
    if (!stay.attended) return { ...without, atTen };
    const chance = attentionChance(after.research);
    const attended = amountsOf(stay.attended);
    const weighted = (key: keyof typeof without) => (1 - chance) * without[key] + chance * attended[key];
    return { revenue: weighted("revenue"), departureCost: weighted("departureCost"), expectedItems: weighted("expectedItems"), atTen };
  }

  /**
   * Highest value, then most guests at 10, then fewest actions, then a stable
   * order of the actions.
   *
   * @spec objective.ranking
   */
  isBetterThan(other: Outcome): boolean {
    const value = this.value;
    const otherValue = other.value;
    if (!value.isSameAs(otherValue)) return value.isGreaterThan(otherValue);
    if (this.guestsAtTen !== other.guestsAtTen) return this.guestsAtTen > other.guestsAtTen;
    if (this.actions.length !== other.actions.length) return this.actions.length < other.actions.length;
    return this.#description() < other.#description();
  }

  /** Better for the same ranking, and not only by the order of the same actions. @spec objective.ranking */
  improvesOn(other: Outcome): boolean {
    if (!this.value.isSameAs(other.value)) return this.value.isGreaterThan(other.value);
    if (this.guestsAtTen !== other.guestsAtTen) return this.guestsAtTen > other.guestsAtTen;
    return this.actions.length < other.actions.length;
  }

  #description(): string {
    return this.actions.map(action => action.describe()).join(" ; ");
  }
}
