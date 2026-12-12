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
  const free = new Set(freeBedrooms.map(bedroom => bedroom.id));
  const moves: MoveAction[] = [];
  const move = (guestId: string, from: string, to: string) => {
    moves.push(new MoveAction({ guest: guestId, bedroom: to }));
    free.delete(to);
    free.add(from);
  };
  let pending = settled.flatMap(journeyOf);
  while (pending.length > 0) {
    const ready = pending.find(journey => free.has(journey.to));
    if (ready) {
      move(ready.guestId, ready.from, ready.to);
      pending = pending.filter(journey => journey !== ready);
      continue;
    }
    const [stuckInACycle, ...others] = pending;
    const buffer = [...free].toSorted()[0]!;
    move(stuckInACycle!.guestId, stuckInACycle!.from, buffer);
    pending = [{ ...stuckInACycle!, from: buffer }, ...others];
  }
  return moves;
}

function journeyOf(settlement: Settlement): Journey[] {
  const { guest, origin, bedroomId } = settlement;
  return origin !== null && origin.id !== bedroomId ? [{ guestId: guest.id, from: origin.id, to: bedroomId }] : [];
}
