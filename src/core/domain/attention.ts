import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import type { ResearchBonuses } from "./research.ts";
import type { GameHour } from "./values/game-hour.ts";
import { Money } from "./values/money.ts";

/** `JOB_ATTENDING_DURATION`: four hours of attentions. */
const ATTENDING_HOURS = 4;
/** The Deaf Fish takes long to convince: three more hours. */
const DEAF_FISH_EXTRA_HOURS = 3;
/** `ATTENDING_COST`: ten, whatever the result. */
const ATTENDING_COST = 10;
/** `BASE_ATTENDING_CHANCE`: 40 %, up to 70 % with "Expertise en câlins". */
const BASE_CHANCE = 0.4;
const TALENT_CHANCE = 0.3;
/** What the talents take off at most: half the duration, 60 % of the cost. */
const LARGEST_DURATION_CUT = 0.5;
const LARGEST_COST_CUT = 0.6;
/** A successful attention is worth one point. */
export const ATTENTION_BONUS = 1;

/**
 * When attentions started now for this guest end: four hours, halved at
 * most by "Vite fait, bien fait", three more for a Deaf Fish.
 *
 * @spec attend.expected-value
 */
export function attentionEndFor(guest: Guest, hotel: Hotel): GameHour {
  const hours = ATTENDING_HOURS * (1 - hotel.research.ratioOf("attendDuration") * LARGEST_DURATION_CUT) + (guest.family === "deafFish" ? DEAF_FISH_EXTRA_HOURS : 0);
  return hotel.now.plusHours(hours);
}

/** @spec attend.expected-value */
export function attentionChance(research: ResearchBonuses): number {
  return BASE_CHANCE + research.ratioOf("attendChance") * TALENT_CHANCE;
}

/** Paid when the attentions end, successful or not. @spec attend.expected-value */
export function attentionCost(research: ResearchBonuses): Money {
  return Money.of(Math.ceil(ATTENDING_COST * (1 - research.ratioOf("attendCost") * LARGEST_COST_CUT)));
}

/**
 * Whether a staff member from the hall may be sent to this bedroom: one is
 * free, the bedroom has a guest and no staff yet, and the guest is still
 * there when the attentions end — the server's `TooLateToAttend`.
 *
 * @spec attend.idle-staff
 * @spec attend.too-late
 */
export function mayAttend(bedroom: Bedroom, hotel: Hotel): boolean {
  const guest = bedroom.guest;
  if (hotel.availableStaff() === 0 || !guest || bedroom.hasStaff || guest.attentionEndsAt !== null) return false;
  const departure = guest.stay.departure;
  return departure === null || departure.isAfter(attentionEndFor(guest, hotel));
}
