import type { Guest } from "./hotel.ts";

const HOURS_PER_DAY = 24;

/**
 * Payments still to come: one per midnight before the departure, plus the
 * departure itself.
 *
 * @spec stay.payments
 */
export function paymentsLeft(guest: Guest, now: number): number {
  if (guest.stay.kind === "waiting") return guest.stay.nights + 1;
  const midnightsBeforeDeparture = dayOf(guest.stay.departureHours) - dayOf(now);
  return midnightsBeforeDeparture + 1;
}

function dayOf(hours: number): number {
  return Math.floor(hours / HOURS_PER_DAY);
}
