import type { ResearchBonuses } from "./research.ts";
import type { Stay } from "./stay.ts";
import type { Effect, Effects } from "./values/effects.ts";
import type { GameHour } from "./values/game-hour.ts";
import { Integer } from "./values/number-sets.ts";

export type GuestFamily =
  | "witch"
  | "capitalist"
  | "pyromaniac"
  | "abomination"
  | "zombie"
  | "hypnoCat"
  | "blob"
  | "deafFish"
  | "hysteric"
  | "plant"
  | "ghost"
  | "bomb"
  | "parcel";

const MOVE_PENALTY = -2;
const ADAPTED_MOVE_PENALTY = -1;

export type GuestTraits = {
  id: string;
  stay: Stay;
  family: GuestFamily;
  isVip: boolean;
  likes: Effects;
  dislikes: Effects;
  emits: Effects;
  /** Base bonus from a monster mastery, frozen when the guest was born. */
  masteryBonus: number;
  /** Bonuses already received: attentions, services, gifts, happy events. */
  bonus: number;
  /** Troubles already suffered: sacrifices seen, unhappy events. */
  troubles: number;
  movePenalty: number;
  /** When the attentions a staff member is giving them end, if one is. */
  attentionEndsAt?: GameHour | null;
};

const COUNTS = Integer.from(0);
const MOVE_PENALTIES = Integer.between(-2, 0);

export class Guest {
  readonly id: string;
  readonly stay: Stay;
  readonly family: GuestFamily;
  readonly isVip: boolean;
  readonly likes: Effects;
  readonly dislikes: Effects;
  readonly emits: Effects;
  readonly masteryBonus: number;
  readonly bonus: number;
  readonly troubles: number;
  readonly movePenalty: number;
  readonly attentionEndsAt: GameHour | null;

  /** @spec snapshot.whole-counts */
  constructor(traits: GuestTraits) {
    this.id = traits.id;
    this.stay = traits.stay;
    this.family = traits.family;
    this.isVip = traits.isVip;
    this.likes = traits.likes;
    this.dislikes = traits.dislikes;
    this.emits = traits.emits;
    this.masteryBonus = COUNTS.require(traits.masteryBonus, "A mastery bonus");
    this.bonus = COUNTS.require(traits.bonus, "A bonus");
    this.troubles = COUNTS.require(traits.troubles, "A count of troubles");
    this.movePenalty = MOVE_PENALTIES.require(traits.movePenalty, "A move penalty");
    this.attentionEndsAt = traits.attentionEndsAt ?? null;
  }

  /** The same guest after receiving more satisfaction: a gift, a night on a Matelalala. */
  withExtraBonus(points: number): Guest {
    return new Guest({ ...this, bonus: this.bonus + points });
  }

  /** The same guest, upset by one more small trouble: a sacrifice witnessed. */
  withExtraTrouble(): Guest {
    return new Guest({ ...this, troubles: this.troubles + 1 });
  }

  /** The same guest, attended to by a staff member until then. */
  withAttentionUntil(end: GameHour): Guest {
    return new Guest({ ...this, attentionEndsAt: end });
  }

  /**
   * The same guest once moved to another bedroom: the discontent is set,
   * not added, and lighter with the adaptability talent.
   *
   * @spec move.sets-penalty
   */
  movedWith(research: ResearchBonuses): Guest {
    return this.withMovePenalty(research.adaptability >= 1 ? ADAPTED_MOVE_PENALTY : MOVE_PENALTY);
  }

  withMovePenalty(movePenalty: number): Guest {
    return new Guest({ ...this, movePenalty });
  }

  /** @spec move.not-last-day */
  canMoveAt(now: GameHour): boolean {
    return this.stay.departure !== null && !this.stay.isLastDayAt(now);
  }

  /** Whether this effect, present or absent, changes what the guest feels. */
  caresAbout(effect: Effect): boolean {
    return this.likes.has(effect) || this.dislikes.has(effect);
  }

  isGhost(): boolean {
    return this.family === "ghost";
  }

  isZombie(): boolean {
    return this.family === "zombie";
  }

  isHysteric(): boolean {
    return this.family === "hysteric";
  }

  isBlob(): boolean {
    return this.family === "blob";
  }

  isParcel(): boolean {
    return this.family === "parcel";
  }

  paymentsLeftAt(now: GameHour): number {
    return this.stay.paymentsLeftAt(now);
  }
}
