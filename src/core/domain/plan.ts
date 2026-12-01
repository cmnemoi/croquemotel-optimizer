import type { HotelSnapshot } from "./hotel.ts";

export type Action = { kind: "collect"; bedroomId: string } | { kind: "assign"; guestId: string; bedroomId: string };

/**
 * The hotel as it will be once the actions are done, in order.
 *
 * @spec plan.ordered
 */
export function afterActions(hotel: HotelSnapshot, actions: readonly Action[]): HotelSnapshot {
  return actions.reduce(afterAction, hotel);
}

function afterAction(hotel: HotelSnapshot, action: Action): HotelSnapshot {
  if (action.kind === "collect") {
    return {
      ...hotel,
      bedrooms: hotel.bedrooms.map(bedroom => (bedroom.id === action.bedroomId ? { ...bedroom, forgottenItem: null } : bedroom)),
    };
  }
  const guest = hotel.waitingGuests.find(waiting => waiting.id === action.guestId);
  if (!guest) throw new Error(`Guest ${action.guestId} is not waiting`);
  return {
    ...hotel,
    waitingGuests: hotel.waitingGuests.filter(waiting => waiting !== guest),
    bedrooms: hotel.bedrooms.map(bedroom => (bedroom.id === action.bedroomId ? { ...bedroom, guest } : bedroom)),
  };
}

/** A stable text for an action list, used to break ties identically every time. */
export function describeActions(actions: readonly Action[]): string {
  return actions
    .map(action => (action.kind === "collect" ? `collect ${action.bedroomId}` : `assign ${action.guestId} ${action.bedroomId}`))
    .join(" ; ");
}
