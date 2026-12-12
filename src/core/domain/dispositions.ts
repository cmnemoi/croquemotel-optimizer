import { SearchTime } from "./search-time.ts";
import type { Outcome } from "./objective.ts";
import { withoutMovableGuests, type PlacementSpace } from "./placement-space.ts";
import { MoveAction } from "./plan.ts";
import type { Settlement } from "./reaching.ts";

/** Few enough to try them all in a fraction of the budget. */
export const MAX_DISPOSITIONS = 50_000;

/**
 * How many ways the guests can end up: some of the waiting guests in the
 * free bedrooms, and each lodged guest who may move in their own or another.
 *
 * @spec search.exact-first
 */
export function dispositionsOf(waiting: number, free: number, movable: number): number {
  let total = 0;
  for (let placed = 0; placed <= Math.min(waiting, free); placed++) {
    total += combinations(waiting, placed) * arrangements(free + movable, movable + placed);
  }
  return total;
}

export function dispositionsIn(space: PlacementSpace): number {
  const bedroomsForTheQueue = space.freeBedrooms.length + space.afterRepair.length;
  return dispositionsOf(space.collected.reached.waitingGuests.length, bedroomsForTheQueue, space.movable.length);
}

function combinations(among: number, chosen: number): number {
  let total = 1;
  for (let index = 0; index < chosen; index++) total = (total * (among - index)) / (index + 1);
  return total;
}

function arrangements(among: number, chosen: number): number {
  let total = 1;
  for (let index = 0; index < chosen; index++) total *= among - index;
  return total;
}

/**
 * Visits where every guest may end up: each waiting guest in a free bedroom
 * or still waiting; each lodged guest who may move in their own bedroom or
 * in another. Each disposition comes with the hotel it leads to, worked out
 * from its parent's: only the bedrooms around the guest just settled are
 * worked out again. Whether moves can reach it is left to the visitor.
 * False when out of time before the end.
 *
 * @spec search.exact-first
 * @spec move.cap
 * @spec repair.deferred-placement
 */
export function forEachDisposition(space: PlacementSpace, time: SearchTime, visit: (partial: Outcome, settled: readonly Settlement[]) => void): boolean {
  const { collected, freeBedrooms, afterRepair, movable, moveCap } = space;
  const emptied = withoutMovableGuests(space);
  const origins = new Map(movable.map(bedroom => [bedroom.guest!.id, bedroom]));
  const guests = [...collected.reached.waitingGuests, ...movable.map(bedroom => bedroom.guest!)];
  const bedrooms = [...freeBedrooms, ...movable, ...afterRepair].map(bedroom => emptied.bedroom(bedroom.id));

  let finished = true;
  const explore = (index: number, partial: Outcome, settled: Settlement[], used: ReadonlySet<string>, moves: number): void => {
    if (!finished) return;
    if (time.isOver()) {
      finished = false;
      return;
    }
    if (index === guests.length) return visit(partial, settled);
    const guest = guests[index]!;
    const origin = origins.get(guest.id) ?? null;
    if (!origin) explore(index + 1, partial, settled, used, moves);
    for (const bedroom of bedrooms.filter(free => !used.has(free.id) && !(origin && free.isUnderRepair()))) {
      const isMove = origin !== null && bedroom.id !== origin.id;
      if (isMove && moves >= moveCap) continue;
      const settlement = { guest, origin, bedroomId: bedroom.id };
      explore(index + 1, withSettled(partial, settlement), [...settled, settlement], new Set([...used, bedroom.id]), moves + (isMove ? 1 : 0));
    }
  };
  explore(0, collected.reshapedTo(emptied), [], new Set(), 0);
  return finished;
}

/** The outcome once this guest is settled: back in their bedroom, moved to another, or come in from the queue. */
function withSettled(partial: Outcome, settlement: Settlement): Outcome {
  const { guest, origin, bedroomId } = settlement;
  const reached = partial.reached;
  if (origin?.id === bedroomId) return partial.reshapedTo(reached.withBedroom(origin));
  const bedroom = reached.bedroom(bedroomId);
  if (origin) {
    const moved = new MoveAction({ guest: guest.id, bedroom: bedroomId }).movedGuest(guest, reached);
    return partial.reshapedTo(reached.withBedroom(bedroom.withGuest(moved).withStaff(origin.hasStaff)));
  }
  return partial.reshapedTo(reached.withoutWaitingGuest(guest).withBedroom(bedroom.withGuest(guest)));
}
