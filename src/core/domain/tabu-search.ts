import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { MoveAction } from "./plan.ts";
import { actionsReaching, type Settlement } from "./reaching.ts";

/** Guests drawn at each step, each tried in every bedroom: enough to find a good change, few enough for a hotel of 150 bedrooms. */
const GUESTS_PER_STEP = 2;
/** Steps without a better plan before the search jumps elsewhere: at least this many, or enough to draw each guest twice. */
const PATIENCE = 12;
const DRAWS_PER_GUEST = 2;
/** Jumps without a better plan before the search stops. */
const ROUNDS = 6;
const SEED = 20261211;

/** A guest the search may place: waiting, or lodged and allowed to move. */
type Mover = { guest: Guest; origin: Bedroom | null; moved: Guest | null };

/** Where each guest is, and who is in each bedroom the search may fill. */
type Layout = { roomOf: ReadonlyMap<string, string | null>; occupantOf: ReadonlyMap<string, string | null> };

/** Guests sent elsewhere at once: a swap moves two of them; a guest who moves may leave their bedroom to someone from the queue, or bring another one home to stay within the cap. */
type Change = ReadonlyMap<string, string | null>;

export type TabuSearch = {
  hotel: Hotel;
  collected: Outcome;
  freeBedrooms: readonly Bedroom[];
  /** Bedrooms under repair, for a guest of the queue once it ends: nobody moves there. */
  afterRepair: readonly Bedroom[];
  /** Lodged guests who may move; none when moves are not allowed. */
  movable: readonly Bedroom[];
  moveCap: number;
  /** The plan to start from and to beat. */
  seed: Outcome;
};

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
export function tabuSearch(search: TabuSearch, isOutOfTime: () => boolean, run = 0): Outcome {
  const { hotel, collected, freeBedrooms, afterRepair, movable, moveCap, seed } = search;
  const random = seededRandom(SEED + run);
  const start = collected.reached;
  const emptied = movable.reduce((emptying, bedroom) => emptying.withBedroom(bedroom.withGuest(null).withStaff(false)), start);
  const movers = new Map<string, Mover>();
  for (const guest of start.waitingGuests) movers.set(guest.id, { guest, origin: null, moved: null });
  for (const bedroom of movable) {
    const guest = bedroom.guest!;
    movers.set(guest.id, { guest, origin: bedroom, moved: new MoveAction({ guest: guest.id, bedroom: "" }).movedGuest(guest, start) });
  }
  const moverIds = [...movers.keys()];
  const roomIds = [...freeBedrooms, ...movable, ...afterRepair].map(bedroom => bedroom.id);
  const queueOnly = new Set(afterRepair.map(bedroom => bedroom.id));
  const openRoomIds = roomIds.filter(roomId => !queueOnly.has(roomId));
  if (moverIds.length === 0 || roomIds.length === 0) return seed;
  const patience = Math.max(PATIENCE, Math.ceil((moverIds.length * DRAWS_PER_GUEST) / GUESTS_PER_STEP));

  const bedroomFor = (roomId: string, occupantId: string | null): Bedroom => {
    const empty = emptied.bedroom(roomId);
    if (occupantId === null) return empty;
    const { guest, origin, moved } = movers.get(occupantId)!;
    if (!origin) return empty.withGuest(guest);
    if (origin.id === roomId) return origin;
    return empty.withGuest(moved!).withStaff(origin.hasStaff);
  };
  const movesIn = (layout: Layout) => moverIds.filter(id => isAway(movers.get(id)!, layout.roomOf.get(id)!)).length;

  const layoutOf = (outcome: Outcome): Layout => {
    const reached = outcome.reached;
    const occupantOf = new Map(roomIds.map(roomId => [roomId, reached.bedroom(roomId).guest?.id ?? null]));
    const roomOf = new Map<string, string | null>(moverIds.map(id => [id, null]));
    for (const [roomId, occupantId] of occupantOf) if (occupantId !== null && roomOf.has(occupantId)) roomOf.set(occupantId, roomId);
    return { roomOf, occupantOf };
  };
  const changed = (layout: Layout, change: Change): Layout => {
    const roomOf = new Map(layout.roomOf);
    const occupantOf = new Map(layout.occupantOf);
    for (const id of change.keys()) {
      const from = roomOf.get(id);
      if (from && occupantOf.get(from) === id) occupantOf.set(from, null);
    }
    for (const [id, to] of change) {
      roomOf.set(id, to);
      if (to !== null) occupantOf.set(to, id);
    }
    return { roomOf, occupantOf };
  };
  const reshaped = (outcome: Outcome, before: Layout, after: Layout, change: Change): Outcome => {
    let next = outcome.reached;
    const rooms = new Set<string>();
    for (const [id, to] of change) {
      const from = before.roomOf.get(id);
      if (from) rooms.add(from);
      if (to) rooms.add(to);
      const { guest, origin } = movers.get(id)!;
      if (origin) continue;
      if (!from && to) next = next.withoutWaitingGuest(guest);
      if (from && !to) next = next.withWaitingGuest(guest);
    }
    for (const roomId of rooms) next = next.withBedroom(bedroomFor(roomId, after.occupantOf.get(roomId) ?? null));
    return outcome.reshapedTo(next);
  };
  /** A random change allowed from this layout, or null when the draw led nowhere. */
  const targetsOf = (id: string): (string | null)[] => (movers.get(id)!.origin ? openRoomIds : [...roomIds, null]);
  const drawChange = (layout: Layout): Change | null => {
    const id = moverIds[Math.floor(random() * moverIds.length)]!;
    const targets = targetsOf(id);
    return changeFor(layout, id, targets[Math.floor(random() * targets.length)]!);
  };
  /** The guest goes there; whoever is there takes their place. */
  const changeFor = (layout: Layout, id: string, to: string | null): Change | null => {
    const mover = movers.get(id)!;
    const from = layout.roomOf.get(id)!;
    if (to === from) return null;
    const other = to === null ? null : layout.occupantOf.get(to)!;
    if (other !== null && from === null && movers.get(other)!.origin) return null;
    if (other !== null && from !== null && queueOnly.has(from) && movers.get(other)!.origin) return null;
    const change = other === null ? new Map([[id, to]]) : new Map([[id, to], [other, from]]);
    if (other === null && from !== null && from === mover.origin?.id && random() < 0.5) {
      const queue = moverIds.filter(waitingId => layout.roomOf.get(waitingId) === null && !movers.get(waitingId)!.origin);
      if (queue.length > 0) change.set(queue[Math.floor(random() * queue.length)]!, from);
    }
    if (movesIn(changed(layout, change)) <= moveCap) return change;
    const after = changed(layout, change);
    const homeward = moverIds.filter(awayId => !change.has(awayId) && isAway(movers.get(awayId)!, after.roomOf.get(awayId)!) && after.occupantOf.get(movers.get(awayId)!.origin!.id) === null);
    if (homeward.length === 0) return null;
    const goingHome = homeward[Math.floor(random() * homeward.length)]!;
    change.set(goingHome, movers.get(goingHome)!.origin!.id);
    return movesIn(changed(layout, change)) <= moveCap ? change : null;
  };
  const planFor = (layout: Layout): Outcome | null => {
    const settled: Settlement[] = [];
    for (const [id, roomId] of layout.roomOf) {
      const { guest, origin } = movers.get(id)!;
      if (roomId !== null) settled.push({ guest, origin, bedroomId: roomId });
    }
    const actions = actionsReaching(settled, freeBedrooms, moveCap);
    return actions ? Outcome.of(hotel, [...collected.actions, ...actions]) : null;
  };

  let best = seed;
  let bestLayout = layoutOf(seed);
  let layout = bestLayout;
  let current = collected.reshapedTo(emptied);
  current = reshaped(current, { roomOf: new Map(moverIds.map(id => [id, null])), occupantOf: new Map() }, layout, layout.roomOf);
  const tabuUntil = new Map<string, number>();
  let step = 0;
  let stale = 0;
  let rounds = 0;
  while (rounds < ROUNDS && !isOutOfTime()) {
    step++;
    let chosen: { change: Change; outcome: Outcome } | null = null;
    const changes = Array.from({ length: GUESTS_PER_STEP }, () => moverIds[Math.floor(random() * moverIds.length)]!).flatMap(id =>
      targetsOf(id).flatMap(to => changeFor(layout, id, to) ?? []),
    );
    for (const change of changes) {
      const outcome = reshaped(current, layout, changed(layout, change), change);
      const isTabu = [...change.keys()].some(id => (tabuUntil.get(id) ?? 0) > step);
      if (isTabu && !outcome.value.isGreaterThan(best.value)) continue;
      if (!chosen || outcome.isBetterThan(chosen.outcome)) chosen = { change, outcome };
    }
    if (chosen) {
      layout = changed(layout, chosen.change);
      current = chosen.outcome;
      const tenure = 3 + Math.floor(random() * 5);
      for (const id of chosen.change.keys()) tabuUntil.set(id, step + tenure);
      const plan = current.isBetterThan(best) ? planFor(layout) : null;
      if (plan?.isBetterThan(best)) {
        best = plan;
        bestLayout = layout;
        stale = 0;
        rounds = 0;
        continue;
      }
    }
    if (++stale < patience) continue;
    stale = 0;
    rounds++;
    let jumped = bestLayout;
    let outcome = collected.reshapedTo(emptied);
    outcome = reshaped(outcome, { roomOf: new Map(moverIds.map(id => [id, null])), occupantOf: new Map() }, jumped, jumped.roomOf);
    for (let jumps = 2 + Math.floor(random() * 3); jumps > 0; jumps--) {
      const change = drawChange(jumped);
      if (!change) continue;
      const next = changed(jumped, change);
      outcome = reshaped(outcome, jumped, next, change);
      jumped = next;
    }
    layout = jumped;
    current = outcome;
    tabuUntil.clear();
  }
  return best;
}

function isAway(mover: Mover, roomId: string | null): boolean {
  return mover.origin !== null && mover.origin.id !== roomId;
}

/** Mulberry32: small, fast, and the same draws from the same seed. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
