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
