import type { Outcome } from "./objective.ts";
import type { SearchTime } from "./search-time.ts";
import { atLeast, type Random } from "./seeded-random.ts";

/** Guests or bedrooms drawn at each step, each tried with every change: enough to find a good one, few enough for a hotel of 150 bedrooms. */
export const DRAWS_PER_STEP = 2;
/** Steps without a better plan before the walk jumps elsewhere: at least this many, or enough to draw each guest or bedroom twice. */
const PATIENCE = 12;
const DRAWS_OF_EACH = 2;
/** Jumps without a better plan before the walk stops. */
const ROUNDS = 6;
/** Steps what just changed is left alone: this many, or up to a few more. */
const SHORTEST_TENURE = 3;
const TENURE_SPREAD = 5;
/** Random changes in one jump: this many, or up to a few more. */
const FEWEST_JUMP_CHANGES = 2;
const JUMP_CHANGES_SPREAD = 3;

/** What a tabu walk goes through: positions, and the changes that lead from one to the next. */
export interface Neighbourhood<Position, Change> {
  /** How many guests or bedrooms the steps draw among: the more there are, the longer the walk waits before a jump. */
  readonly drawnAmong: number;
  outcomeAt(position: Position): Outcome;
  /** Every change for the few guests or bedrooms drawn at this step. */
  changesFrom(position: Position): readonly Change[];
  /** One random change, for a jump; null when the draw led nowhere. */
  drawnChange(position: Position): Change | null;
  /** Null when the change is not allowed from there. */
  changed(position: Position, change: Change): Position | null;
  /** The guests or bedrooms the change touches, left alone for a while. */
  touchedBy(change: Change): Iterable<string>;
  /** The plan of this position when it beats the best one; null otherwise. */
  planBetterThan(best: Outcome, position: Position): Outcome | null;
}

/**
 * The best plan found from a position: at each step, the best of a random
 * handful of changes, even a worse one, what just changed being left alone
 * for a while so the walk does not go round in circles. When it stops
 * finding better plans, it jumps from the best position by a few random
 * changes.
 *
 * @spec search.fallback
 * @spec equip.local-search
 */
export function tabuWalk<Position, Change>(neighbourhood: Neighbourhood<Position, Change>, start: Position, seed: Outcome, random: Random, time: SearchTime): Outcome {
  const patience = Math.max(PATIENCE, Math.ceil((neighbourhood.drawnAmong * DRAWS_OF_EACH) / DRAWS_PER_STEP));
  const tabu = new TabuList();
  let best = { plan: seed, position: start };
  let current = start;
  let stale = 0;
  let rounds = 0;
  for (let step = 1; rounds < ROUNDS && !time.isOver(); step++) {
    const chosen = bestStepFrom(current, neighbourhood, best.plan, tabu, step);
    if (chosen) {
      current = chosen.position;
      tabu.forbid(neighbourhood.touchedBy(chosen.change), step + atLeast(random, SHORTEST_TENURE, TENURE_SPREAD));
      const plan = neighbourhood.planBetterThan(best.plan, current);
      if (plan) {
        best = { plan, position: current };
        stale = 0;
        rounds = 0;
        continue;
      }
    }
    if (++stale < patience) continue;
    stale = 0;
    rounds++;
    current = jumpedFrom(best.position, neighbourhood, random);
    tabu.clear();
  }
  return best.plan;
}

/** The best change of this step, even a worse one; a tabu one only when it is worth more than the best plan. */
function bestStepFrom<Position, Change>(
  current: Position,
  neighbourhood: Neighbourhood<Position, Change>,
  best: Outcome,
  tabu: TabuList,
  step: number,
): { change: Change; position: Position } | null {
  let chosen: { change: Change; position: Position; outcome: Outcome } | null = null;
  for (const change of neighbourhood.changesFrom(current)) {
    const position = neighbourhood.changed(current, change);
    if (!position) continue;
    const outcome = neighbourhood.outcomeAt(position);
    if (tabu.forbids(neighbourhood.touchedBy(change), step) && !outcome.value.isGreaterThan(best.value)) continue;
    if (!chosen || outcome.isBetterThan(chosen.outcome)) chosen = { change, position, outcome };
  }
  return chosen;
}

function jumpedFrom<Position, Change>(position: Position, neighbourhood: Neighbourhood<Position, Change>, random: Random): Position {
  let jumped = position;
  for (let changes = atLeast(random, FEWEST_JUMP_CHANGES, JUMP_CHANGES_SPREAD); changes > 0; changes--) {
    const change = neighbourhood.drawnChange(jumped);
    if (change) jumped = neighbourhood.changed(jumped, change) ?? jumped;
  }
  return jumped;
}

/** What changed lately, left alone until a later step. */
class TabuList {
  readonly #untilStep = new Map<string, number>();

  forbid(touched: Iterable<string>, untilStep: number): void {
    for (const id of touched) this.#untilStep.set(id, untilStep);
  }

  forbids(touched: Iterable<string>, step: number): boolean {
    for (const id of touched) if ((this.#untilStep.get(id) ?? 0) > step) return true;
    return false;
  }

  clear(): void {
    this.#untilStep.clear();
  }
}
