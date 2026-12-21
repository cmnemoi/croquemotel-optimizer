import { effectsEmittedBy, type Equipment } from "./equipment.ts";
import type { Guest } from "./guest.ts";
import { Damage } from "./values/damage.ts";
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
  /** When the staff member repairing it is done; the damage is already the one left then. */
  repairEnd?: GameHour | null;
};

const LAST_HOTEL_LEVEL_WHERE_LEVEL_2_IS_LUXURY = 3;
/** A bedroom holds at most two pieces of equipment. @spec equip.slots */
export const EQUIPMENT_SLOTS = 2;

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
  readonly repairEnd: GameHour | null;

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
    this.repairEnd = state.repairEnd ?? null;
  }

  has(equipment: Equipment): boolean {
    return this.equipment.includes(equipment);
  }

  isIsolated(): boolean {
    return this.has("isolation");
  }

  /** @spec satisfaction.equipment-effects @spec satisfaction.multi-effect-sources */
  equipmentEmitting(effect: Effect): number {
    let count = 0;
    for (const item of this.equipment) if (effectsEmittedBy(item).has(effect)) count++;
    return count;
  }

  /**
   * The server's `refusalReason`: a damaged bedroom is fine.
   *
   * @spec room.accepts-guest
   * @spec room.damaged-accepts
   */
  acceptsGuestAt(now: GameHour): boolean {
    return !this.guest && !this.isUnderConstructionAt(now) && !this.forgottenItem && !this.hasStaff;
  }

  /**
   * The server's `equipRoom` checks: a staff member at work is no obstacle.
   *
   * @spec equip.slots
   * @spec equip.no-duplicate
   * @spec equip.not-under-construction
   * @spec repair.deferred-placement
   */
  acceptsEquipmentAt(equipment: Equipment, now: GameHour): boolean {
    return this.freeEquipmentSlots() > 0 && !this.has(equipment) && !this.isUnderConstructionAt(now);
  }

  /**
   * The server's `useRoomItem` checks: a gift goes to a guest who has not
   * received any attention yet, a repair kit to a damaged bedroom.
   *
   * @spec item.present
   * @spec item.repair-kit
   */
  acceptsUseOf(item: UsableItem, now: GameHour): boolean {
    if (this.isUnderConstructionAt(now) || this.isUnderRepair()) return false;
    if (item === "repairKit") return this.damage.points > 0;
    return this.guest !== null && this.guest.bonus === 0;
  }

  /**
   * A staff member is repairing it: nothing but equipment and a guest from
   * the queue, placed once the repair is over, is planned there.
   *
   * @spec repair.deferred-placement
   */
  isUnderRepair(): boolean {
    return this.repairEnd !== null;
  }

  /**
   * Empty, under repair, and so free for a guest of the queue once the
   * repair ends.
   *
   * @spec repair.deferred-placement
   */
  awaitsGuestAfterRepair(): boolean {
    return this.isUnderRepair() && this.guest === null;
  }

  isUnderConstructionAt(now: GameHour): boolean {
    return this.constructionEnd !== null && this.constructionEnd.isAfter(now);
  }

  freeEquipmentSlots(): number {
    return EQUIPMENT_SLOTS - this.equipment.length;
  }

  /** @spec satisfaction.vip-luxury */
  isLuxuryFor(hotelLevel: HotelLevel): boolean {
    const lowestLuxuryLevel = hotelLevel.isAtMost(LAST_HOTEL_LEVEL_WHERE_LEVEL_2_IS_LUXURY) ? 2 : 3;
    return this.level.level >= lowestLuxuryLevel;
  }

  withGuest(guest: Guest | null): Bedroom {
    return new Bedroom({ ...this, guest });
  }

  /** Its guest receives more satisfaction: a gift, attentions, a night item. */
  withGuestBonus(points: number): Bedroom {
    return this.withGuest(this.guest!.withExtraBonus(points));
  }

  /**
   * The server's `moveGuest`, on the bedroom the guest comes to: their
   * staff comes along.
   *
   * @spec move.staff-follows
   */
  withGuestMovedFrom(origin: Bedroom, moved: Guest): Bedroom {
    return this.withGuest(moved).withStaff(origin.hasStaff);
  }

  /** The bedroom its guest moved out of, their staff with them: it is free. @spec move.staff-follows */
  leftByItsGuest(): Bedroom {
    return this.withGuest(null).withStaff(false);
  }

  withStaff(hasStaff: boolean): Bedroom {
    return new Bedroom({ ...this, hasStaff });
  }

  /** A staff member repairs it until `end`: it is then clean. */
  withRepairUntil(end: GameHour): Bedroom {
    return new Bedroom({ ...this, damage: Damage.of(Damage.NONE), hasStaff: true, repairEnd: end });
  }

  /** The staff member is done repairing it. */
  withoutRepair(): Bedroom {
    return new Bedroom({ ...this, hasStaff: false, repairEnd: null });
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
