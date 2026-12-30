import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { assessHotel } from "../../../src/core/application/assess-hotel.ts";
import { applyPlan } from "../../../src/core/application/apply-plan.ts";
import { proposePlan, type ProposedPlan } from "../../../src/core/application/propose-plan.ts";
import { searchingWithin } from "../../../src/core/application/search-plan.ts";
import { Bedroom } from "../../../src/core/domain/bedroom.ts";
import { Lab } from "../../../src/core/domain/lab.ts";
import { ItemValuation, type Item } from "../../../src/core/domain/item.ts";
import { valuedAt } from "../../../src/core/application/valued-gateway.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { deferredPlacementsOf, type Action } from "../../../src/core/domain/plan.ts";
import { REPAIR_HOURS_PER_POINT } from "../../../src/core/domain/repair.ts";
import { DEFAULT_MOVE_CAP } from "../../../src/core/domain/search-options.ts";
import { Guest } from "../../../src/core/domain/guest.ts";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { ResearchBonuses, type ResearchLevels } from "../../../src/core/domain/research.ts";
import { Damage } from "../../../src/core/domain/values/damage.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { Effects } from "../../../src/core/domain/values/effects.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { HotelLevel } from "../../../src/core/domain/values/hotel-level.ts";
import { RoomLevel } from "../../../src/core/domain/values/room-level.ts";
import { NO_RESEARCH, NOON } from "../../dsl/hotel-dsl.ts";
import type {
  BedroomDeclaration,
  GuestDeclaration,
  GuestTraits,
  LabDeclaration,
  ApplicationView,
  HotelDriver,
  PlannedAction,
  PlanView,
  SearchSettingsView,
  WaitingGuestDeclaration,
} from "../../dsl/hotel-driver.ts";
import { InMemoryHotelGateway } from "./in-memory-gateway.ts";

/** The most the Consortium asks from a hotel at level 1. */
const TAX = 100;
const NEVER_OUT_OF_TIME = searchingWithin(SearchTime.UNLIMITED);

const HOURS_PER_DAY = 24;
const CHECKOUT_HOUR = 10;

/** The unit driver: runs the core directly, with a hotel held in memory. Aliases are used as ids. */
export class UnitDriver implements HotelDriver {
  readonly #bedrooms = new Map<string, Bedroom>();
  readonly #labs: Lab[] = [];
  readonly #waitingGuests: Guest[] = [];
  readonly #stock: Partial<Record<Item, number>> = {};
  #now = NOON.day * HOURS_PER_DAY + NOON.hour;
  #level = 1;
  #research: ResearchLevels = NO_RESEARCH;
  #idleStaff = 0;
  #tokens = 0;
  #money = 0;
  #game: InMemoryHotelGateway | null = null;
  #lastPlan: ProposedPlan | null = null;
  #valuation = ItemValuation.DEFAULT;
  #moveCap = DEFAULT_MOVE_CAP;
  #buys: boolean | undefined;
  readonly #pendingRefusals = new Map<string, string>();

  declareTime(time: { day: number; hour: number }): void {
    this.#now = time.day * HOURS_PER_DAY + time.hour;
  }

  declareHotelLevel(level: number): void {
    this.#level = level;
  }

  declareResearch(research: ResearchLevels): void {
    this.#research = research;
  }

