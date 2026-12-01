import type { Equipment, GuestFamily, ResearchBonuses } from "../../src/core/domain/hotel.ts";
import type { Effect } from "../../src/core/domain/values/effects.ts";

export type BedroomDeclaration = {
  floor: number;
  position: number;
  level: number;
  damages: number;
  equipment: Equipment[];
  staffInside: boolean;
  /** Negative when the construction is already over. */
  constructionEndsInHours: number | null;
  forgottenItem: string | null;
};

export type GuestTraits = {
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

export type GuestDeclaration = GuestTraits & { room: string; leavesAfterNights: number };

export type WaitingGuestDeclaration = GuestTraits & { stayNights: number };

export type PlannedAction = { kind: "collect"; room: string } | { kind: "assign"; guest: string; room: string };

/** A proposed plan, in business terms. */
export type PlanView = {
  actions: PlannedAction[];
  guaranteedOptimal: boolean;
  valueAfter: number;
  predictedSatisfactions: ReadonlyMap<string, number>;
};

export type ApplicationView =
  | { kind: "applied" }
  | { kind: "outdated"; newPlan: PlanView }
  | { kind: "refused"; refusedGuest: string; reason: string };

/** What a driver must offer the DSL: business declarations in, business facts out. */
export interface HotelDriver {
  declareTime(time: { day: number; hour: number }): void;
  declareHotelLevel(level: number): void;
  declareResearch(research: ResearchBonuses): void;
  declareBedroom(alias: string, bedroom: BedroomDeclaration): void;
  declareLodgedGuest(alias: string, guest: GuestDeclaration): void;
  declareWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void;
  satisfactionOf(guestAlias: string): Promise<number>;
  nightGainOf(guestAlias: string): Promise<number>;
  proposePlan(): Promise<PlanView>;
  applyLastPlan(): Promise<ApplicationView>;
  refuseToPlace(guestAlias: string, reason: string): void;
  welcomeWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void;
  roomOf(guestAlias: string): Promise<string | null>;
}
