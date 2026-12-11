import type { Bedroom } from "./bedroom.ts";
import { canChangeAnythingWith, type Equipment } from "./equipment.ts";
import { paymentOf } from "./gain.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { AssignAction, CollectAction, EquipAction, UseAction, type Action } from "./plan.ts";
import { Money } from "./values/money.ts";
import { Satisfaction } from "./values/satisfaction.ts";

const DELIGHTED = Satisfaction.of(Satisfaction.HIGHEST);

/**
 * How far the plan is known to be the best: proven, cut short by the time
 * budget, or proven for the placements only, the equipment being installed
 * greedily on top of them.
 */
export type Optimality = "proven" | "out-of-time" | "placements-only";

export type SearchResult = { best: Outcome; optimality: Optimality };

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
export function searchBestPlan(hotel: Hotel, isOutOfTime: () => boolean): SearchResult {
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

  return { best: withEquipmentInstalled(hotel, best), optimality: optimalityOf(explorationFinished, start) };
}

function optimalityOf(explorationFinished: boolean, start: Hotel): Optimality {
  if (!explorationFinished) return "out-of-time";
  return start.inventory.isEmpty() ? "proven" : "placements-only";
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
 * No plan from here can be worth more: a guest whose surroundings may still
 * change is counted at 10, the others at their current value.
 */
function upperBound(outcome: Outcome, remainingGuests: Guest[], remainingBedrooms: Bedroom[]): Money {
  const partial = outcome.reached;
  const remainingIds = new Set(remainingBedrooms.map(free => free.id));
  const mayStillChange = (bedroom: Bedroom) => partial.neighboursOf(bedroom).some(neighbour => remainingIds.has(neighbour.id));
  const screamsMayChange =
    remainingGuests.some(guest => guest.isHysteric()) ||
    partial.occupiedBedrooms().some(bedroom => bedroom.guest!.isHysteric() && mayStillChange(bedroom));
  const satisfactions = outcome.satisfactions;

  const lodgedAtBest = partial.occupiedBedrooms().map(bedroom => {
    const guest = bedroom.guest!;
    const satisfaction = screamsMayChange || mayStillChange(bedroom) ? DELIGHTED : satisfactions.get(guest.id)!;
    return paymentOf(guest, bedroom, satisfaction, partial.research).times(guest.paymentsLeftAt(partial.now));
  });
  const waitingAtBest = remainingGuests.map(guest =>
    remainingBedrooms
      .map(bedroom => paymentOf(guest, bedroom, DELIGHTED, partial.research).times(guest.paymentsLeftAt(partial.now)))
      .reduce((best, candidate) => (candidate.isGreaterThan(best) ? candidate : best), Money.ZERO),
  );
  return Money.sum([...lodgedAtBest, ...waitingAtBest]);
}
