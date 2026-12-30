import type { Equipment } from "../../src/core/domain/equipment.ts";
import type { GuestFamily } from "../../src/core/domain/guest.ts";
import type { Item, UsableItem } from "../../src/core/domain/item.ts";
import type { ResearchLevels } from "../../src/core/domain/research.ts";
import type { Effect } from "../../src/core/domain/values/effects.ts";

export type BedroomDeclaration = {
  floor: number;
  position: number;
  level: number;
  damages: number;
  equipment: Equipment[];
  staffInside: boolean;
  /** A staff member is repairing it: it is clean when the repair ends. */
  repairing?: boolean;
  /** Negative when the construction is already over. */
  constructionEndsInHours: number | null;
  forgottenItem: string | null;
};

/** An Institut du bonheur: where a guest is sacrificed. */
export type LabDeclaration = {
  floor: number;
  position: number;
  /** Still closed for this long after a sacrifice; null when free. */
  busyForHours: number | null;
  constructionEndsInHours: number | null;
};

/** A machine that answers the guests' requests, such as a laundry. */
export type ServiceMachineDeclaration = { floor: number; position: number; service: string };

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

export type GuestDeclaration = GuestTraits & {
  room: string;
  leavesAfterNights: number;
  /** The machine this guest asks for, and how long the request still holds. */
  asksFor?: { service: string; expiresInHours: number };
};

export type WaitingGuestDeclaration = GuestTraits & { stayNights: number };

export type PlannedAction =
  | { kind: "collect"; room: string }
  | { kind: "assign"; guest: string; room: string; afterRepair?: true }
  | { kind: "move"; guest: string; room: string }
  | { kind: "equip"; equipment: Equipment; room: string }
  | { kind: "use"; item: UsableItem; room: string }
  | { kind: "attend"; room: string }
  | { kind: "repair"; room: string }
  | { kind: "buy"; item: Item }
  /** `cost`: what the other guests' trouble costs the stay, rounded to the C€. */
  | { kind: "sacrifice"; guest: string; lab: string; cost: number };

/** A proposed plan, in business terms. */
export type ParcelView = {
  room: string;
  emits: Effect;
  likes: Effect[];
  dislikes: Effect[];
  /** Waiting guests that a plan rebuilt around the parcel would place. */
  unlocks: string[];
  gain: number;
};

export type GapView = { guest: string; figure: "satisfaction" | "gain"; server: number; computed: number };

export type PlanView = {
  actions: PlannedAction[];
  /** How far the plan is known to be the best, as the panel would tell it. */
  optimality: "proven" | "best-found";
  valueBefore: number;
  valueAfter: number;
  /** Repairs and lost equipment the departures will cost, rounded to the C€. */
  departureCosts: number;
  /** Disagreements with the server, as the player sees them; empty when the driver cannot show any. */
  gaps: GapView[];
  /** What the panel shows; absent when the driver has no panel. */
  searchTimeShown?: boolean;
  cacheHitShown?: boolean;
  applyButton?: string | null;
  predictedSatisfactions: ReadonlyMap<string, number>;
  bestParcel: ParcelView | null;
  /** Parcels still waiting in the queue once the plan is applied. */
  parcelsWaiting: number;
};

export type ApplicationView =
  | { kind: "applied" }
  | { kind: "outdated"; newPlan: PlanView }
  | { kind: "refused"; done: PlannedAction[]; refusedGuest: string; reason: string };

/** What a driver must offer the DSL: business declarations in, business facts out. */
export interface HotelDriver {
  declareTime(time: { day: number; hour: number }): void;
  declareHotelLevel(level: number): void;
  declareResearch(research: ResearchLevels): void;
  declareBedroom(alias: string, bedroom: BedroomDeclaration): void;
  declareLab(alias: string, lab: LabDeclaration): void;
  declareServiceMachine(machine: ServiceMachineDeclaration): void;
  declareStock(item: Item, count: number): void;
  declareIdleStaff(count: number): void;
  declareTokens(count: number): void;
  /** The money in the till, in C€. */
  declareMoney(amount: number): void;
  /** The tokens left in the game, after an application. */
  tokensLeft(): Promise<number>;
  declareLodgedGuest(alias: string, guest: GuestDeclaration): void;
  declareWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void;
  satisfactionOf(guestAlias: string): Promise<number>;
  nightGainOf(guestAlias: string): Promise<number>;
  proposePlan(): Promise<PlanView>;
  applyLastPlan(): Promise<ApplicationView>;
  refuseToPlace(guestAlias: string, reason: string): void;
  welcomeWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void;
  roomOf(guestAlias: string): Promise<string | null>;
  /** Whether the guest is still in the hotel, in a bedroom or in the queue. */
  isInHotel(guestAlias: string): Promise<boolean>;
  /** The bedrooms where a staff member is giving attentions. */
  attendedRooms(): Promise<string[]>;
  /** Bedrooms where a staff member is repairing. */
  repairedRooms(): Promise<string[]>;
  /** Where the game itself, on screen, shows the guest after an application. */
  roomShownByGameOf(guestAlias: string): Promise<string | null>;
  /** Makes the server announce a figure that the rules do not give. */
  makeServerAnnounce(guestAlias: string, satisfaction: number): void;
  /** Clicks the apply button twice in a row, like an impatient player. */
  applyLastPlanWithDoubleClick(): Promise<ApplicationView>;
  /** What a token is worth to the player, in C€. */
  setTokenRate(rate: number): Promise<void>;
  /** How long the search may run, in seconds. */
  setSearchBudget(seconds: number): Promise<void>;
  /** The most guests a plan may move. */
  setMoveCap(moves: number): Promise<void>;
  /** Whether the plan may buy from the Supermarket. */
  setBuys(buys: boolean): Promise<void>;
  /** Lets the tool answer the guests' requests by itself, and waits for what it says of its first visit. */
  allowRoomService(): Promise<string>;
  /** The search settings the panel shows. */
  shownSearchSettings(): Promise<SearchSettingsView>;
  /** Leaves the game and comes back, like the next day. */
  revisitGame(): Promise<void>;
  /** The token rate the panel shows. */
  shownTokenRate(): Promise<number>;
  /** How many Web Workers the page runs. */
  runningWorkers(): Promise<number>;
}

export type SearchSettingsView = { budgetSeconds: number; moveCap: number };
