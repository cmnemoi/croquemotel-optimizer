import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { AssignAction, CollectAction, MoveAction, RepairAction, type Action } from "./plan.ts";
import { mayRepair } from "./repair.ts";
import { withInstallations } from "./installation.ts";
import { actionsReaching, type Settlement } from "./reaching.ts";
import { withStaffWork } from "./staff-work.ts";
import { tabuSearch } from "./tabu-search.ts";

/** `move.cap`: the default ceiling on moves in one plan. */
export const DEFAULT_MOVE_CAP = 10;

/** Proven: every disposition was tried, with nothing to install and no staff to send; otherwise the best plan found. */
export type Optimality = "proven" | "best-found";

export type SearchResult = { best: Outcome; optimality: Optimality };

/**
 * `moveCap`: the most moves in one plan. `maxDispositions`: up to how many
 * dispositions the search tries them all; 0 leaves the tabu search alone.
 */
export type SearchOptions = { moveCap: number; maxDispositions?: number };

/** Tabu searches from the greedy plan, each with its own draws: one may miss what another finds. */
const TABU_RUNS = 4;

/** The share of the search's time the placements may take when there is something to install: the installations get the rest. */
const PLACEMENT_SHARE = 0.85;

/** Whether this share of the search's time is spent; all of it when no share is named. */
export type HasSpent = (share?: number) => boolean;

/** Few enough to try them all in a fraction of the budget. */
export const MAX_DISPOSITIONS = 50_000;

/**
 * A greedy plan, bettered by tabu searches; then, for a small hotel, every
 * disposition, which proves the plan or finds better. The placements take
 * part of the time; the installations, the rest.
 *
 * @spec search.exact-first
 * @spec search.fallback
 * @spec search.deterministic
 * @spec search.equipment-not-guaranteed
 * @spec search.budget
 * @spec attend.best-expected
 * @spec repair.idle-staff
 * @spec repair.value
 * @spec repair.deferred-placement
 * @spec objective.never-worse
 * @spec collect.always
 * @spec assign.from-queue
 * @spec assign.unplaced-worth-nothing
 */
export function searchBestPlan(hotel: Hotel, hasSpent: HasSpent, options: SearchOptions = { moveCap: DEFAULT_MOVE_CAP }): SearchResult {
  const collects: Action[] = hotel.bedroomsWithForgottenItems().map(bedroom => new CollectAction(bedroom.id));
  const start = hotel.after(collects);
  const placementShare = start.inventory.isEmpty() ? 1 : PLACEMENT_SHARE;
  const variants = repairVariants(start);
  const finish = (placed: Outcome) => withStaffWork(withInstallations(hotel, placed, () => hasSpent()));
  if (variants.length === 0) {
    const placed = placementsFrom(hotel, collects, () => hasSpent(placementShare), options);
    const mayBeProven = start.inventory.isEmpty() && start.idleStaff === 0;
    return { best: finish(placed.best), optimality: placed.finished && mayBeProven ? "proven" : "best-found" };
  }
  const asItIs = placementsFrom(hotel, collects, () => hasSpent(placementShare * REPAIRLESS_SHARE), options).best;
  let repaired: Outcome | null = null;
  variants.forEach((repairs, index) => {
    const deadline = placementShare * (REPAIRLESS_SHARE + ((1 - REPAIRLESS_SHARE) * (index + 1)) / variants.length);
    const placed = withoutIdleRepairs(hotel, placementsFrom(hotel, [...collects, ...repairs], () => hasSpent(deadline), options).best);
    if (!repaired || placed.isBetterThan(repaired)) repaired = placed;
  });
  const candidates = [finish(asItIs), finish(repaired!)];
  return { best: candidates[1]!.isBetterThan(candidates[0]!) ? candidates[1]! : candidates[0]!, optimality: "best-found" };
}

/** With bedrooms to repair, the share of the placements' time spent without repairing any. */
const REPAIRLESS_SHARE = 0.5;

/** The most bedrooms tried one by one for a repair, the most damaged first. */
const MAX_SINGLE_REPAIRS = 6;

/**
 * The repairs the placements are searched after: each bedroom a staff
 * member could repair now, on its own, the most damaged first; and with
 * several staff members, the most damaged together. None when nobody waits
 * for a bedroom.
 *
 * @spec repair.value
 * @spec repair.idle-staff
 */
function repairVariants(start: Hotel): RepairAction[][] {
  if (start.waitingGuests.length === 0) return [];
  const repairs = start.bedrooms
    .filter(bedroom => mayRepair(bedroom, start))
    .sort((first, second) => second.damage.points - first.damage.points || (first.id < second.id ? -1 : 1))
    .map(bedroom => new RepairAction({ bedroom: bedroom.id, points: bedroom.damage.points }));
  const singles = repairs.slice(0, MAX_SINGLE_REPAIRS).map(repair => [repair]);
  const together = repairs.slice(0, start.idleStaff);
  return together.length >= 2 ? [...singles, together] : singles;
}

