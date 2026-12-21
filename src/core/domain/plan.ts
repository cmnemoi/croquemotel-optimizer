import { attentionEndFor } from "./attention.ts";
import { repairEndFor } from "./repair.ts";
import type { Equipment } from "./equipment.ts";
import type { Hotel } from "./hotel.ts";
import { isUsable, supermarketPrice, type Item, type UsableItem } from "./item.ts";
import { Damage } from "./values/damage.ts";

const GIFT_BONUS = { present: 1, bigPresent: 2 } as const;

/** Pick up the item a departed guest left behind, which frees the bedroom. */
export class CollectAction {
  readonly kind = "collect";
  readonly bedroomId: string;

  constructor(bedroomId: string) {
    this.bedroomId = bedroomId;
  }

  /** @spec plan.ordered */
  appliedTo(hotel: Hotel): Hotel {
    return hotel.withBedroom(hotel.bedroom(this.bedroomId).withoutForgottenItem());
  }

  describe(): string {
    return `collect ${this.bedroomId}`;
  }
}

/** Give a waiting guest a bedroom. */
export class AssignAction {
  readonly kind = "assign";
  readonly guestId: string;
  readonly bedroomId: string;

  constructor(placement: { guest: string; bedroom: string }) {
    this.guestId = placement.guest;
    this.bedroomId = placement.bedroom;
  }

  /** @spec plan.ordered */
  appliedTo(hotel: Hotel): Hotel {
    const guest = hotel.waitingGuest(this.guestId);
    return hotel.withoutWaitingGuest(guest).withBedroom(hotel.bedroom(this.bedroomId).withGuest(guest));
  }

  describe(): string {
    return `assign ${this.guestId} ${this.bedroomId}`;
  }
}

/** Install a piece of equipment from the inventory in a bedroom; it stays there for good. */
export class EquipAction {
  readonly kind = "equip";
  readonly equipment: Equipment;
  readonly bedroomId: string;

  constructor(installation: { equipment: Equipment; bedroom: string }) {
    this.equipment = installation.equipment;
    this.bedroomId = installation.bedroom;
  }

  /** @spec plan.ordered @spec equip.from-inventory */
  appliedTo(hotel: Hotel): Hotel {
    const equipped = hotel.bedroom(this.bedroomId).withEquipment(this.equipment);
    return hotel.withInventory(hotel.inventory.withoutOne(this.equipment)).withBedroom(equipped);
  }

  /** The item it takes from the stock. */
  get item(): Equipment {
    return this.equipment;
  }

  /** The server's `equipRoom` checks. @spec equip.from-inventory */
  isAcceptedIn(hotel: Hotel): boolean {
    return hotel.inventory.has(this.equipment) && hotel.bedroom(this.bedroomId).acceptsEquipmentAt(this.equipment, hotel.now);
  }

  describe(): string {
    return `equip ${this.equipment} ${this.bedroomId}`;
  }
}

/** Use an item at once on a bedroom: a gift for its guest, or a repair. */
export class UseAction {
  readonly kind = "use";
  readonly item: UsableItem;
  readonly bedroomId: string;

  constructor(use: { item: UsableItem; bedroom: string }) {
    this.item = use.item;
    this.bedroomId = use.bedroom;
  }

  /** @spec plan.ordered @spec item.present @spec item.repair-kit */
  appliedTo(hotel: Hotel): Hotel {
    const bedroom = hotel.bedroom(this.bedroomId);
    const used = this.item === "repairKit" ? bedroom.withDamage(Damage.of(Damage.NONE)) : bedroom.withGuestBonus(GIFT_BONUS[this.item]);
    return hotel.withInventory(hotel.inventory.withoutOne(this.item)).withBedroom(used);
  }

  /** The server's `useRoomItem` checks. */
  isAcceptedIn(hotel: Hotel): boolean {
    return hotel.inventory.has(this.item) && hotel.bedroom(this.bedroomId).acceptsUseOf(this.item, hotel.now);
  }

  describe(): string {
    return `use ${this.item} ${this.bedroomId}`;
  }
}

/** An action that takes an item from the stock: equipment to install, or an item to use. */
export type StockAction = EquipAction | UseAction;

export function takesFromStock(action: Action): action is StockAction {
  return action instanceof EquipAction || action instanceof UseAction;
}

/** The action that puts this item in this bedroom: used when usable, installed otherwise. */
export function stockActionFor(item: Item, bedroomId: string): StockAction {
  return isUsable(item) ? new UseAction({ item, bedroom: bedroomId }) : new EquipAction({ equipment: item, bedroom: bedroomId });
}

/** Take a lodged guest to another bedroom, free at that moment. */
export class MoveAction {
  readonly kind = "move";
  readonly guestId: string;
  readonly bedroomId: string;

  constructor(move: { guest: string; bedroom: string }) {
    this.guestId = move.guest;
    this.bedroomId = move.bedroom;
  }

