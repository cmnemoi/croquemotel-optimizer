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

export type Action = CollectAction | AssignAction;
