import type { Equipment } from "./equipment.ts";
import type { Hotel } from "./hotel.ts";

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

  describe(): string {
    return `equip ${this.equipment} ${this.bedroomId}`;
  }
}

export type Action = CollectAction | AssignAction | EquipAction;
