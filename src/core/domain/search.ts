import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { AssignAction, RepairAction } from "./plan.ts";
import { mayRepair } from "./repair.ts";
import { withInstallations } from "./installation.ts";
import { MAX_PROOF_PLANS, plansToProve, provenBest } from "./proof.ts";
import { dispositionsIn, forEachDisposition, MAX_DISPOSITIONS } from "./dispositions.ts";
import { collectsOf, placementSpace, type PlacementSpace } from "./placement-space.ts";
import { DEFAULT_MOVE_CAP, type SearchOptions } from "./search-options.ts";
import { actionsReaching } from "./reaching.ts";
import { withStaffWork } from "./staff-work.ts";
import { tabuSearch } from "./tabu-search.ts";

/** Proven: every plan was tried, placements, installations and staff alike; otherwise the best plan found. */
export type Optimality = "proven" | "best-found";

export type SearchResult = { best: Outcome; optimality: Optimality };

/** Tabu searches from the greedy plan, each with its own draws: one may miss what another finds. */
const TABU_RUNS = 4;

/** The share of the search's time the placements may take when there is something to install: the installations get the rest. */
const PLACEMENT_SHARE = 0.85;

/** Whether this share of the search's time is spent; all of it when no share is named. */
export type HasSpent = (share?: number) => boolean;

export { DEFAULT_MOVE_CAP, type SearchOptions } from "./search-options.ts";

/**
 * A greedy plan, bettered by tabu searches; then, for a small hotel, every
 * disposition, which proves the plan or finds better. The placements take
 * part of the time; the installations, the rest.
 *
 * @spec search.exact-first
 * @spec search.fallback
 * @spec search.deterministic
 * @spec search.whole-proof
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
  const found = bestFound(hotel, hasSpent, options);
  if (found.optimality === "proven" || hasSpent() || plansToProve(hotel, options) > MAX_PROOF_PLANS) return found;
  const proven = provenBest(hotel, () => hasSpent(), options);
  if (!proven) return found;
  return { best: proven.isBetterThan(found.best) ? proven : found.best, optimality: "proven" };
}

/** The plan the searches find, proven only when nothing is left to install or send. */
function bestFound(hotel: Hotel, hasSpent: HasSpent, options: SearchOptions): SearchResult {
  const start = hotel.after(collectsOf(hotel));
  const placementShare = start.inventory.isEmpty() ? 1 : PLACEMENT_SHARE;
  const placedWithin = (share: number, repairs: readonly RepairAction[] = []) => placementsFrom(hotel, repairs, () => hasSpent(placementShare * share), options);
  const finished = (placed: Outcome) => withStaffWork(withInstallations(hotel, placed, () => hasSpent()));

  const variants = repairVariants(start);
  if (variants.length === 0) {
    const placed = placedWithin(1);
    const leavesNothingElseToTry = start.inventory.isEmpty() && start.idleStaff === 0;
    return { best: finished(placed.best), optimality: placed.finished && leavesNothingElseToTry ? "proven" : "best-found" };
  }
  const asItIs = placedWithin(REPAIRLESS_SHARE).best;
  const repaired = bestOf(variants.map((repairs, index) => withoutIdleRepairs(hotel, placedWithin(shareSpentAfter(index, variants.length), repairs).best)));
  return { best: bestOf([finished(asItIs), finished(repaired)]), optimality: "best-found" };
}

/** The first of the best outcomes. */
function bestOf(outcomes: readonly Outcome[]): Outcome {
  return outcomes.reduce((best, outcome) => (outcome.isBetterThan(best) ? outcome : best));
}

/** With bedrooms to repair, the share of the placements' time spent without repairing any. */
const REPAIRLESS_SHARE = 0.5;

/** The share of the placements' time spent once this variant is searched: the repairless search first, then an equal part for each variant. */
function shareSpentAfter(variant: number, variants: number): number {
  return REPAIRLESS_SHARE + ((1 - REPAIRLESS_SHARE) * (variant + 1)) / variants;
}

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
    .toSorted((first, second) => second.damage.points - first.damage.points || (first.id < second.id ? -1 : 1))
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
 * The best placements once these repairs are started: a greedy plan,
 * bettered by tabu searches; then, for a small hotel, every disposition,
 * which proves the plan or finds better.
 */
function placementsFrom(hotel: Hotel, repairs: readonly RepairAction[], isOutOfTime: () => boolean, options: SearchOptions): { best: Outcome; finished: boolean } {
  const space = placementSpace(hotel, repairs, options.moveCap);
  const seed = greedyPlacements(space);

  let best = seed;
  for (let run = 0; run < TABU_RUNS && !isOutOfTime(); run++) {
    const found = tabuSearch(space, seed, isOutOfTime, run);
    if (found.isBetterThan(best)) best = found;
  }
  const mayTryEveryDisposition = dispositionsIn(space) <= (options.maxDispositions ?? MAX_DISPOSITIONS);
  if (mayTryEveryDisposition) {
    const tried = everyDisposition(space, best, isOutOfTime);
    if (tried.finished) return { best: tried.best, finished: true };
  }
  return { best, finished: false };
}

/**
 * Tries where every guest ends up, and keeps the best plan.
 *
 * @spec search.exact-first
 * @spec move.not-last-day
 * @spec move.free-destination
 * @spec move.worth-for-neighbors
 * @spec move.cap
 */
function everyDisposition(space: PlacementSpace, seed: Outcome, isOutOfTime: () => boolean): { best: Outcome; finished: boolean } {
  let best = seed;
  const finished = forEachDisposition(space, isOutOfTime, (partial, settled) => {
    if (best.value.isGreaterThan(partial.value)) return;
    const actions = actionsReaching(settled, space.freeBedrooms, space.moveCap);
    if (!actions) return;
    const candidate = Outcome.of(space.hotel, [...space.collected.actions, ...actions]);
    if (candidate.isBetterThan(best)) best = candidate;
  });
  return { best, finished };
}

/** Each guest of the queue in turn takes the bedroom that helps the hotel most, or stays waiting. */
function greedyPlacements(space: PlacementSpace): Outcome {
  const taken = new Set<string>();
  let placed = space.collected;
  for (const guest of space.collected.reached.waitingGuests) {
    let withGuest = placed;
    let chosen: AssignAction | null = null;
    for (const bedroom of [...space.freeBedrooms, ...space.afterRepair].filter(candidate => !taken.has(candidate.id))) {
      const placement = new AssignAction({ guest: guest.id, bedroom: bedroom.id });
      const candidate = placed.then(placement);
      if (candidate.isBetterThan(withGuest)) {
        withGuest = candidate;
        chosen = placement;
      }
    }
    if (chosen) taken.add(chosen.bedroomId);
    placed = withGuest;
  }
  return placed;
}
