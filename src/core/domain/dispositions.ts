import type { Bedroom } from "./bedroom.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { MoveAction, type Action } from "./plan.ts";
import type { Settlement } from "./reaching.ts";
import type { SearchOptions } from "./search.ts";

/** Where the guests may end up after the actions given first: the bedrooms open to them, and who may move. */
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

/** Few enough to try them all in a fraction of the budget. */
export const MAX_DISPOSITIONS = 50_000;

export function placementSpace(hotel: Hotel, first: readonly Action[], options: SearchOptions): PlacementSpace {
  const collected = Outcome.of(hotel, first);
  const start = collected.reached;
  const freeBedrooms = start.freeBedrooms();
  const afterRepair = start.bedrooms.filter(bedroom => bedroom.awaitsGuestAfterRepair());
  const movable = options.moveCap === 0 || freeBedrooms.length === 0 ? [] : start.occupiedBedrooms().filter(bedroom => bedroom.guest!.canMoveAt(start.now));
  return { hotel, collected, freeBedrooms, afterRepair, movable, moveCap: options.moveCap };
}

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
export function forEachDisposition(space: PlacementSpace, isOutOfTime: () => boolean, visit: (partial: Outcome, settled: readonly Settlement[]) => void): boolean {
  const { collected, freeBedrooms, afterRepair, movable, moveCap } = space;
  const start = collected.reached;
  const emptied = movable.reduce((emptying, bedroom) => emptying.withBedroom(bedroom.withGuest(null).withStaff(false)), start);
  const origins = new Map(movable.map(bedroom => [bedroom.guest!.id, bedroom]));
  const guests = [...start.waitingGuests, ...movable.map(bedroom => bedroom.guest!)];
  const bedrooms = [...freeBedrooms, ...movable, ...afterRepair].map(bedroom => emptied.bedroom(bedroom.id));

  let finished = true;
  const settle = (partial: Outcome, settlement: Settlement): Outcome => {
    const { guest, origin, bedroomId } = settlement;
    const reached = partial.reached;
    if (origin?.id === bedroomId) return partial.reshapedTo(reached.withBedroom(origin));
    const settled = new MoveAction({ guest: guest.id, bedroom: bedroomId });
    if (origin) return partial.reshapedTo(reached.withBedroom(reached.bedroom(bedroomId).withGuest(settled.movedGuest(guest, reached)).withStaff(origin.hasStaff)));
    return partial.reshapedTo(reached.withoutWaitingGuest(guest).withBedroom(reached.bedroom(bedroomId).withGuest(guest)));
  };
  const explore = (index: number, partial: Outcome, settled: Settlement[], used: ReadonlySet<string>, moves: number): void => {
    if (!finished) return;
    if (isOutOfTime()) {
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
      explore(index + 1, settle(partial, settlement), [...settled, settlement], new Set([...used, bedroom.id]), moves + (isMove ? 1 : 0));
    }
  };
  explore(0, collected.reshapedTo(emptied), [], new Set(), 0);
  return finished;
}
