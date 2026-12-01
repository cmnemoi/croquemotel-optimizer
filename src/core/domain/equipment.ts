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
