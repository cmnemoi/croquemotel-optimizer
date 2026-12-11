import type { Bedroom } from "./bedroom.ts";
import { mayBecomeBeginnerHotel, wardrobeCeilingOf } from "./departure.ts";
import { canChangeAnythingWith, type Equipment } from "./equipment.ts";
import { paymentOf } from "./gain.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { AssignAction, CollectAction, EquipAction, MoveAction, UseAction, type Action } from "./plan.ts";
import { actionsReaching, type Settlement } from "./reaching.ts";
import { satisfactionCeiling } from "./satisfaction.ts";
import { tabuSearch } from "./tabu-search.ts";
import { Money } from "./values/money.ts";
import { Satisfaction } from "./values/satisfaction.ts";

/** `move.cap`: the default ceiling on moves in one plan. */
export const DEFAULT_MOVE_CAP = 10;

/**
 * How far the plan is known to be the best: proven; cut short by the time
 * budget; proven for the placements without moves, the moves being the best
 * found in time; or proven for the placements and moves, the equipment and
 * items being used greedily on top of them.
 */
export type Optimality = "proven" | "out-of-time" | "moves-unproven" | "placements-only";

export type SearchResult = { best: Outcome; optimality: Optimality };

/**
 * `moveCap`: the most moves in one plan. `exactNodes`: how many branches each
 * exact search may explore before it gives up, so that the tabu search can
 * be judged on its own.
 */
export type SearchOptions = { moveCap: number; exactNodes?: number };

/** No limit by default: the exact searches stop only when the budget runs out. */
export const DEFAULT_EXACT_NODES = Number.POSITIVE_INFINITY;

/**
 * A greedy plan, bettered by a tabu search, then branch and bound over every
 * way to place the waiting guests, and over where every guest ends up, to
 * prove it or find better: running out of time still leaves a good answer.
 *
 * @spec search.exact-first
 * @spec search.fallback
 * @spec search.deterministic
 * @spec objective.never-worse
 * @spec collect.always
 * @spec assign.from-queue
 * @spec assign.unplaced-worth-nothing
 * @spec search.equipment-not-guaranteed
 */
export function searchBestPlan(hotel: Hotel, isOutOfTime: () => boolean, options: SearchOptions = { moveCap: DEFAULT_MOVE_CAP }): SearchResult {
  const exactNodes = options.exactNodes ?? DEFAULT_EXACT_NODES;
  let nodes = 0;
  const exactGivesUp = () => nodes++ >= exactNodes || isOutOfTime();
  const collects: Action[] = hotel.bedroomsWithForgottenItems().map(bedroom => new CollectAction(bedroom.id));
  const start = hotel.after(collects);
  const guests = [...start.waitingGuests];
  const freeBedrooms = start.freeBedrooms();

  const collected = Outcome.of(hotel, collects);
  let best = collected;
  const consider = (candidate: Outcome) => {
    if (candidate.isBetterThan(best)) best = candidate;
  };
  consider(greedyPlacements(start, guests, freeBedrooms).reduce((outcome, placement) => outcome.then(placement), collected));
  const movable = options.moveCap === 0 || freeBedrooms.length === 0 ? [] : start.occupiedBedrooms().filter(bedroom => bedroom.guest!.canMoveAt(start.now));
  best = tabuSearch({ hotel, collected, freeBedrooms, movable, moveCap: options.moveCap, seed: best }, isOutOfTime);

  let explorationFinished = true;
  /** Each branch extends the outcome of its parent: only the bedrooms around the new guest are worked out again. */
  const explore = (guestIndex: number, partial: Outcome, used: ReadonlySet<string>): void => {
    if (!explorationFinished) return;
    if (exactGivesUp()) {
      explorationFinished = false;
      return;
    }
    if (guestIndex === guests.length) {
      consider(partial);
      return;
    }
    const remainingBedrooms = freeBedrooms.filter(bedroom => !used.has(bedroom.id));
    if (best.value.isGreaterThan(upperBound(partial, guests.slice(guestIndex), remainingBedrooms))) return;
    const guest = guests[guestIndex]!;
    explore(guestIndex + 1, partial, used);
    for (const bedroom of remainingBedrooms) {
      const placement = new AssignAction({ guest: guest.id, bedroom: bedroom.id });
      explore(guestIndex + 1, partial.then(placement), new Set([...used, bedroom.id]));
    }
  };
  explore(0, collected, new Set());

  let movesFinished = true;
  if (explorationFinished) {
    nodes = 0;
    const withMoves = searchWithMoves({ hotel, collected, freeBedrooms, movable, best, moveCap: options.moveCap }, exactGivesUp);
    best = withMoves.best;
    movesFinished = withMoves.finished;
  }
  return { best: withEquipmentInstalled(hotel, best), optimality: optimalityOf(explorationFinished, movesFinished, start) };
}

