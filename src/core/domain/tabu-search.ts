import { SearchTime } from "./search-time.ts";
import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { withoutMovableGuests, type PlacementSpace } from "./placement-space.ts";
import { actionsReaching, type Settlement } from "./reaching.ts";
import { pick, seededRandom, type Random } from "./seeded-random.ts";
import { DRAWS_PER_STEP, tabuWalk, type Neighbourhood } from "./tabu-walk.ts";

/** How often a guest who leaves their bedroom for an empty one leaves it to someone from the queue. */
const QUEUE_TAKES_OVER_CHANCE = 0.5;
const SEED = 20261211;

/**
 * Local search over where every guest ends up, when the exact search gave
 * up: at each step, the best of a random handful of changes (a guest to
 * another bedroom, two guests swapping, a guest back to the queue), even a
 * worse one, the guests just changed being left alone for a while so the
 * search does not go round in circles. When it stops finding better plans,
 * it jumps from the best one by a few random changes. The draws come from a
 * fixed seed, shifted by the run: the same hotel gives the same plan, and
 * each run draws differently.
 *
 * @spec search.fallback
 * @spec search.deterministic
 * @spec move.cap
 * @spec repair.deferred-placement
 */
export function tabuSearch(space: PlacementSpace, seed: Outcome, time: SearchTime, run = 0): Outcome {
  const movers = new Movers(space);
  const hasNothingToTry = movers.ids.length === 0 || space.freeBedrooms.length + space.movable.length + space.afterRepair.length === 0;
  if (hasNothingToTry) return seed;
  const random = seededRandom(SEED + run);
  const neighbourhood = new PlacementNeighbourhood(space, movers, random);
  return tabuWalk(neighbourhood, neighbourhood.positionReachedBy(seed), seed, random, time);
}

/** A guest the search may place: waiting, or lodged and allowed to move. `moved`: the lodged guest once in another bedroom. */
type Mover = { guest: Guest; origin: Bedroom | null; moved: Guest | null };

/** Guests sent elsewhere at once, each to a bedroom or back to the queue: a swap moves two of them; a guest who moves may leave their bedroom to someone from the queue, or bring another one home to stay within the cap. */
type Change = ReadonlyMap<string, string | null>;

/** A layout, and what the hotel is worth with it, worked out from the layout before. */
type Position = { layout: Layout; outcome: Outcome };

class Movers {
  readonly ids: readonly string[];
  readonly #byId = new Map<string, Mover>();

  constructor(space: PlacementSpace) {
    const start = space.collected.reached;
    for (const guest of start.waitingGuests) this.#byId.set(guest.id, { guest, origin: null, moved: null });
    for (const bedroom of space.movable) {
      const guest = bedroom.guest!;
      this.#byId.set(guest.id, { guest, origin: bedroom, moved: guest.movedWith(start.research) });
    }
    this.ids = [...this.#byId.keys()];
  }

  of(guestId: string): Mover {
    return this.#byId.get(guestId)!;
  }

  isLodged(guestId: string): boolean {
    return this.of(guestId).origin !== null;
  }

  isAtHome(guestId: string, roomId: string | null): boolean {
    return this.isLodged(guestId) && this.of(guestId).origin!.id === roomId;
  }

  /** Lodged, and no longer in their bedroom: one move of the plan. */
  isAway(guestId: string, roomId: string | null): boolean {
    return this.isLodged(guestId) && !this.isAtHome(guestId, roomId);
  }

  movesIn(layout: Layout): number {
    return this.ids.filter(guestId => this.isAway(guestId, layout.roomOf(guestId))).length;
  }

  waitingIn(layout: Layout): string[] {
    return this.ids.filter(guestId => layout.roomOf(guestId) === null && !this.isLodged(guestId));
  }

  /** Away, and whose bedroom is still empty: they may go back to stay within the move cap. */
  ableToGoHomeIn(layout: Layout): string[] {
    return this.ids.filter(guestId => this.isAway(guestId, layout.roomOf(guestId)) && layout.occupantOf(this.of(guestId).origin!.id) === null);
  }
}

/** Where each guest is, and who is in each bedroom the search may fill. */
class Layout {
  readonly #roomOf: ReadonlyMap<string, string | null>;
  readonly #occupantOf: ReadonlyMap<string, string | null>;

  private constructor(roomOf: ReadonlyMap<string, string | null>, occupantOf: ReadonlyMap<string, string | null>) {
    this.#roomOf = roomOf;
    this.#occupantOf = occupantOf;
  }

