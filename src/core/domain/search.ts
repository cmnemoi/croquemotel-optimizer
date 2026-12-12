import type { Bedroom } from "./bedroom.ts";
import { mayBecomeBeginnerHotel } from "./departure.ts";
import { canChangeAnythingWith, type Equipment } from "./equipment.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { AssignAction, CollectAction, EquipAction, MoveAction, UseAction, type Action } from "./plan.ts";
import { actionsReaching, type Settlement } from "./reaching.ts";
import { tabuSearch } from "./tabu-search.ts";
import { Money } from "./values/money.ts";

/** `move.cap`: the default ceiling on moves in one plan. */
export const DEFAULT_MOVE_CAP = 10;

/** Proven: every disposition was tried and nothing was left to install; otherwise the best plan found. */
export type Optimality = "proven" | "best-found";

export type SearchResult = { best: Outcome; optimality: Optimality };

/**
 * `moveCap`: the most moves in one plan. `maxDispositions`: up to how many
 * dispositions the search tries them all; 0 leaves the tabu search alone.
 */
export type SearchOptions = { moveCap: number; maxDispositions?: number };

/** Tabu searches from the greedy plan, each with its own draws: one may miss what another finds. */
const TABU_RUNS = 4;

/** Few enough to try them all in a fraction of the budget. */
export const MAX_DISPOSITIONS = 50_000;

/**
 * A greedy plan, bettered by tabu searches; then, for a small hotel, every
 * disposition, which proves the plan or finds better.
 *
 * @spec search.exact-first
 * @spec search.fallback
 * @spec search.deterministic
 * @spec search.equipment-not-guaranteed
 * @spec objective.never-worse
 * @spec collect.always
 * @spec assign.from-queue
 * @spec assign.unplaced-worth-nothing
 */
export function searchBestPlan(hotel: Hotel, isOutOfTime: () => boolean, options: SearchOptions = { moveCap: DEFAULT_MOVE_CAP }): SearchResult {
  const collects: Action[] = hotel.bedroomsWithForgottenItems().map(bedroom => new CollectAction(bedroom.id));
  const start = hotel.after(collects);
  const freeBedrooms = start.freeBedrooms();
  const collected = Outcome.of(hotel, collects);
  const greedy = greedyPlacements(start, [...start.waitingGuests], freeBedrooms).reduce((outcome, placement) => outcome.then(placement), collected);
  const seed = greedy.isBetterThan(collected) ? greedy : collected;
  const movable = options.moveCap === 0 || freeBedrooms.length === 0 ? [] : start.occupiedBedrooms().filter(bedroom => bedroom.guest!.canMoveAt(start.now));
  const search = { hotel, collected, freeBedrooms, movable, moveCap: options.moveCap, seed };

  let best = seed;
  for (let run = 0; run < TABU_RUNS && !isOutOfTime(); run++) {
    const found = tabuSearch(search, isOutOfTime, run);
    if (found.isBetterThan(best)) best = found;
  }
  if (dispositionsOf(start.waitingGuests.length, freeBedrooms.length, movable.length) <= (options.maxDispositions ?? MAX_DISPOSITIONS)) {
    const tried = everyDisposition({ ...search, seed: best }, isOutOfTime);
    if (tried.finished) return { best: withEquipmentInstalled(hotel, tried.best), optimality: start.inventory.isEmpty() ? "proven" : "best-found" };
  }
  return { best: withEquipmentInstalled(hotel, best), optimality: "best-found" };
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
  search: { hotel: Hotel; collected: Outcome; freeBedrooms: readonly Bedroom[]; movable: readonly Bedroom[]; moveCap: number; seed: Outcome },
  isOutOfTime: () => boolean,
): { best: Outcome; finished: boolean } {
  const { hotel, collected, freeBedrooms, movable, moveCap } = search;
  const start = collected.reached;
  const emptied = movable.reduce((emptying, bedroom) => emptying.withBedroom(bedroom.withGuest(null).withStaff(false)), start);
  const origins = new Map(movable.map(bedroom => [bedroom.guest!.id, bedroom]));
  const guests = [...start.waitingGuests, ...movable.map(bedroom => bedroom.guest!)];
  const bedrooms = [...freeBedrooms, ...movable].map(bedroom => emptied.bedroom(bedroom.id));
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
    for (const bedroom of bedrooms.filter(free => !used.has(free.id))) {
      const isMove = origin !== null && bedroom.id !== origin.id;
      if (isMove && moves >= moveCap) continue;
      const settlement = { guest, origin, bedroomId: bedroom.id };
      explore(index + 1, settle(partial, settlement), [...settled, settlement], new Set([...used, bedroom.id]), moves + (isMove ? 1 : 0));
    }
  };
  explore(0, collected.reshapedTo(emptied), [], new Set(), 0);
  return { best, finished };
}

