import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import { AssignAction, MoveAction, type Action } from "./plan.ts";

/** Where a guest ends up: a waiting guest in a bedroom, or a lodged guest in their own or another one. */
export type Settlement = { guest: Guest; origin: Bedroom | null; bedroomId: string };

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
export function actionsReaching(settled: readonly Settlement[], freeBedrooms: readonly Bedroom[], moveCap: number): Action[] | null {
  const moves = movesReaching(settled, freeBedrooms);
  if (moves.length > moveCap) return null;
  const placements = settled.filter(settlement => settlement.origin === null).map(settlement => new AssignAction({ guest: settlement.guest.id, bedroom: settlement.bedroomId }));
  return [...moves, ...placements];
}

/** A lodged guest on their way from one bedroom to another. */
type Journey = { guestId: string; from: string; to: string };

function movesReaching(settled: readonly Settlement[], freeBedrooms: readonly Bedroom[]): MoveAction[] {
  const moving = new MovingDay(freeBedrooms);
  let pending = settled.flatMap(journeyOf);
  while (pending.length > 0) {
    const ready = pending.find(journey => moving.isFree(journey.to));
    if (ready) {
      moving.move(ready, ready.to);
      pending = pending.filter(journey => journey !== ready);
      continue;
    }
    const [stuckInACycle, ...others] = pending;
    const buffer = moving.firstFreeBedroom();
    moving.move(stuckInACycle!, buffer);
    pending = [{ ...stuckInACycle!, from: buffer }, ...others];
  }
  return moving.moves;
}

/** The moves made so far, and the bedrooms they leave free. */
class MovingDay {
  readonly moves: MoveAction[] = [];
  readonly #free: Set<string>;

  constructor(freeBedrooms: readonly Bedroom[]) {
    this.#free = new Set(freeBedrooms.map(bedroom => bedroom.id));
  }

  isFree(bedroomId: string): boolean {
    return this.#free.has(bedroomId);
  }

  firstFreeBedroom(): string {
    return [...this.#free].toSorted()[0]!;
  }

  /** The guest leaves the bedroom they are in for this one, which frees theirs. */
  move(journey: Journey, bedroomId: string): void {
    this.moves.push(new MoveAction({ guest: journey.guestId, bedroom: bedroomId }));
    this.#free.delete(bedroomId);
    this.#free.add(journey.from);
  }
}

function journeyOf(settlement: Settlement): Journey[] {
  const { guest, origin, bedroomId } = settlement;
  return origin !== null && origin.id !== bedroomId ? [{ guestId: guest.id, from: origin.id, to: bedroomId }] : [];
}
