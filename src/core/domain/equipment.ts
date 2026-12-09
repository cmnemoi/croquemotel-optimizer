import type { Guest } from "./guest.ts";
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

/**
 * What the plan knows how to place: its worth only depends on the hotel as
 * it is now, not on the nights to come.
 *
 * @spec item.wallet
 * @spec item.isolation
 */
export const PLACEABLE_EQUIPMENT: readonly Equipment[] = [
  "buffet",
  "diamondBed",
  "dj",
  "friend",
  "hifi",
  "humidifier",
  "isolation",
  "mummy",
  "oldBuffet",
  "radiator",
];

/** The Diamond Bed raises what the guest pays; the isolation box cuts the bedroom off from its neighbours. */
const ACTS_BEYOND_ITS_EFFECTS: readonly Equipment[] = ["diamondBed", "isolation"];

/** Whether installing it in this guest's bedroom can change any satisfaction or payment. */
export function canChangeAnythingWith(equipment: Equipment, guest: Guest): boolean {
  return ACTS_BEYOND_ITS_EFFECTS.includes(equipment) || effectsEmittedBy(equipment).list().some(effect => guest.caresAbout(effect));
}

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
