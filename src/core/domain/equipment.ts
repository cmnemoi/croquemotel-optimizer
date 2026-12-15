import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Effects } from "./values/effects.ts";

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
 * What the plan knows how to place.
 *
 * @spec item.wallet
 * @spec item.isolation
 * @spec item.mattress
 * @spec item.fireworks
 * @spec item.cupboard
 */
export const PLACEABLE_EQUIPMENT: readonly Equipment[] = [
  "buffet",
  "cupboard",
  "diamondBed",
  "dj",
  "fireworks",
  "friend",
  "hifi",
  "humidifier",
  "isolation",
  "mattress",
  "mummy",
  "oldBuffet",
  "radiator",
];

/**
 * The Diamond Bed raises what the guest pays; the isolation box cuts the
 * bedroom off from its neighbours; the Matelalala and the Fireworks act at
 * midnight; the Wardrobe acts on departure.
 */
const ACTS_BEYOND_ITS_EFFECTS: readonly Equipment[] = ["diamondBed", "isolation", "mattress", "fireworks", "cupboard"];

/** Whether installing it in this guest's bedroom can change any satisfaction or payment. */
export function canChangeAnythingWith(equipment: Equipment, guest: Guest): boolean {
  return ACTS_BEYOND_ITS_EFFECTS.includes(equipment) || effectsEmittedBy(equipment).list().some(effect => guest.caresAbout(effect));
}

/** An installation that cannot matter to the guest of the bedroom, or that the game would refuse, is not worth trying. */
export function isWorthInstalling(equipment: Equipment, bedroom: Bedroom, hotel: Hotel): boolean {
  return canChangeAnythingWith(equipment, bedroom.guest!) && bedroom.acceptsEquipmentAt(equipment, hotel.now);
}

/** Without a Bomb or Hysteric, a disliked effect cannot improve a stay. */
export function canImproveGuestWith(equipment: Equipment, guest: Guest): boolean {
  return ACTS_BEYOND_ITS_EFFECTS.includes(equipment) || effectsEmittedBy(equipment).list().some(effect => guest.likes.has(effect));
}