/**
 * Installs or uses, one at a time, the item and bedroom that raise the net
 * value most, until none does. An installation that cannot matter to the
 * guest of the bedroom is not worth trying.
 *
 * @spec equip.greedy
 * @spec equip.global-effect
 * @spec equip.never-remove
 * @spec item.present
 * @spec item.repair-kit
 */
function withEquipmentInstalled(hotel: Hotel, placed: Outcome): Outcome {
  // ponytail: ignores the time budget (0.2 to 0.4 s for 140 guests and 25 items); lot 9 replaces the greedy pass.
  const mayKeepGains = !mayBecomeBeginnerHotel(hotel);
  /**
   * Installations tried in an earlier round, whose gain holds as long as
   * nothing around their bedroom changed. Not near a Hysteric: whether she
   * screams depends on the whole hotel, and her screams reach everybody.
   */
  const known = new Map<string, Gain>();
  let best = placed;
  for (;;) {
    const current = best.reached;
    let chosen: Gain | null = null;
    const consider = (action: Action, cache: boolean) => {
      const key = action.describe();
      let gain = known.get(key);
      if (!gain) {
        const candidate = best.then(action);
        gain = { action, key, value: candidate.value.minus(best.value), guestsAtTen: candidate.guestsAtTen - best.guestsAtTen, reach: reachOf(candidate.reworked, current) };
        if (cache && mayKeepGains && gain.reach && ![...gain.reach].some(bedroomId => current.bedroom(bedroomId).guest?.isHysteric())) known.set(key, gain);
      }
      if (isAhead(gain, chosen)) chosen = gain;
    };
    for (const equipment of current.inventory.equipment()) {
      for (const bedroom of current.occupiedBedrooms().filter(occupied => isWorthTrying(equipment, occupied, current))) {
        consider(new EquipAction({ equipment, bedroom: bedroom.id }), true);
      }
    }
    for (const item of current.inventory.usableItems()) {
      for (const bedroom of current.bedrooms.filter(candidate => candidate.acceptsUseOf(item, current.now))) consider(new UseAction({ item, bedroom: bedroom.id }), false);
    }
    if (!chosen) return best;
    best = best.then((chosen as Gain).action);
    const reworked = best.reworked;
    for (const [key, gain] of known) {
      if (!reworked || [...reworked].some(bedroomId => gain.reach!.has(bedroomId))) known.delete(key);
    }
  }
}

/**
 * What one more action would add to the plan, and the bedrooms it depends
 * on: those it works out again, and their neighbours, who light Fireworks or
 * leave. Null when it works out the whole hotel.
 */
type Gain = { action: Action; key: string; value: Money; guestsAtTen: number; reach: ReadonlySet<string> | null };

function reachOf(reworked: ReadonlySet<string> | null, hotel: Hotel): ReadonlySet<string> | null {
  if (!reworked) return null;
  const reach = new Set(reworked);
  for (const bedroomId of reworked) for (const neighbour of hotel.neighboursOf(hotel.bedroom(bedroomId))) reach.add(neighbour.id);
  return reach;
}

/** Ahead of the other gain, or of doing nothing: the ranking of `objective.ranking`, one action further. */
function isAhead(gain: Gain, other: Gain | null): boolean {
  const value = other?.value ?? Money.ZERO;
  if (!gain.value.isSameAs(value)) return gain.value.isGreaterThan(value);
  const guestsAtTen = other?.guestsAtTen ?? 0;
  if (gain.guestsAtTen !== guestsAtTen) return gain.guestsAtTen > guestsAtTen;
  return other !== null && gain.key < other.key;
}

function isWorthTrying(equipment: Equipment, bedroom: Bedroom, hotel: Hotel): boolean {
  return canChangeAnythingWith(equipment, bedroom.guest!) && bedroom.acceptsEquipmentAt(equipment, hotel.now);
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
