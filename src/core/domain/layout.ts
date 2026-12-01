import type { Bedroom } from "./hotel.ts";

/**
 * Left, right, above and below: the cross along which effects spread.
 *
 * @spec satisfaction.neighbor-effects
 */
export function areCrossNeighbours(bedroom: Bedroom, other: Bedroom): boolean {
  const besideOnSameFloor = other.floor === bedroom.floor && Math.abs(other.position - bedroom.position) === 1;
  const rightAboveOrBelow = other.position === bedroom.position && Math.abs(other.floor - bedroom.floor) === 1;
  return besideOnSameFloor || rightAboveOrBelow;
}
