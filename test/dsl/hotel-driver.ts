import type { Equipment, GuestFamily, ResearchBonuses } from "../../src/core/domain/hotel.ts";
import type { Effect } from "../../src/core/domain/values/effects.ts";

export type BedroomDeclaration = {
  floor: number;
  position: number;
  level: number;
  damages: number;
  equipment: Equipment[];
};

export type GuestDeclaration = {
  room: string;
  family: GuestFamily;
  vip: boolean;
  likes: Effect[];
  dislikes: Effect[];
  emits: Effect[];
  masteryBonus: number;
  bonus: number;
  troubles: number;
  movePenalty: number;
};

/** What a driver must offer the DSL: business declarations in, business facts out. */
export interface HotelDriver {
  declareHotelLevel(level: number): void;
  declareResearch(research: ResearchBonuses): void;
  declareBedroom(alias: string, bedroom: BedroomDeclaration): void;
  declareLodgedGuest(alias: string, guest: GuestDeclaration): void;
  satisfactionOf(guestAlias: string): Promise<number>;
  nightGainOf(guestAlias: string): Promise<number>;
}
