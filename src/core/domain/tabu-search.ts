import { SearchTime } from "./search-time.ts";
import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { withoutMovableGuests, type PlacementSpace } from "./placement-space.ts";
import { MoveAction } from "./plan.ts";
import { actionsReaching, type Settlement } from "./reaching.ts";
import { seededRandom, type Random } from "./seeded-random.ts";

/** Guests drawn at each step, each tried in every bedroom: enough to find a good change, few enough for a hotel of 150 bedrooms. */
const GUESTS_PER_STEP = 2;
/** Steps without a better plan before the search jumps elsewhere: at least this many, or enough to draw each guest twice. */
const PATIENCE = 12;
const DRAWS_PER_GUEST = 2;
/** Jumps without a better plan before the search stops. */
const ROUNDS = 6;
/** Steps the guests just changed are left alone: this many, or up to a few more. */
const SHORTEST_TENURE = 3;
const TENURE_SPREAD = 5;
/** Random changes in one jump: this many, or up to a few more. */
const FEWEST_JUMP_CHANGES = 2;
const JUMP_CHANGES_SPREAD = 3;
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
  return new TabuSearch(space, movers, seededRandom(SEED + run)).betterThan(seed, time);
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
      this.#byId.set(guest.id, { guest, origin: bedroom, moved: new MoveAction({ guest: guest.id, bedroom: "" }).movedGuest(guest, start) });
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

/** The guests changed lately, left alone for a while so the search does not go round in circles. */
class TabuList {
  readonly #untilStep = new Map<string, number>();

  forbid(guestIds: Iterable<string>, untilStep: number): void {
    for (const guestId of guestIds) this.#untilStep.set(guestId, untilStep);
  }

  forbids(change: Change, step: number): boolean {
    return [...change.keys()].some(guestId => (this.#untilStep.get(guestId) ?? 0) > step);
  }

  clear(): void {
    this.#untilStep.clear();
  }
}

class TabuSearch {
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

  betterThan(seed: Outcome, time: SearchTime): Outcome {
    const patience = Math.max(PATIENCE, Math.ceil((this.#movers.ids.length * DRAWS_PER_GUEST) / GUESTS_PER_STEP));
    const tabu = new TabuList();
    let best = { plan: seed, layout: Layout.reachedBy(seed, this.#movers.ids, this.#roomIds) };
    let current = this.#positionAt(best.layout);
    let stale = 0;
    let rounds = 0;
    for (let step = 1; rounds < ROUNDS && !time.isOver(); step++) {
      const chosen = this.#bestStepFrom(current, best.plan, tabu, step);
      if (chosen) {
        current = chosen.position;
        tabu.forbid(chosen.change.keys(), step + this.#atLeast(SHORTEST_TENURE, TENURE_SPREAD));
        const plan = current.outcome.isBetterThan(best.plan) ? this.#planFor(current.layout) : null;
        if (plan?.isBetterThan(best.plan)) {
          best = { plan, layout: current.layout };
          stale = 0;
          rounds = 0;
          continue;
        }
      }
      if (++stale < patience) continue;
      stale = 0;
      rounds++;
      current = this.#jumpedFrom(best.layout);
      tabu.clear();
    }
    return best.plan;
  }

  /** The best change for a few guests drawn at random, even a worse one; a tabu one only when it beats the best plan. */
  #bestStepFrom(current: Position, best: Outcome, tabu: TabuList, step: number): { change: Change; position: Position } | null {
    const drawn = Array.from({ length: GUESTS_PER_STEP }, () => this.#pick(this.#movers.ids));
    const changes = drawn.flatMap(guestId => this.#targetsOf(guestId).flatMap(roomId => this.#changeFor(current.layout, guestId, roomId) ?? []));
    let chosen: { change: Change; position: Position } | null = null;
    for (const change of changes) {
      const position = this.#changed(current, change);
      if (tabu.forbids(change, step) && !position.outcome.value.isGreaterThan(best.value)) continue;
      if (!chosen || position.outcome.isBetterThan(chosen.position.outcome)) chosen = { change, position };
    }
    return chosen;
  }

  #jumpedFrom(layout: Layout): Position {
    let jumped = this.#positionAt(layout);
    for (let changes = this.#atLeast(FEWEST_JUMP_CHANGES, JUMP_CHANGES_SPREAD); changes > 0; changes--) {
      const change = this.#drawnChange(jumped.layout);
      if (change) jumped = this.#changed(jumped, change);
    }
    return jumped;
  }

  /** A random change allowed from this layout, or null when the draw led nowhere. */
  #drawnChange(layout: Layout): Change | null {
    const guestId = this.#pick(this.#movers.ids);
    return this.#changeFor(layout, guestId, this.#pick(this.#targetsOf(guestId)));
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
      if (queue.length > 0) change.set(this.#pick(queue), left);
    }
    return this.#keptWithinMoveCap(layout, change);
  }

  /** A lodged guest neither goes back to the queue nor into a bedroom under repair. */
  #isClosedTo(guestId: string, roomId: string | null): boolean {
    return this.#movers.isLodged(guestId) && (roomId === null || this.#queueOnly.has(roomId));
  }

  /** The change, with one more guest brought home when it takes too many moves; null when that is not enough. */
  #keptWithinMoveCap(layout: Layout, change: Map<string, string | null>): Change | null {
    const after = layout.changedBy(change);
    if (this.#movers.movesIn(after) <= this.#space.moveCap) return change;
    const homeward = this.#movers.ableToGoHomeIn(after).filter(guestId => !change.has(guestId));
    if (homeward.length === 0) return null;
    const goingHome = this.#pick(homeward);
    change.set(goingHome, this.#movers.of(goingHome).origin!.id);
    return this.#movers.movesIn(layout.changedBy(change)) <= this.#space.moveCap ? change : null;
  }

  #positionAt(layout: Layout): Position {
    const everyoneOut = Layout.withEveryoneOut(this.#movers.ids);
    return { layout, outcome: this.#reshaped(this.#space.collected.reshapedTo(this.#emptied), everyoneOut, layout, layout.asChange) };
  }

  #changed(position: Position, change: Change): Position {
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
    return empty.withGuest(moved!).withStaff(origin.hasStaff);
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

  #pick<Choice>(choices: readonly Choice[]): Choice {
    return choices[Math.floor(this.#random() * choices.length)]!;
  }

  #atLeast(fewest: number, spread: number): number {
    return fewest + Math.floor(this.#random() * spread);
  }
}