function optimalityOf(explorationFinished: boolean, movesFinished: boolean, start: Hotel): Optimality {
  if (!explorationFinished) return "out-of-time";
  if (!movesFinished) return "moves-unproven";
  return start.inventory.isEmpty() ? "proven" : "placements-only";
}

/**
 * Branch and bound over where every guest ends up, the lodged guests who may
 * move included: each of them leaves their bedroom, and the search settles
 * them back, at home or elsewhere. A leaf is a layout of the hotel; it
 * becomes a plan only if moves can reach it, one free bedroom at a time.
 *
 * @spec search.exact-first
 * @spec move.not-last-day
 * @spec move.free-destination
 * @spec move.worth-for-neighbors
 * @spec move.cap
 */
function searchWithMoves(
  search: { hotel: Hotel; collected: Outcome; freeBedrooms: readonly Bedroom[]; movable: readonly Bedroom[]; best: Outcome; moveCap: number },
  isOutOfTime: () => boolean,
): { best: Outcome; finished: boolean } {
  const { hotel, collected, freeBedrooms, movable, moveCap } = search;
  const start = collected.reached;
  if (movable.length === 0) return { best: search.best, finished: true };

  const emptied = movable.reduce((emptying, bedroom) => emptying.withBedroom(bedroom.withGuest(null).withStaff(false)), start);
  const origins = new Map(movable.map(bedroom => [bedroom.guest!.id, bedroom]));
  const guests = [...start.waitingGuests, ...movable.map(bedroom => bedroom.guest!)];
  const bedrooms = [...freeBedrooms, ...movable].map(bedroom => emptied.bedroom(bedroom.id));
  const collects = collected.actions;

  let best = search.best;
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
    if (index === guests.length) {
      if (best.value.isGreaterThan(partial.value)) return;
      const actions = actionsReaching(settled, freeBedrooms, moveCap);
      if (!actions) return;
      const candidate = Outcome.of(hotel, [...collects, ...actions]);
      if (candidate.isBetterThan(best)) best = candidate;
      return;
    }
    const remaining = bedrooms.filter(bedroom => !used.has(bedroom.id));
    if (best.value.isGreaterThan(upperBound(partial, guests.slice(index), remaining, origins))) return;
    const guest = guests[index]!;
    const origin = origins.get(guest.id) ?? null;
    if (!origin) explore(index + 1, partial, settled, used, moves);
    const choices = origin && !used.has(origin.id) ? [origin, ...remaining.filter(bedroom => bedroom.id !== origin.id)] : remaining;
    for (const bedroom of choices) {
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

/**
 * No plan from here can be worth more. A lodged guest whose surroundings
 * cannot change any more brings what their stay brings; any other guest, at
 * most what the most they can feel would pay, in the best bedroom left for
 * them. Departure costs only lower a plan, so they are left out.
 */
function upperBound(outcome: Outcome, remainingGuests: readonly Guest[], remainingBedrooms: readonly Bedroom[], origins: ReadonlyMap<string, Bedroom> = new Map()): Money {
  const partial = outcome.reached;
  const remainingIds = new Set(remainingBedrooms.map(free => free.id));
  const isOpen = (bedroom: Bedroom) => remainingIds.has(bedroom.id);
  const mayStillChange = (bedroom: Bedroom) => partial.neighboursOf(bedroom).some(isOpen);
  const screamsMayChange =
    remainingGuests.some(guest => guest.isHysteric()) ||
    partial.occupiedBedrooms().some(bedroom => bedroom.guest!.isHysteric() && mayStillChange(bedroom));

  let total = outcome.actionsValue;
  for (const bedroom of partial.occupiedBedrooms()) {
    const guest = bedroom.guest!;
    total += screamsMayChange || mayStillChange(bedroom) ? mostBroughtBy(guest, bedroom, partial, guest.movePenalty, isOpen) : outcome.stayValueIn(bedroom.id);
  }
  for (const guest of remainingGuests) {
    const origin = origins.get(guest.id);
    const movedPenalty = new MoveAction({ guest: guest.id, bedroom: "" }).movedGuest(guest, partial).movePenalty;
    total += Math.max(0, ...remainingBedrooms.map(bedroom => mostBroughtBy(guest, bedroom, partial, !origin || origin.id === bedroom.id ? guest.movePenalty : movedPenalty, isOpen)));
  }
  return Money.of(total);
}

/** What the guest would bring in this bedroom at the most they can feel there. */
function mostBroughtBy(guest: Guest, bedroom: Bedroom, hotel: Hotel, movePenalty: number, isOpen: (bedroom: Bedroom) => boolean): number {
  const satisfaction = Satisfaction.of(satisfactionCeiling(guest, bedroom, hotel, movePenalty, isOpen));
  const stay = paymentOf(guest, bedroom, satisfaction, hotel.research).times(guest.paymentsLeftAt(hotel.now));
  return stay.plus(wardrobeCeilingOf(bedroom.withGuest(guest), hotel)).amount;
}
