import type { Bedroom } from "./bedroom.ts";
import { repairCostOf } from "./departure.ts";
import type { Hotel } from "./hotel.ts";
import type { GameHour } from "./values/game-hour.ts";
import type { Money } from "./values/money.ts";

/** `JOB_REPAIR_DURATION`: two minutes thirty per damage point. */
export const REPAIR_HOURS_PER_POINT = 2.5 / 60;

/** When a repair started now in this bedroom ends: one point after the other. @spec repair.value */
export function repairEndFor(bedroom: Bedroom, hotel: Hotel): GameHour {
  return hotel.now.plusHours(bedroom.damage.points * REPAIR_HOURS_PER_POINT);
}

/** Every point paid as it is repaired. @spec repair.value */
export function repairPriceOf(bedroom: Bedroom, hotel: Hotel, points: number): Money {
  return repairCostOf(bedroom, hotel.research, points);
}

/**
 * Whether a staff member from the hall may repair this bedroom now: one is
 * free, the bedroom is empty, damaged, without staff, built, and the repair
 * ends before midnight, so that the guest placed at its end pays tonight.
 *
 * @spec repair.value
 * @spec repair.idle-staff
 * @spec repair.before-midnight
 */
export function mayRepair(bedroom: Bedroom, hotel: Hotel): boolean {
  if (hotel.idleStaff === 0 || bedroom.guest !== null || bedroom.hasStaff || bedroom.damage.points === 0) return false;
  if (bedroom.constructionEnd !== null && bedroom.constructionEnd.isAfter(hotel.now)) return false;
  return hotel.now.midnightsUntil(repairEndFor(bedroom, hotel)) === 0;
}
