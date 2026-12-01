import type { Bedroom } from "./bedroom.ts";
import { paymentOf } from "./gain.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { AssignAction, CollectAction, type Action } from "./plan.ts";
import { satisfactionsIn } from "./satisfaction.ts";
import { Money } from "./values/money.ts";
import { Satisfaction } from "./values/satisfaction.ts";

const DELIGHTED = Satisfaction.of(Satisfaction.HIGHEST);

export type SearchResult = { best: Outcome; guaranteedOptimal: boolean };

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
 */
export function searchBestPlan(hotel: Hotel, isOutOfTime: () => boolean): SearchResult {
  const collects: Action[] = hotel.bedroomsWithForgottenItems().map(bedroom => new CollectAction(bedroom.id));
  const start = hotel.after(collects);
  const guests = [...start.waitingGuests];
  const freeBedrooms = start.freeBedrooms();

  let best = Outcome.of(hotel, collects);
  const consider = (placements: Action[]) => {
    const candidate = Outcome.of(hotel, [...collects, ...placements]);
    if (candidate.isBetterThan(best)) best = candidate;
  };
  consider(greedyPlacements(start, guests, freeBedrooms));

  let explorationFinished = true;
  const explore = (guestIndex: number, placements: Action[], used: ReadonlySet<string>): void => {
    if (!explorationFinished) return;
    if (isOutOfTime()) {
      explorationFinished = false;
      return;
    }
    if (guestIndex === guests.length) {
      consider(placements);
      return;
    }
    const remainingBedrooms = freeBedrooms.filter(bedroom => !used.has(bedroom.id));
    const partial = start.after(placements);
    if (best.value.isGreaterThan(upperBound(partial, guests.slice(guestIndex), remainingBedrooms))) return;
    const guest = guests[guestIndex]!;
    explore(guestIndex + 1, placements, used);
    for (const bedroom of remainingBedrooms) {
      const placement = new AssignAction({ guest: guest.id, bedroom: bedroom.id });
      explore(guestIndex + 1, [...placements, placement], new Set([...used, bedroom.id]));
    }
  };
  explore(0, [], new Set());

  return { best, guaranteedOptimal: explorationFinished };
}

/** Each guest in turn takes the bedroom that helps the hotel most, or stays waiting. */
function greedyPlacements(start: Hotel, guests: Guest[], freeBedrooms: Bedroom[]): Action[] {
  const placements: Action[] = [];
  const used = new Set<string>();
  for (const guest of guests) {
    let bestSoFar = Outcome.of(start, placements);
    let chosen: AssignAction | null = null;
    for (const bedroom of freeBedrooms.filter(candidate => !used.has(candidate.id))) {
      const placement = new AssignAction({ guest: guest.id, bedroom: bedroom.id });
      const candidate = Outcome.of(start, [...placements, placement]);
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
function upperBound(partial: Hotel, remainingGuests: Guest[], remainingBedrooms: Bedroom[]): Money {
  const mayStillChange = (bedroom: Bedroom) => remainingBedrooms.some(free => bedroom.isCrossNeighbourOf(free));
  const screamsMayChange =
    remainingGuests.some(guest => guest.isHysteric()) ||
    partial.occupiedBedrooms().some(bedroom => bedroom.guest!.isHysteric() && mayStillChange(bedroom));
  const satisfactions = satisfactionsIn(partial);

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
