import { SearchTime } from "./search-time.ts";
import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import type { Outcome } from "./objective.ts";
import { withoutMovableGuests, type PlacementSpace } from "./placement-space.ts";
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
  const initial = space.collected.reshapedTo(withoutMovableGuests(space));
  return new DispositionsWalk(space, time, initial, (outcome, settlement) =>
    outcome.reshapedTo(withSettled(outcome.reached, settlement)), visit).reachesTheEnd();
}

/** The independent proof prices stays only after equipment is chosen. */
export function forEachLayout(space: PlacementSpace, time: SearchTime, visit: (hotel: Hotel, settled: readonly Settlement[]) => void): boolean {
  return new DispositionsWalk(space, time, withoutMovableGuests(space), withSettled, visit).reachesTheEnd();
}

/** The guests settled so far, one after the other, and the hotel that gives. */
type PartialDisposition<State> = { state: State; settled: readonly Settlement[]; takenBedrooms: ReadonlySet<string>; moves: number };

class DispositionsWalk<State> {
  readonly #space: PlacementSpace;
  readonly #time: SearchTime;
  readonly #visit: (partial: State, settled: readonly Settlement[]) => void;
  readonly #guests: readonly Guest[];
  readonly #originOf: ReadonlyMap<string, Bedroom>;
  /** The bedrooms the guests may end up in, as they are once the guests who may move are out. */
  readonly #bedrooms: readonly Bedroom[];
  readonly #everyoneOut: State;
  readonly #settle: (state: State, settlement: Settlement) => State;
  #isOutOfTime = false;

  constructor(
    space: PlacementSpace,
    time: SearchTime,
    initial: State,
    settle: (state: State, settlement: Settlement) => State,
    visit: (partial: State, settled: readonly Settlement[]) => void,
  ) {
    const { collected, freeBedrooms, afterRepair, movable } = space;

    this.#space = space;
    this.#time = time;
    this.#visit = visit;
    this.#guests = [...collected.reached.waitingGuests, ...movable.map(bedroom => bedroom.guest!)];
    this.#originOf = new Map(movable.map(bedroom => [bedroom.guest!.id, bedroom]));
    this.#bedrooms = [...freeBedrooms, ...movable, ...afterRepair];
    this.#everyoneOut = initial;
    this.#settle = settle;
  }

  reachesTheEnd(): boolean {
    this.#settleFrom(0, { state: this.#everyoneOut, settled: [], takenBedrooms: new Set(), moves: 0 });
    return !this.#isOutOfTime;
  }

  /** Settles the guests from this one on, in every way; a waiting guest may also stay in the queue. */
  #settleFrom(index: number, partial: PartialDisposition<State>): void {
    if (this.#isOutOfTime) return;
    if (this.#time.isOver()) {
      this.#isOutOfTime = true;
      return;
    }
    const guest = this.#guests[index];
    if (guest === undefined) return this.#visit(partial.state, partial.settled);
    const origin = this.#originOf.get(guest.id) ?? null;
    if (!origin) this.#settleFrom(index + 1, partial);
    for (const bedroom of this.#bedrooms) {
      const isOpenToThem = !partial.takenBedrooms.has(bedroom.id) && !(origin && bedroom.isUnderRepair());
      if (!isOpenToThem) continue;
      const isMove = origin !== null && bedroom.id !== origin.id;
      if (isMove && partial.moves >= this.#space.moveCap) continue;
      const settlement = { guest, origin, bedroomId: bedroom.id };
      this.#settleFrom(index + 1, {
        state: this.#settle(partial.state, settlement),
        settled: [...partial.settled, settlement],
        takenBedrooms: new Set([...partial.takenBedrooms, bedroom.id]),
        moves: partial.moves + (isMove ? 1 : 0),
      });
    }
  }
}

/** The outcome once this guest is settled: back in their bedroom, moved to another, or come in from the queue. */
function withSettled(reached: Hotel, settlement: Settlement): Hotel {
  const { guest, origin, bedroomId } = settlement;
  if (origin?.id === bedroomId) return reached.withBedroom(origin);
  const bedroom = reached.bedroom(bedroomId);
  if (origin) return reached.withBedroom(bedroom.withGuestMovedFrom(origin, guest.movedWith(reached.research)));
  return reached.withoutWaitingGuest(guest).withBedroom(bedroom.withGuest(guest));
}