/** The plan without the repairs of bedrooms nobody comes in: they only cost. */
function withoutIdleRepairs(hotel: Hotel, outcome: Outcome): Outcome {
  const filled = new Set(outcome.actions.flatMap(action => (action instanceof AssignAction ? [action.bedroomId] : [])));
  const kept = outcome.actions.filter(action => !(action instanceof RepairAction) || filled.has(action.bedroomId));
  return kept.length === outcome.actions.length ? outcome : Outcome.of(hotel, kept);
}

/**
 * The best placements after the actions given first: a greedy plan,
 * bettered by tabu searches; then, for a small hotel, every disposition,
 * which proves the plan or finds better.
 */
function placementsFrom(hotel: Hotel, first: readonly Action[], isOutOfTime: () => boolean, options: SearchOptions): { best: Outcome; finished: boolean } {
  const start = hotel.after(first);
  const freeBedrooms = start.freeBedrooms();
  const afterRepair = start.bedrooms.filter(bedroom => bedroom.awaitsGuestAfterRepair());
  const collected = Outcome.of(hotel, first);
  const greedy = greedyPlacements(start, [...start.waitingGuests], [...freeBedrooms, ...afterRepair]).reduce((outcome, placement) => outcome.then(placement), collected);
  const seed = greedy.isBetterThan(collected) ? greedy : collected;
  const movable = options.moveCap === 0 || freeBedrooms.length === 0 ? [] : start.occupiedBedrooms().filter(bedroom => bedroom.guest!.canMoveAt(start.now));
  const search = { hotel, collected, freeBedrooms, afterRepair, movable, moveCap: options.moveCap, seed };

  let best = seed;
  for (let run = 0; run < TABU_RUNS && !isOutOfTime(); run++) {
    const found = tabuSearch(search, isOutOfTime, run);
    if (found.isBetterThan(best)) best = found;
  }
  if (dispositionsOf(start.waitingGuests.length, freeBedrooms.length + afterRepair.length, movable.length) <= (options.maxDispositions ?? MAX_DISPOSITIONS)) {
    const tried = everyDisposition({ ...search, seed: best }, isOutOfTime);
    if (tried.finished) return { best: tried.best, finished: true };
  }
  return { best, finished: false };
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
 * Tries where every guest ends up: each waiting guest in a free bedroom or
 * still waiting; each lodged guest who may move in their own bedroom or in
 * another. A disposition becomes a plan only if moves can reach it, one free
 * bedroom at a time, within the cap.
 *
 * @spec search.exact-first
 * @spec move.not-last-day
 * @spec move.free-destination
 * @spec move.worth-for-neighbors
 * @spec move.cap
 */
function everyDisposition(
  search: { hotel: Hotel; collected: Outcome; freeBedrooms: readonly Bedroom[]; afterRepair: readonly Bedroom[]; movable: readonly Bedroom[]; moveCap: number; seed: Outcome },
  isOutOfTime: () => boolean,
): { best: Outcome; finished: boolean } {
  const { hotel, collected, freeBedrooms, afterRepair, movable, moveCap } = search;
  const start = collected.reached;
  const emptied = movable.reduce((emptying, bedroom) => emptying.withBedroom(bedroom.withGuest(null).withStaff(false)), start);
  const origins = new Map(movable.map(bedroom => [bedroom.guest!.id, bedroom]));
  const guests = [...start.waitingGuests, ...movable.map(bedroom => bedroom.guest!)];
  const bedrooms = [...freeBedrooms, ...movable, ...afterRepair].map(bedroom => emptied.bedroom(bedroom.id));
  const collects = collected.actions;

  let best = search.seed;
  let finished = true;
  /** Each disposition extends its parent's outcome: only the bedrooms around the guest just settled are worked out again. */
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
    if (index === guests.length) {
      if (best.value.isGreaterThan(partial.value)) return;
      const actions = actionsReaching(settled, freeBedrooms, moveCap);
      if (!actions) return;
      const candidate = Outcome.of(hotel, [...collects, ...actions]);
      if (candidate.isBetterThan(best)) best = candidate;
      return;
    }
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
  return { best, finished };
}

/** Each guest in turn takes the bedroom that helps the hotel most, or stays waiting. */
function greedyPlacements(start: Hotel, guests: Guest[], freeBedrooms: Bedroom[]): Action[] {
  const placements: Action[] = [];
  const used = new Set<string>();
  for (const guest of guests) {
    const placedSoFar = Outcome.of(start, placements);
    let bestSoFar = placedSoFar;
    let chosen: AssignAction | null = null;
    for (const bedroom of freeBedrooms.filter(candidate => !used.has(candidate.id))) {
      const placement = new AssignAction({ guest: guest.id, bedroom: bedroom.id });
      const candidate = placedSoFar.then(placement);
      if (candidate.isBetterThan(bestSoFar)) {
        bestSoFar = candidate;
        chosen = placement;
      }
    }
    if (chosen) {
      placements.push(chosen);
      used.add(chosen.bedroomId);
    }
  }
  return placements;
}
