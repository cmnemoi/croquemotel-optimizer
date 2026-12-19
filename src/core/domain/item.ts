import type { Equipment } from "./equipment.ts";
import { Money } from "./values/money.ts";
import { Tokens } from "./values/tokens.ts";

/** Items used at once on a bedroom, without taking a slot. */
export type UsableItem = "present" | "bigPresent" | "repairKit";

/** What the inventory can hold and the plan can use: equipment to install, or an item used at once. */
export type Item = Equipment | UsableItem;

export const USABLE_ITEMS: readonly UsableItem[] = ["bigPresent", "present", "repairKit"];

export function isUsable(item: Item): item is UsableItem {
  return (USABLE_ITEMS as readonly Item[]).includes(item);
}

/** What a guest may leave behind: the inventory's items, a surprise decoration, or a purse. */
export type ForgottenItem = Item | "decoration" | "purse";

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

const DECORATION_PRICE = Tokens.of(5);

/** `ITEM_DROP_WEIGHTS`: how often a guest draws each item at birth; the others are never drawn. */
const DROP_WEIGHTS: Readonly<Partial<Record<ForgottenItem, number>>> = {
  buffet: 10,
  radiator: 10,
  mummy: 10,
  humidifier: 10,
  hifi: 10,
  present: 20,
  cupboard: 4,
  mattress: 4,
  fireworks: 4,
  diamondBed: 4,
  friend: 10,
  repairKit: 2,
  purse: 5,
  isolation: 4,
  decoration: 2,
};

/** What the Supermarket asks for an item, in tokens. */
export function supermarketPrice(item: Item): Tokens {
  return PRICES[item];
}

/**
 * What the game's own prices make a token worth: about a guest from
 * advertising for the 5 tokens of « Attirer un client ».
 *
 * @spec item.token-rate
 */
const DEFAULT_MONEY_PER_TOKEN = Money.of(12);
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

  /** @spec item.expected-drop */
  expectedForgottenItem(): Money {
    const draws = Object.entries(DROP_WEIGHTS) as Array<[ForgottenItem, number]>;
    const totalWeight = draws.reduce((total, [, weight]) => total + weight, 0);
    return Money.sum(draws.map(([item, weight]) => this.#forgottenValueOf(item).times(weight / totalWeight)));
  }

  #forgottenValueOf(item: ForgottenItem): Money {
    if (item === "purse") return this.purse;
    if (item === "decoration") return DECORATION_PRICE.valuedAt(this.moneyPerToken);
    return this.valueOf(item);
  }
}
