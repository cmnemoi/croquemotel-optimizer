import type { Bedroom } from "./hotel.ts";

/**
 * The server's `refusalReason`: a damaged bedroom is fine.
 *
 * @spec room.accepts-guest
 * @spec room.damaged-accepts
 */
export function acceptsGuest(bedroom: Bedroom, now: number): boolean {
  const underConstruction = bedroom.constructionEndHours !== null && bedroom.constructionEndHours > now;
  return !bedroom.guest && !underConstruction && !bedroom.forgottenItem && !bedroom.hasStaff;
}
