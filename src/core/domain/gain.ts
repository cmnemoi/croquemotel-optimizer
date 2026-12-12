import type { Bedroom } from "./bedroom.ts";
import type { Guest, GuestFamily } from "./guest.ts";
import type { ResearchBonuses } from "./research.ts";
import { Money } from "./values/money.ts";
import type { Satisfaction } from "./values/satisfaction.ts";

const FULL_PAYMENT = 50;
const PAYMENT_SHARE_BY_SATISFACTION = [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.45, 0.55, 0.7, 0.8, 1] as const;
const ROOM_LEVEL_FACTOR = { 1: 1, 2: 1.2, 3: 1.6 } as const;
const BLOB_DELIGHTED_FACTOR = 1.7;
const BLOB_BROKE_FACTOR = 0.5;
const MASTERY_FACTOR_PER_LEVEL = 0.5;
const DIAMOND_BED_FACTOR = 1.25;
/** Guards `floor` against products such as 41.99999… */
const FLOAT_TOLERANCE = 1e-9;

/**
 * What one payment of this guest brings: at midnight or on departure.
 *
 * @spec gain.factor
 * @spec gain.room-level
 * @spec gain.wallet
 * @spec gain.parcel
 */
export function paymentOf(guest: Guest, bedroom: Bedroom, satisfaction: Satisfaction, research: ResearchBonuses): Money {
  if (guest.isParcel()) return Money.ZERO;
  const share = PAYMENT_SHARE_BY_SATISFACTION[satisfaction.value]!;
  const diamondBed = bedroom.has("diamondBed") ? DIAMOND_BED_FACTOR : 1;
  const amount =
    blobAdjusted(FULL_PAYMENT * share, guest, satisfaction) *
    masteryFactor(guest, research) *
    ROOM_LEVEL_FACTOR[bedroom.level.level] *
    diamondBed;
  return Money.of(Math.floor(amount + FLOAT_TOLERANCE));
}

/** @spec gain.blob */
function blobAdjusted(amount: number, guest: Guest, satisfaction: Satisfaction): number {
  if (!guest.isBlob()) return amount;
  const factor = satisfaction.isHighest() ? BLOB_DELIGHTED_FACTOR : BLOB_BROKE_FACTOR;
  return Math.round(amount * factor);
}

/** The families whose payments a lab mastery raises. */
const MASTERY_OF: Partial<Record<GuestFamily, "bombMastery" | "deafFishMastery" | "plantMastery">> = {
  bomb: "bombMastery",
  deafFish: "deafFishMastery",
  plant: "plantMastery",
};

/** @spec gain.mastery */
function masteryFactor(guest: Guest, research: ResearchBonuses): number {
  const mastery = MASTERY_OF[guest.family];
  const masteryLevel = mastery ? research[mastery] : 0;
  return 1 + MASTERY_FACTOR_PER_LEVEL * masteryLevel;
}
