import { assessHotel } from "../../src/core/application/assess-hotel.ts";
import { applyPlan } from "../../src/core/application/apply-plan.ts";
import { proposePlan, type ProposedPlan } from "../../src/core/application/propose-plan.ts";
import type { Bedroom, Guest, HotelSnapshot, ResearchBonuses } from "../../src/core/domain/hotel.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Effects } from "../../src/core/domain/values/effects.ts";
import { RoomLevel } from "../../src/core/domain/values/room-level.ts";
import { NO_RESEARCH, NOON } from "../dsl/hotel-dsl.ts";
import type {
  BedroomDeclaration,
  GuestDeclaration,
  GuestTraits,
  ApplicationView,
  HotelDriver,
  PlanView,
  WaitingGuestDeclaration,
} from "../dsl/hotel-driver.ts";
import { InMemoryHotelGateway } from "./in-memory-gateway.ts";

const HOURS_PER_DAY = 24;
const CHECKOUT_HOUR = 10;

/** Runs the core directly, with a hotel held in memory. Aliases are used as ids. */
export class InMemoryDriver implements HotelDriver {
  readonly #bedrooms = new Map<string, Bedroom>();
  readonly #waitingGuests: Guest[] = [];
  #now = NOON.day * HOURS_PER_DAY + NOON.hour;
  #level = 1;
  #research: ResearchBonuses = NO_RESEARCH;
  #game: InMemoryHotelGateway | null = null;
  #lastPlan: ProposedPlan | null = null;
  readonly #pendingRefusals = new Map<string, string>();

  declareTime(time: { day: number; hour: number }): void {
    this.#now = time.day * HOURS_PER_DAY + time.hour;
  }

  declareHotelLevel(level: number): void {
    this.#level = level;
  }

  declareResearch(research: ResearchBonuses): void {
    this.#research = research;
  }

  declareBedroom(alias: string, bedroom: BedroomDeclaration): void {
    this.#bedrooms.set(alias, {
      id: alias,
      floor: bedroom.floor,
      position: bedroom.position,
      level: RoomLevel.of(bedroom.level),
      damage: Damage.boundedFrom(bedroom.damages),
      equipment: bedroom.equipment,
      guest: null,
      constructionEndHours: bedroom.constructionEndsInHours === null ? null : this.#now + bedroom.constructionEndsInHours,
      forgottenItem: bedroom.forgottenItem,
      hasStaff: bedroom.staffInside,
    });
  }

  declareLodgedGuest(alias: string, guest: GuestDeclaration): void {
    const bedroom = this.#bedrooms.get(guest.room);
    if (!bedroom) throw new Error(`Unknown bedroom ${guest.room}`);
    const today = Math.floor(this.#now / HOURS_PER_DAY);
    const departureHours = (today + guest.leavesAfterNights) * HOURS_PER_DAY + CHECKOUT_HOUR;
    this.#bedrooms.set(guest.room, { ...bedroom, guest: guestFrom(alias, guest, { kind: "lodged", departureHours }) });
  }

  declareWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void {
    this.#waitingGuests.push(guestFrom(alias, guest, { kind: "waiting", nights: guest.stayNights }));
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
    this.#gateway().welcome(guestFrom(alias, guest, { kind: "waiting", nights: guest.stayNights }));
  }

  async roomOf(guestAlias: string): Promise<string | null> {
    const hotel = await this.#gateway().snapshot();
    return hotel.bedrooms.find(bedroom => bedroom.guest?.id === guestAlias)?.id ?? null;
  }

  async proposePlan(): Promise<PlanView> {
    this.#lastPlan = await proposePlan(this.#gateway(), { isOutOfTime: () => false });
    return planView(this.#lastPlan);
  }

  async applyLastPlan(): Promise<ApplicationView> {
    if (!this.#lastPlan) throw new Error("No plan to apply");
    const result = await applyPlan(this.#gateway(), this.#lastPlan, { isOutOfTime: () => false });
    if (result.kind === "applied") return result;
    if (result.kind === "outdated") return { kind: "outdated", newPlan: planView(result.newPlan) };
    if (result.refused.kind !== "assign") throw new Error("Only placements can be refused in these scenarios");
    return { kind: "refused", refusedGuest: result.refused.guestId, reason: result.reason };
  }

  #gateway(): InMemoryHotelGateway {
    if (!this.#game) {
      this.#game = new InMemoryHotelGateway(this.#snapshot());
      for (const [guest, reason] of this.#pendingRefusals) this.#game.refuseToPlace(guest, reason);
    }
    return this.#game;
  }

  #snapshot(): HotelSnapshot {
    return {
      now: this.#now,
      level: this.#level,
      research: this.#research,
      bedrooms: [...this.#bedrooms.values()],
      waitingGuests: [...this.#waitingGuests],
    };
  }
}

function planView(plan: ProposedPlan): PlanView {
    return {
      actions: plan.actions.map(action =>
        action.kind === "collect"
          ? { kind: "collect", room: action.bedroomId }
          : { kind: "assign", guest: action.guestId, room: action.bedroomId },
      ),
      guaranteedOptimal: plan.guaranteedOptimal,
      valueAfter: plan.valueAfter.amount,
      predictedSatisfactions: new Map([...plan.predictedSatisfactions].map(([guest, satisfaction]) => [guest, satisfaction.value])),
    };
}

function guestFrom(alias: string, traits: GuestTraits, stay: Guest["stay"]): Guest {
  return {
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
  };
}