  /**
   * The server's `moveGuest`: the guest's staff comes along, so the bedroom
   * left behind is free; the stay keeps its departure.
   *
   * @spec plan.ordered
   * @spec move.sets-penalty
   * @spec move.staff-follows
   */
  appliedTo(hotel: Hotel): Hotel {
    const origin = hotel.bedroomOf(this.guestId);
    const moved = origin.guest!.movedWith(hotel.research);
    return hotel.withBedroom(origin.leftByItsGuest()).withBedroom(hotel.bedroom(this.bedroomId).withGuestMovedFrom(origin, moved));
  }

  describe(): string {
    return `move ${this.guestId} ${this.bedroomId}`;
  }
}

/** Send a staff member from the hall to attend to the guest of a bedroom. */
export class AttendAction {
  readonly kind = "attend";
  readonly bedroomId: string;

  constructor(bedroomId: string) {
    this.bedroomId = bedroomId;
  }

  /**
   * The server's `assign` to an occupied bedroom: the staff member stays
   * until the attentions end, and follows the guest if they move.
   *
   * @spec plan.ordered
   * @spec attend.expected-value
   */
  appliedTo(hotel: Hotel): Hotel {
    const bedroom = hotel.bedroom(this.bedroomId);
    const attended = bedroom.guest!.withAttentionUntil(attentionEndFor(bedroom.guest!, hotel));
    return hotel.withIdleStaff(hotel.idleStaff - 1).withBedroom(bedroom.withGuest(attended).withStaff(true));
  }

  describe(): string {
    return `attend ${this.bedroomId}`;
  }
}

/** Send a staff member from the hall to repair an empty bedroom. */
export class RepairAction {
  readonly kind = "repair";
  readonly bedroomId: string;
  /** The damage points repaired, each paid. */
  readonly points: number;

  constructor(repair: { bedroom: string; points: number }) {
    this.bedroomId = repair.bedroom;
    this.points = repair.points;
  }

  /**
   * The server's `assign` to an empty damaged bedroom: the staff member
   * stays until it is clean, and no guest may come in before.
   *
   * @spec plan.ordered
   * @spec repair.value
   */
  appliedTo(hotel: Hotel): Hotel {
    const bedroom = hotel.bedroom(this.bedroomId);
    return hotel.withIdleStaff(hotel.idleStaff - 1).withBedroom(bedroom.withRepairUntil(repairEndFor(bedroom, hotel)));
  }

  describe(): string {
    return `repair ${this.bedroomId}`;
  }
}

/** Send a waiting guest to an Institut du bonheur, where they are sacrificed. */
export class SacrificeAction {
  readonly kind = "sacrifice";
  readonly guestId: string;
  readonly labId: string;

  constructor(sacrifice: { guest: string; lab: string }) {
    this.guestId = sacrifice.guest;
    this.labId = sacrifice.lab;
  }

  /**
   * The server's `sacrificeGuest`: the guest is gone, the Institute closes
   * for two hours, and every other guest takes a trouble, none spared.
   *
   * @spec plan.ordered
   * @spec lab.witnesses
   */
  appliedTo(hotel: Hotel): Hotel {
    const without = hotel.withoutWaitingGuest(hotel.waitingGuest(this.guestId));
    return without.withEveryGuestTroubled().withLab(hotel.lab(this.labId).servingFrom(hotel.now));
  }

  describe(): string {
    return `sacrifice ${this.guestId} ${this.labId}`;
  }
}

/**
 * Buy one copy of an item at the Supermarket: it goes into the inventory
 * right away, for the actions that follow.
 *
 * @spec purchase.in-plan
 * @spec purchase.tokens
 */
export class BuyAction {
  readonly kind = "buy";
  readonly item: Item;

  constructor(item: Item) {
    this.item = item;
  }

  isAcceptedIn(hotel: Hotel): boolean {
    return hotel.tokens >= supermarketPrice(this.item).count;
  }

  /** @spec plan.ordered */
  appliedTo(hotel: Hotel): Hotel {
    return hotel.withInventory(hotel.inventory.withOne(this.item)).withTokens(hotel.tokens - supermarketPrice(this.item).count);
  }

  describe(): string {
    return `buy ${this.item}`;
  }
}

export type Action = CollectAction | AssignAction | MoveAction | EquipAction | UseAction | AttendAction | RepairAction | SacrificeAction | BuyAction;

/**
 * The placements that wait for the end of a repair: the server refuses a
 * guest on a working staff member. They count in the plan, but the next
 * plan sends them.
 *
 * @spec repair.deferred-placement
 * @spec apply.deferred
 */
export function deferredPlacementsOf(hotel: Hotel, actions: readonly Action[]): Set<Action> {
  const deferred = new Set<Action>();
  let reached = hotel;
  for (const action of actions) {
    if (action instanceof AssignAction && reached.bedroom(action.bedroomId).isUnderRepair()) deferred.add(action);
    reached = action.appliedTo(reached);
  }
  return deferred;
}
