import type { Bedroom } from "./bedroom.ts";
import { wardrobeCeilingOf } from "./departure.ts";
import { canChangeAnythingWith, type Equipment } from "./equipment.ts";
import { paymentOf } from "./gain.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { AssignAction, CollectAction, EquipAction, MoveAction, UseAction, type Action } from "./plan.ts";
import { satisfactionCeiling } from "./satisfaction.ts";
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

export type SearchOptions = { moveCap: number };

/**
 * Branch and bound over every way to place the waiting guests, seeded with a
 * greedy plan so that running out of time still leaves a sensible answer.
 *
 * @spec search.exact-first
 * @spec search.deterministic
 * @spec objective.never-worse
 * @spec collect.always
 * @spec assign.from-queue
 * @spec assign.unplaced-worth-nothing
 * @spec search.equipment-not-guaranteed
 */
export function searchBestPlan(hotel: Hotel, isOutOfTime: () => boolean, options: SearchOptions = { moveCap: DEFAULT_MOVE_CAP }): SearchResult {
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

  let explorationFinished = true;
  /** Each branch extends the outcome of its parent: only the bedrooms around the new guest are worked out again. */
  const explore = (guestIndex: number, partial: Outcome, used: ReadonlySet<string>): void => {
    if (!explorationFinished) return;
    if (isOutOfTime()) {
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
    const withMoves = searchWithMoves({ hotel, collected, freeBedrooms, best, moveCap: options.moveCap }, isOutOfTime);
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
 * One move at a time, the one that raises the value most, perhaps with a
 * waiting guest taking the bedroom it frees; until none does, the cap is
 * reached or time runs out. A quick plan for the exact search to beat.
 */
function greedyMoves(placed: Outcome, moveCap: number, isOutOfTime: () => boolean): Outcome {
  let best = placed;
  for (let moves = 0; moves < moveCap && !isOutOfTime(); moves++) {
    const current = best.reached;
    const free = current.freeBedrooms();
    let improved = best;
    for (const origin of current.occupiedBedrooms().filter(bedroom => bedroom.guest!.canMoveAt(current.now))) {
      for (const destination of free) {
        const moved = best.then(new MoveAction({ guest: origin.guest!.id, bedroom: destination.id }));
        if (moved.isBetterThan(improved)) improved = moved;
        for (const waiting of moved.reached.waitingGuests) {
          const refilled = moved.then(new AssignAction({ guest: waiting.id, bedroom: origin.id }));
          if (refilled.isBetterThan(improved)) improved = refilled;
        }
      }
    }
    if (improved === best) break;
    best = improved;
  }
  return best;
}

/** Where a guest ends up: a waiting guest in a bedroom, or a lodged guest in their own or another one. */
type Settlement = { guest: Guest; origin: Bedroom | null; bedroomId: string };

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
  search: { hotel: Hotel; collected: Outcome; freeBedrooms: readonly Bedroom[]; best: Outcome; moveCap: number },
  isOutOfTime: () => boolean,
): { best: Outcome; finished: boolean } {
  const { hotel, collected, freeBedrooms, moveCap } = search;
  const start = collected.reached;
  const movable = start.occupiedBedrooms().filter(bedroom => bedroom.guest!.canMoveAt(start.now));
  if (moveCap === 0 || movable.length === 0 || freeBedrooms.length === 0) return { best: search.best, finished: true };

  const emptied = movable.reduce((emptying, bedroom) => emptying.withBedroom(bedroom.withGuest(null).withStaff(false)), start);
  const origins = new Map(movable.map(bedroom => [bedroom.guest!.id, bedroom]));
  const guests = [...start.waitingGuests, ...movable.map(bedroom => bedroom.guest!)];
  const bedrooms = [...freeBedrooms, ...movable].map(bedroom => emptied.bedroom(bedroom.id));
  const collects = collected.actions;

  let best = greedyMoves(search.best, moveCap, isOutOfTime);
  let finished = !isOutOfTime();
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
 * The moves and placements that lead to this layout: a guest moves once
 * the bedroom they go to is free, which frees theirs; the waiting guests
 * come in last. Guests who swap bedrooms go round through a free bedroom,
 * one more move; there is always one, since the search only lets guests
 * move when a bedroom is free. Null when that takes more moves than allowed.
 *
 * @spec plan.ordered
 * @spec plan.cycle-buffer
 * @spec move.free-destination
 * @spec move.cap
 */
function actionsReaching(settled: readonly Settlement[], freeBedrooms: readonly Bedroom[], moveCap: number): Action[] | null {
  const free = new Set(freeBedrooms.map(bedroom => bedroom.id));
  let pending = settled.flatMap(settlement =>
    settlement.origin !== null && settlement.origin.id !== settlement.bedroomId ? [{ guestId: settlement.guest.id, from: settlement.origin.id, to: settlement.bedroomId }] : [],
  );
  const actions: Action[] = [];
  const move = (guestId: string, from: string, to: string) => {
    actions.push(new MoveAction({ guest: guestId, bedroom: to }));
    free.delete(to);
    free.add(from);
  };
  while (pending.length > 0) {
    const ready = pending.find(step => free.has(step.to));
    if (ready) {
      move(ready.guestId, ready.from, ready.to);
      pending = pending.filter(step => step !== ready);
      continue;
    }
    const [untied, ...rest] = pending;
    const buffer = [...free].sort()[0]!;
    move(untied!.guestId, untied!.from, buffer);
    pending = [{ ...untied!, from: buffer }, ...rest];
  }
  if (actions.length > moveCap) return null;
  for (const settlement of settled) {
    if (settlement.origin === null) actions.push(new AssignAction({ guest: settlement.guest.id, bedroom: settlement.bedroomId }));
  }
  return actions;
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
  // ponytail: ignores the time budget (0.5 to 1 s for 140 guests and 25 items, each candidate worked out incrementally); lot 9 replaces the greedy pass.
  let best = placed;
  for (;;) {
    const current = hotel.after(best.actions);
    let improved = best;
    for (const equipment of current.inventory.equipment()) {
      for (const bedroom of current.occupiedBedrooms().filter(occupied => isWorthTrying(equipment, occupied, current))) {
        const candidate = best.then(new EquipAction({ equipment, bedroom: bedroom.id }));
        if (candidate.isBetterThan(improved)) improved = candidate;
      }
    }
    for (const item of current.inventory.usableItems()) {
      for (const bedroom of current.bedrooms.filter(candidate => candidate.acceptsUseOf(item, current.now))) {
        const candidate = best.then(new UseAction({ item, bedroom: bedroom.id }));
        if (candidate.isBetterThan(improved)) improved = candidate;
      }
    }
    if (improved === best) return best;
    best = improved;
  }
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
