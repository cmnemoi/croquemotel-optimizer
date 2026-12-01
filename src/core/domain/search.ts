import { paymentOf } from "./gain.ts";
import type { Bedroom, Guest, HotelSnapshot } from "./hotel.ts";
import { areCrossNeighbours } from "./layout.ts";
import { isBetter, outcomeOf, type Outcome } from "./objective.ts";
import { afterActions, type Action } from "./plan.ts";
import { acceptsGuest } from "./rooms.ts";
import { satisfactionsIn } from "./satisfaction.ts";
import { paymentsLeft } from "./stay.ts";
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
export function searchBestPlan(hotel: HotelSnapshot, isOutOfTime: () => boolean): SearchResult {
  const collects: Action[] = hotel.bedrooms
    .filter(bedroom => bedroom.forgottenItem)
    .sort(byId)
    .map(bedroom => ({ kind: "collect", bedroomId: bedroom.id }));
  const start = afterActions(hotel, collects);
  const guests = [...start.waitingGuests].sort(byId);
  const freeBedrooms = start.bedrooms.filter(bedroom => acceptsGuest(bedroom, start.now)).sort(byId);

  let best = outcomeOf(hotel, collects);
  const consider = (placements: Action[]) => {
    const candidate = outcomeOf(hotel, [...collects, ...placements]);
    if (isBetter(candidate, best)) best = candidate;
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
    const partial = afterActions(start, placements);
    if (upperBound(partial, guests.slice(guestIndex), remainingBedrooms) < best.value.amount) return;
    const guest = guests[guestIndex]!;
    explore(guestIndex + 1, placements, used);
    for (const bedroom of remainingBedrooms) {
      const placement: Action = { kind: "assign", guestId: guest.id, bedroomId: bedroom.id };
      explore(guestIndex + 1, [...placements, placement], new Set([...used, bedroom.id]));
    }
  };
  explore(0, [], new Set());

  return { best, guaranteedOptimal: explorationFinished };
}

/** Each guest in turn takes the bedroom that helps the hotel most, or stays waiting. */
function greedyPlacements(start: HotelSnapshot, guests: Guest[], freeBedrooms: Bedroom[]): Action[] {
  const placements: Action[] = [];
  const used = new Set<string>();
  for (const guest of guests) {
    let bestSoFar = outcomeOf(start, placements);
    let chosen: Action | null = null;
    for (const bedroom of freeBedrooms.filter(candidate => !used.has(candidate.id))) {
      const placement: Action = { kind: "assign", guestId: guest.id, bedroomId: bedroom.id };
      const candidate = outcomeOf(start, [...placements, placement]);
      if (isBetter(candidate, bestSoFar)) {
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
function upperBound(partial: HotelSnapshot, remainingGuests: Guest[], remainingBedrooms: Bedroom[]): number {
  const mayStillChange = (bedroom: Bedroom) => remainingBedrooms.some(free => areCrossNeighbours(bedroom, free));
  const lodgedHysterics = partial.bedrooms.filter(bedroom => bedroom.guest?.family === "hysteric");
  const screamsMayChange =
    remainingGuests.some(guest => guest.family === "hysteric") || lodgedHysterics.some(mayStillChange);
  const satisfactions = satisfactionsIn(partial);

  let bound = 0;
  for (const bedroom of partial.bedrooms) {
    const guest = bedroom.guest;
    if (!guest) continue;
    const satisfaction = screamsMayChange || mayStillChange(bedroom) ? DELIGHTED : satisfactions.get(guest.id)!;
    bound += paymentOf(guest, bedroom, satisfaction, partial.research).amount * paymentsLeft(guest, partial.now);
  }
  for (const guest of remainingGuests) {
    const bestPossible = remainingBedrooms.map(
      bedroom => paymentOf(guest, bedroom, DELIGHTED, partial.research).amount * paymentsLeft(guest, partial.now),
    );
    bound += Math.max(0, ...bestPossible);
  }
  return bound;
}

function byId<Item extends { id: string }>(first: Item, second: Item): number {
  return first.id < second.id ? -1 : first.id > second.id ? 1 : 0;
}