  declareBedroom(alias: string, bedroom: BedroomDeclaration): void {
    const declared = new Bedroom({
      id: alias,
      floor: bedroom.floor,
      position: bedroom.position,
      level: RoomLevel.of(bedroom.level),
      damage: Damage.boundedFrom(bedroom.damages),
      equipment: bedroom.equipment,
      guest: null,
      constructionEnd: bedroom.constructionEndsInHours === null ? null : GameHour.of(this.#now + bedroom.constructionEndsInHours),
      forgottenItem: bedroom.forgottenItem,
      hasStaff: bedroom.staffInside,
    });
    const repairEnd = GameHour.of(this.#now + bedroom.damages * REPAIR_HOURS_PER_POINT);
    this.#bedrooms.set(alias, bedroom.repairing ? declared.withRepairUntil(repairEnd) : declared);
  }

  declareLab(alias: string, lab: LabDeclaration): void {
    const inHours = (hours: number | null) => (hours === null ? null : GameHour.of(this.#now + hours));
    this.#labs.push(new Lab({ id: alias, constructionEnd: inHours(lab.constructionEndsInHours), serviceEnd: inHours(lab.busyForHours) }));
  }

  declareServiceMachine(): void {
    throw new Error("Only the userscript answers the guests' requests by itself");
  }

  async allowRoomService(): Promise<string> {
    throw new Error("Only the userscript answers the guests' requests by itself");
  }

  declareTokens(count: number): void {
    this.#tokens = count;
  }

  declareMoney(amount: number): void {
    this.#money = amount;
  }

  async tokensLeft(): Promise<number> {
    return (await this.#gateway().snapshot()).tokens;
  }

  declareIdleStaff(count: number): void {
    this.#idleStaff = count;
  }

  declareStock(item: Item, count: number): void {
    this.#stock[item] = count;
  }

  declareLodgedGuest(alias: string, guest: GuestDeclaration): void {
    const bedroom = this.#bedrooms.get(guest.room);
    if (!bedroom) throw new Error(`Unknown bedroom ${guest.room}`);
    const today = Math.floor(this.#now / HOURS_PER_DAY);
    const departure = GameHour.of((today + guest.leavesAfterNights) * HOURS_PER_DAY + CHECKOUT_HOUR);
    this.#bedrooms.set(guest.room, bedroom.withGuest(guestFrom(alias, guest, Stay.lodgedUntil(departure))));
  }

  declareWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void {
    this.#waitingGuests.push(guestFrom(alias, guest, Stay.waiting(guest.stayNights)));
  }

  async satisfactionOf(guestAlias: string): Promise<number> {
    return (await assessHotel(this.#gateway())).satisfactionOf(guestAlias).value;
  }

  async nightGainOf(guestAlias: string): Promise<number> {
    return (await assessHotel(this.#gateway())).nightGainOf(guestAlias).amount;
  }

  refuseToPlace(guestAlias: string, reason: string): void {
    this.#pendingRefusals.set(guestAlias, reason);
  }

  welcomeWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void {
    this.#gateway().welcome(guestFrom(alias, guest, Stay.waiting(guest.stayNights)));
  }

  async roomOf(guestAlias: string): Promise<string | null> {
    const hotel = await this.#gateway().snapshot();
    return hotel.bedrooms.find(bedroom => bedroom.guest?.id === guestAlias)?.id ?? null;
  }

  async isInHotel(guestAlias: string): Promise<boolean> {
    const hotel = await this.#gateway().snapshot();
    return hotel.bedrooms.some(bedroom => bedroom.guest?.id === guestAlias) || hotel.waitingGuests.some(guest => guest.id === guestAlias);
  }

  async repairedRooms(): Promise<string[]> {
    const hotel = await this.#gateway().snapshot();
    return hotel.bedrooms.filter(bedroom => bedroom.isUnderRepair()).map(bedroom => bedroom.id);
  }

  async attendedRooms(): Promise<string[]> {
    const hotel = await this.#gateway().snapshot();
    return hotel.bedrooms.filter(bedroom => bedroom.guest?.attentionEndsAt).map(bedroom => bedroom.id);
  }

  async roomShownByGameOf(): Promise<string | null> {
    throw new Error("Only the userscript driver shows the game on screen");
  }

  makeServerAnnounce(): void {
    throw new Error("Only the userscript driver can make the server announce a figure");
  }

  async applyLastPlanWithDoubleClick(): Promise<ApplicationView> {
    throw new Error("Only the userscript driver has a button to click");
  }

  async setTokenRate(rate: number): Promise<void> {
    this.#valuation = ItemValuation.atRate(Money.of(rate));
  }

  async setSearchBudget(): Promise<void> {
    // The unit driver never runs out of time: the budget changes nothing here.
  }

  async setMoveCap(moves: number): Promise<void> {
    this.#moveCap = moves;
  }

  async setBuys(buys: boolean): Promise<void> {
    this.#buys = buys;
  }

  async runningWorkers(): Promise<number> {
    throw new Error("Only a browser runs Web Workers");
  }

  async shownSearchSettings(): Promise<SearchSettingsView> {
    throw new Error("Only the userscript has a panel to show the settings");
  }

  async revisitGame(): Promise<void> {
    throw new Error("Only the userscript keeps settings between visits");
  }

  async shownTokenRate(): Promise<number> {
    throw new Error("Only the userscript has a panel to show the rate");
  }

  async proposePlan(): Promise<PlanView> {
    this.#lastPlan = await proposePlan(valuedAt(this.#gateway(), this.#valuation), NEVER_OUT_OF_TIME, undefined, { moveCap: this.#moveCap, buys: this.#buys });
    return planView(this.#lastPlan);
  }

  async applyLastPlan(): Promise<ApplicationView> {
    if (!this.#lastPlan) throw new Error("No plan to apply");
    const result = await applyPlan(valuedAt(this.#gateway(), this.#valuation), this.#lastPlan, NEVER_OUT_OF_TIME, { moveCap: this.#moveCap, buys: this.#buys });
    if (result.kind === "applied") return result;
    if (result.kind === "outdated") return { kind: "outdated", newPlan: planView(result.newPlan) };
    if (result.refused.kind !== "assign") throw new Error("Only placements can be refused in these scenarios");
    return { kind: "refused", done: result.done.map(action => plannedAction(action, this.#lastPlan!)), refusedGuest: result.refused.guestId, reason: result.reason };
  }

  #gateway(): InMemoryHotelGateway {
    if (!this.#game) {
      this.#game = new InMemoryHotelGateway(this.#snapshot());
      for (const [guest, reason] of this.#pendingRefusals) this.#game.refuseToPlace(guest, reason);
    }
    return this.#game;
  }

  #snapshot(): Hotel {
    return new Hotel({
      now: GameHour.of(this.#now),
      level: HotelLevel.of(this.#level),
      research: new ResearchBonuses(this.#research),
      bedrooms: [...this.#bedrooms.values()],
      waitingGuests: [...this.#waitingGuests],
      inventory: Inventory.of(this.#stock),
      idleStaff: this.#idleStaff,
      tokens: this.#tokens,
      moneyAfterTax: Money.of(this.#money - TAX),
      labs: [...this.#labs],
    });
  }
}

function planView(plan: ProposedPlan): PlanView {
    return {
      actions: plannedActions(plan),
      optimality: plan.optimality,
      valueBefore: plan.revenueBefore.amount,
      valueAfter: plan.revenueAfter.amount,
      departureCosts: Math.round(plan.departureCosts.amount),
      gaps: [],
      predictedSatisfactions: new Map([...plan.predictedSatisfactions].map(([guest, satisfaction]) => [guest, satisfaction.value])),
      bestParcel: plan.bestParcel && {
        room: plan.bestParcel.bedroomId,
        emits: plan.bestParcel.emits,
        likes: plan.bestParcel.likes,
        dislikes: plan.bestParcel.dislikes,
        unlocks: plan.bestParcel.unlockedGuestIds,
        gain: plan.bestParcel.gain.amount,
      },
      parcelsWaiting: plan.parcelsWaiting,
    };
}

function plannedActions(plan: ProposedPlan): PlannedAction[] {
  const deferred = deferredPlacementsOf(plan.basis, plan.actions);
  return plan.actions.map(action => {
    const planned = plannedAction(action, plan);
    return deferred.has(action) ? { ...planned, afterRepair: true } as PlannedAction : planned;
  });
}

function plannedAction(action: Action, plan: ProposedPlan): PlannedAction {
  if (action.kind === "buy") return { kind: "buy", item: action.item };
  if (action.kind === "sacrifice") return { kind: "sacrifice", guest: action.guestId, lab: action.labId, cost: Math.round(plan.sacrificeCosts.get(action.guestId)!.amount) };
  if (action.kind === "collect") return { kind: "collect", room: action.bedroomId };
  if (action.kind === "equip") return { kind: "equip", equipment: action.equipment, room: action.bedroomId };
  if (action.kind === "use") return { kind: "use", item: action.item, room: action.bedroomId };
  if (action.kind === "move") return { kind: "move", guest: action.guestId, room: action.bedroomId };
  if (action.kind === "attend") return { kind: "attend", room: action.bedroomId };
  if (action.kind === "repair") return { kind: "repair", room: action.bedroomId };
  return { kind: "assign", guest: action.guestId, room: action.bedroomId };
}

function guestFrom(alias: string, traits: GuestTraits, stay: Guest["stay"]): Guest {
  return new Guest({
    id: alias,
    stay,
    family: traits.family,
    isVip: traits.vip,
    likes: Effects.of(...traits.likes),
    dislikes: Effects.of(...traits.dislikes),
    emits: Effects.of(...traits.emits),
    masteryBonus: traits.masteryBonus,
    bonus: traits.bonus,
    troubles: traits.troubles,
    movePenalty: traits.movePenalty,
  });
}
