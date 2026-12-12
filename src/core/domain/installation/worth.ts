import type { Bedroom } from "../bedroom.ts";
import { canChangeAnythingWith, type Equipment } from "../equipment.ts";
import type { Hotel } from "../hotel.ts";
import type { Outcome } from "../objective.ts";

/** An installation that cannot matter to the guest of the bedroom, or that the game would refuse, is not worth trying. */
export function isWorthInstalling(equipment: Equipment, bedroom: Bedroom, hotel: Hotel): boolean {
  return canChangeAnythingWith(equipment, bedroom.guest!) && bedroom.acceptsEquipmentAt(equipment, hotel.now);
}

/** Better for the ranking of `objective.ranking`, and not only by the order of the same actions. */
export function improves(outcome: Outcome, other: Outcome): boolean {
  if (!outcome.value.isSameAs(other.value)) return outcome.value.isGreaterThan(other.value);
  if (outcome.guestsAtTen !== other.guestsAtTen) return outcome.guestsAtTen > other.guestsAtTen;
  return outcome.actions.length < other.actions.length;
}
