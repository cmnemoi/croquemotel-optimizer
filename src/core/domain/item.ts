import type { Equipment } from "./equipment.ts";
import { Money } from "./values/money.ts";
import { Tokens } from "./values/tokens.ts";

/** What the inventory can hold and the plan can use: equipment to install, or an item used at once. */
export type Item = Equipment | "present" | "bigPresent" | "repairKit";

/** Supermarket prices. */
const PRICES: Readonly<Record<Item, Tokens>> = {
  present: Tokens.of(2),
  radiator: Tokens.of(4),
  humidifier: Tokens.of(4),
  hifi: Tokens.of(4),
  dj: Tokens.of(4),
  mummy: Tokens.of(4),
  buffet: Tokens.of(4),
  oldBuffet: Tokens.of(4),
  friend: Tokens.of(4),
  bigPresent: Tokens.of(5),
  isolation: Tokens.of(5),
  mattress: Tokens.of(5),
  fireworks: Tokens.of(5),
  diamondBed: Tokens.of(5),
  cupboard: Tokens.of(5),
  repairKit: Tokens.of(5),
};

const DEFAULT_MONEY_PER_TOKEN = Money.of(3);
/** `MONEY_PICKUP`: a purse turns into money as soon as it is picked up. */
const PURSE = Money.of(25);

/**
 * What items are worth in C€: their price in tokens at the player's rate.
 *
 * @spec item.value
 */
export class ItemValuation {
  static readonly DEFAULT = new ItemValuation(DEFAULT_MONEY_PER_TOKEN);

  readonly moneyPerToken: Money;
  readonly purse = PURSE;

  private constructor(moneyPerToken: Money) {
    this.moneyPerToken = moneyPerToken;
  }

  static atRate(moneyPerToken: Money): ItemValuation {
    return new ItemValuation(moneyPerToken);
  }

  valueOf(item: Item): Money {
    return PRICES[item].valuedAt(this.moneyPerToken);
  }
}