  static withEveryoneOut(guestIds: readonly string[]): Layout {
    return new Layout(new Map(guestIds.map(guestId => [guestId, null])), new Map());
  }

  static reachedBy(outcome: Outcome, guestIds: readonly string[], roomIds: readonly string[]): Layout {
    const reached = outcome.reached;
    const occupantOf = new Map(roomIds.map(roomId => [roomId, reached.bedroom(roomId).guest?.id ?? null]));
    const roomOf = new Map<string, string | null>(guestIds.map(guestId => [guestId, null]));
    for (const [roomId, occupantId] of occupantOf) if (occupantId !== null && roomOf.has(occupantId)) roomOf.set(occupantId, roomId);
    return new Layout(roomOf, occupantOf);
  }

  roomOf(guestId: string): string | null {
    return this.#roomOf.get(guestId) ?? null;
  }

  occupantOf(roomId: string): string | null {
    return this.#occupantOf.get(roomId) ?? null;
  }

  /** The whole layout as one change, from everyone out. */
  get asChange(): Change {
    return this.#roomOf;
  }

  changedBy(change: Change): Layout {
    const roomOf = new Map(this.#roomOf);
    const occupantOf = new Map(this.#occupantOf);
    for (const guestId of change.keys()) {
      const left = roomOf.get(guestId);
      if (left && occupantOf.get(left) === guestId) occupantOf.set(left, null);
    }
    for (const [guestId, roomId] of change) {
      roomOf.set(guestId, roomId);
      if (roomId !== null) occupantOf.set(roomId, guestId);
    }
    return new Layout(roomOf, occupantOf);
  }
}

/** The layouts next to one another: a guest to another bedroom, two guests swapping, a guest back to the queue. */
class PlacementNeighbourhood implements Neighbourhood<Position, Change> {
  readonly #space: PlacementSpace;
  readonly #movers: Movers;
  readonly #random: Random;
  /** The hotel with the bedrooms of the guests who may move emptied: layouts are built on it. */
  readonly #emptied: Hotel;
  readonly #roomIds: readonly string[];
  /** Bedrooms under repair: open to the queue only. */
  readonly #queueOnly: ReadonlySet<string>;
  readonly #openRoomIds: readonly string[];

  constructor(space: PlacementSpace, movers: Movers, random: Random) {
    this.#space = space;
    this.#movers = movers;
    this.#random = random;
    this.#emptied = withoutMovableGuests(space);
    this.#roomIds = [...space.freeBedrooms, ...space.movable, ...space.afterRepair].map(bedroom => bedroom.id);
    this.#queueOnly = new Set(space.afterRepair.map(bedroom => bedroom.id));
    this.#openRoomIds = this.#roomIds.filter(roomId => !this.#queueOnly.has(roomId));
  }

  get drawnAmong(): number {
    return this.#movers.ids.length;
  }

  positionReachedBy(plan: Outcome): Position {
    return this.#positionAt(Layout.reachedBy(plan, this.#movers.ids, this.#roomIds));
  }

  outcomeAt(position: Position): Outcome {
    return position.outcome;
  }

  changesFrom(position: Position): Change[] {
    const drawn = Array.from({ length: DRAWS_PER_STEP }, () => pick(this.#random, this.#movers.ids));
    return drawn.flatMap(guestId => this.#targetsOf(guestId).flatMap(roomId => this.#changeFor(position.layout, guestId, roomId) ?? []));
  }

  touchedBy(change: Change): Iterable<string> {
    return change.keys();
  }

  /** The plan that reaches this layout, when moves can reach it and it beats the best one. */
  planBetterThan(best: Outcome, position: Position): Outcome | null {
    const plan = position.outcome.isBetterThan(best) ? this.#planFor(position.layout) : null;
    return plan?.isBetterThan(best) ? plan : null;
  }

  /** A random change allowed from this layout, or null when the draw led nowhere. */
  drawnChange(position: Position): Change | null {
    const guestId = pick(this.#random, this.#movers.ids);
    return this.#changeFor(position.layout, guestId, pick(this.#random, this.#targetsOf(guestId)));
  }

  /** Where the guest may go: a lodged one, to any bedroom not under repair; a waiting one, anywhere or back to the queue. */
  #targetsOf(guestId: string): readonly (string | null)[] {
    return this.#movers.isLodged(guestId) ? this.#openRoomIds : [...this.#roomIds, null];
  }

  /** The guest goes there; whoever is there takes their place. Null when that is not allowed. */
  #changeFor(layout: Layout, guestId: string, target: string | null): Change | null {
    const left = layout.roomOf(guestId);
    if (target === left) return null;
    const displaced = target === null ? null : layout.occupantOf(target);
    if (displaced !== null && this.#isClosedTo(displaced, left)) return null;
    const change = new Map<string, string | null>(displaced === null ? [[guestId, target]] : [[guestId, target], [displaced, left]]);
    const leavesHomeEmpty = displaced === null && this.#movers.isAtHome(guestId, left);
    if (leavesHomeEmpty && this.#random() < QUEUE_TAKES_OVER_CHANCE) {
      const queue = this.#movers.waitingIn(layout);
      if (queue.length > 0) change.set(pick(this.#random, queue), left);
    }
    return this.#keptWithinMoveCap(layout, change);
  }

  /** A lodged guest neither goes back to the queue nor into a bedroom under repair. */
  #isClosedTo(guestId: string, roomId: string | null): boolean {
    return this.#movers.isLodged(guestId) && (roomId === null || this.#queueOnly.has(roomId));
  }

  /** The change, with one more guest brought home when it takes too many moves; null when that is not enough. */
  #keptWithinMoveCap(layout: Layout, change: Map<string, string | null>): Change | null {
    // Only lodged guests can count as away. Extra moves to break cycles are checked by actionsReaching.
    if (this.#space.movable.length <= this.#space.moveCap) return change;
    const after = layout.changedBy(change);
    if (this.#movers.movesIn(after) <= this.#space.moveCap) return change;
    const homeward = this.#movers.ableToGoHomeIn(after).filter(guestId => !change.has(guestId));
    if (homeward.length === 0) return null;
    const goingHome = pick(this.#random, homeward);
    change.set(goingHome, this.#movers.of(goingHome).origin!.id);
    return this.#movers.movesIn(layout.changedBy(change)) <= this.#space.moveCap ? change : null;
  }

  #positionAt(layout: Layout): Position {
    const everyoneOut = Layout.withEveryoneOut(this.#movers.ids);
    return { layout, outcome: this.#reshaped(this.#space.collected.reshapedTo(this.#emptied), everyoneOut, layout, layout.asChange) };
  }

  changed(position: Position, change: Change): Position {
    const layout = position.layout.changedBy(change);
    return { layout, outcome: this.#reshaped(position.outcome, position.layout, layout, change) };
  }

  /** The outcome once the guests of the change are where it sends them: only their bedrooms, before and after, are worked out again. */
  #reshaped(outcome: Outcome, before: Layout, after: Layout, change: Change): Outcome {
    let next = outcome.reached;
    const roomIds = new Set<string>();
    for (const [guestId, entered] of change) {
      const left = before.roomOf(guestId);
      if (left) roomIds.add(left);
      if (entered) roomIds.add(entered);
      const { guest } = this.#movers.of(guestId);
      if (this.#movers.isLodged(guestId)) continue;
      if (!left && entered) next = next.withoutWaitingGuest(guest);
      if (left && !entered) next = next.withWaitingGuest(guest);
    }
    for (const roomId of roomIds) next = next.withBedroom(this.#bedroomWith(roomId, after.occupantOf(roomId)));
    return outcome.reshapedTo(next);
  }

  #bedroomWith(roomId: string, occupantId: string | null): Bedroom {
    const empty = this.#emptied.bedroom(roomId);
    if (occupantId === null) return empty;
    const { guest, origin, moved } = this.#movers.of(occupantId);
    if (!origin) return empty.withGuest(guest);
    if (origin.id === roomId) return origin;
    return empty.withGuestMovedFrom(origin, moved!);
  }

  /** The plan that reaches this layout, or null when it takes more moves than allowed. */
  #planFor(layout: Layout): Outcome | null {
    const settled: Settlement[] = this.#movers.ids.flatMap(guestId => {
      const bedroomId = layout.roomOf(guestId);
      const { guest, origin } = this.#movers.of(guestId);
      return bedroomId === null ? [] : [{ guest, origin, bedroomId }];
    });
    const actions = actionsReaching(settled, this.#space.freeBedrooms, this.#space.moveCap);
    return actions ? Outcome.of(this.#space.hotel, [...this.#space.collected.actions, ...actions]) : null;
  }
}
