import { effectsEmittedBy, type Equipment } from "./equipment.ts";
import type { Guest } from "./guest.ts";
import type { Damage } from "./values/damage.ts";
import type { Effect } from "./values/effects.ts";
import type { GameHour } from "./values/game-hour.ts";
import type { HotelLevel } from "./values/hotel-level.ts";
import type { UsableItem } from "./item.ts";
import { Integer } from "./values/number-sets.ts";
import type { RoomLevel } from "./values/room-level.ts";

export type BedroomState = {
  id: string;
  floor: number;
  position: number;
  level: RoomLevel;
  damage: Damage;
  equipment: readonly Equipment[];
  guest: Guest | null;
  constructionEnd: GameHour | null;
  forgottenItem: string | null;
  hasStaff: boolean;
};

const LAST_HOTEL_LEVEL_WHERE_LEVEL_2_IS_LUXURY = 3;
const EQUIPMENT_SLOTS = 2;

export class Bedroom {
  readonly id: string;
  readonly floor: number;
  readonly position: number;
  readonly level: RoomLevel;
  readonly damage: Damage;
  readonly equipment: readonly Equipment[];
  readonly guest: Guest | null;
  readonly constructionEnd: GameHour | null;
  readonly forgottenItem: string | null;
  readonly hasStaff: boolean;

  /** @spec snapshot.whole-counts */
  constructor(state: BedroomState) {
    this.id = state.id;
    this.floor = Integer.from(0).require(state.floor, "A floor");
    this.position = Integer.any().require(state.position, "A position");
    this.level = state.level;
    this.damage = state.damage;
    this.equipment = state.equipment;
    this.guest = state.guest;
    this.constructionEnd = state.constructionEnd;
    this.forgottenItem = state.forgottenItem;
    this.hasStaff = state.hasStaff;
  }

  has(equipment: Equipment): boolean {
    return this.equipment.includes(equipment);
  }

  isIsolated(): boolean {
    return this.has("isolation");
  }

  /** @spec satisfaction.equipment-effects @spec satisfaction.multi-effect-sources */
  emittedEffects(): Effect[] {
    return this.equipment.flatMap(equipment => effectsEmittedBy(equipment).list());
  }

  /**
   * The server's `refusalReason`: a damaged bedroom is fine.
   *
   * @spec room.accepts-guest
   * @spec room.damaged-accepts
   */
  acceptsGuestAt(now: GameHour): boolean {
    return !this.guest && !this.#isUnderConstructionAt(now) && !this.forgottenItem && !this.hasStaff;
  }

  /**
   * The server's `equipRoom` checks.
   *
   * @spec equip.slots
   * @spec equip.no-duplicate
   * @spec equip.not-under-construction
   */
  acceptsEquipmentAt(equipment: Equipment, now: GameHour): boolean {
    return this.equipment.length < EQUIPMENT_SLOTS && !this.has(equipment) && !this.#isUnderConstructionAt(now);
  }

  /**
   * The server's `useRoomItem` checks: a gift goes to a guest who has not
   * received any attention yet, a repair kit to a damaged bedroom.
   *
   * @spec item.present
   * @spec item.repair-kit
   */
  acceptsUseOf(item: UsableItem, now: GameHour): boolean {
    if (this.#isUnderConstructionAt(now)) return false;
    if (item === "repairKit") return this.damage.points > 0;
    return this.guest !== null && this.guest.bonus === 0;
  }

  #isUnderConstructionAt(now: GameHour): boolean {
    return this.constructionEnd !== null && this.constructionEnd.isAfter(now);
  }

  /** @spec satisfaction.vip-luxury */
  isLuxuryFor(hotelLevel: HotelLevel): boolean {
    const lowestLuxuryLevel = hotelLevel.isAtMost(LAST_HOTEL_LEVEL_WHERE_LEVEL_2_IS_LUXURY) ? 2 : 3;
    return this.level.level >= lowestLuxuryLevel;
  }

  withGuest(guest: Guest | null): Bedroom {
    return new Bedroom({ ...this, guest });
  }

  withStaff(hasStaff: boolean): Bedroom {
    return new Bedroom({ ...this, hasStaff });
  }

  withEquipment(equipment: Equipment): Bedroom {
    return new Bedroom({ ...this, equipment: [...this.equipment, equipment] });
  }

  withDamage(damage: Damage): Bedroom {
    return new Bedroom({ ...this, damage });
  }

  /** After Fireworks: more damage, and no equipment left. */
  withDamageAndNoEquipment(damage: Damage): Bedroom {
    return new Bedroom({ ...this, damage, equipment: [] });
  }

  withoutForgottenItem(): Bedroom {
    return new Bedroom({ ...this, forgottenItem: null });
  }
}
