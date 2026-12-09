import { Effects } from "./values/effects.ts";
import { Money } from "./values/money.ts";
import { Tokens } from "./values/tokens.ts";

export type Equipment =
  | "radiator"
  | "humidifier"
  | "hifi"
  | "dj"
  | "mummy"
  | "buffet"
  | "oldBuffet"
  | "friend"
  | "isolation"
  | "mattress"
  | "fireworks"
  | "diamondBed"
  | "cupboard";

/**
 * @spec satisfaction.multi-effect-sources
 * @spec satisfaction.friend-equipment
 */
const EMITTED_EFFECTS: Readonly<Record<Equipment, Effects>> = {
  radiator: Effects.of("heat"),
  humidifier: Effects.of("humidity"),
  hifi: Effects.of("noise"),
  dj: Effects.of("noise", "heat"),
  mummy: Effects.of("smells"),
  buffet: Effects.of("food"),
  oldBuffet: Effects.of("food", "smells"),
  friend: Effects.of("neighborhood"),
  isolation: Effects.of(),
  mattress: Effects.of(),
  fireworks: Effects.of(),
  diamondBed: Effects.of(),
  cupboard: Effects.of(),
};

export function effectsEmittedBy(equipment: Equipment): Effects {
  return EMITTED_EFFECTS[equipment];
}

/** What the plan knows how to place: each only gives off effects, so its worth is what the guest of its bedroom feels. */
export const PLACEABLE_EQUIPMENT: readonly Equipment[] = ["buffet", "dj", "friend", "hifi", "humidifier", "mummy", "oldBuffet", "radiator"];

/** Supermarket prices: `item.value`. */
const PRICES: Readonly<Record<Equipment, Tokens>> = {
  radiator: Tokens.of(4),
  humidifier: Tokens.of(4),
  hifi: Tokens.of(4),
  dj: Tokens.of(4),
  mummy: Tokens.of(4),
  buffet: Tokens.of(4),
  oldBuffet: Tokens.of(4),
  friend: Tokens.of(4),
  isolation: Tokens.of(5),
  mattress: Tokens.of(5),
  fireworks: Tokens.of(5),
  diamondBed: Tokens.of(5),
  cupboard: Tokens.of(5),
};

/** ponytail: fixed rate, `panel.settings` makes it a player's setting. */
const MONEY_PER_TOKEN = Money.of(3);

/** @spec equip.cost */
export function valueOf(equipment: Equipment): Money {
  return PRICES[equipment].valuedAt(MONEY_PER_TOKEN);
}
