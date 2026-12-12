import type { Hotel } from "./hotel.ts";

/** The remake's `MAX_FRIEND_CLIENTS`: parcels waiting or on their way at once. */
export const PARCEL_CEILING = 3;

/**
 * Parcels in the queue. A placed parcel no longer counts against the ceiling.
 *
 * @spec parcel.waiting-count
 */
export function parcelsWaitingIn(hotel: Hotel): number {
  return hotel.waitingGuests.filter(guest => guest.isParcel()).length;
}
