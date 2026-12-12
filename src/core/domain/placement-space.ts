import type { Bedroom } from "./bedroom.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { CollectAction, type Action, type RepairAction } from "./plan.ts";

/** Where the guests may end up once the forgotten items are collected and some repairs started: the bedrooms open to them, and who may move. */
export type PlacementSpace = {
  hotel: Hotel;
  /** The plan so far: the collects, and the repairs tried first. */
  collected: Outcome;
  freeBedrooms: readonly Bedroom[];
  /** Bedrooms under repair, for a guest of the queue once it ends: nobody moves there. */
  afterRepair: readonly Bedroom[];
  /** Lodged guests who may move; none when moves are not allowed. */
  movable: readonly Bedroom[];
  moveCap: number;
};

export function placementSpace(hotel: Hotel, repairs: readonly RepairAction[], moveCap: number): PlacementSpace {
  const collected = Outcome.of(hotel, [...collectsOf(hotel), ...repairs]);
  const start = collected.reached;
  const freeBedrooms = start.freeBedrooms();
  const afterRepair = start.bedrooms.filter(bedroom => bedroom.awaitsGuestAfterRepair());
  const movesAreAllowed = moveCap !== 0 && freeBedrooms.length > 0;
  const movable = movesAreAllowed ? start.occupiedBedrooms().filter(bedroom => bedroom.guest!.canMoveAt(start.now)) : [];
  return { hotel, collected, freeBedrooms, afterRepair, movable, moveCap };
}

/** @spec collect.always */
export function collectsOf(hotel: Hotel): Action[] {
  return hotel.bedroomsWithForgottenItems().map(bedroom => new CollectAction(bedroom.id));
}

/** The hotel so far, the guests who may move out of their bedrooms: the searches put them back, there or elsewhere. */
export function withoutMovableGuests(space: PlacementSpace): Hotel {
  return space.movable.reduce((emptying, bedroom) => emptying.withBedroom(bedroom.withGuest(null).withStaff(false)), space.collected.reached);
}
