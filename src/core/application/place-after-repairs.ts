import type { AssignAction } from "../domain/plan.ts";
import { messageOf } from "./failure-message.ts";
import type { HotelGateway } from "./hotel-gateway.ts";

/** A placement left behind: the guest no longer waits (no reason), or the game kept refusing it. */
export type AbandonedPlacement = { action: AssignAction; reason: string | null };

export type PlacementsAfterRepairs = {
  placed: readonly AssignAction[];
  abandoned: readonly AbandonedPlacement[];
  /** Still waiting for their repair when the waiting was stopped. */
  stillWaiting: readonly AssignAction[];
};

/** How many times a refused placement is sent before it is given up. */
const TRIES = 3;

/**
 * Sends the placements deferred by a repair once the repair is over:
 * after each pause, the hotel is read again and every guest whose bedroom is
 * no longer under repair is placed. A pause that answers `false` stops the
 * waiting.
 *
 * @spec apply.after-repair
 */
export async function placeAfterRepairs(
  gateway: HotelGateway,
  placements: readonly AssignAction[],
  pause: () => Promise<boolean>,
): Promise<PlacementsAfterRepairs> {
  const placed: AssignAction[] = [];
  const abandoned: AbandonedPlacement[] = [];
  const refusals = new Map<AssignAction, number>();
  let waiting = [...placements];
  while (waiting.length > 0 && (await pause())) {
    const hotel = await gateway.snapshot();
    const next: AssignAction[] = [];
    for (const placement of waiting) {
      if (!hotel.waitingGuests.some(guest => guest.id === placement.guestId)) {
        abandoned.push({ action: placement, reason: null });
      } else if (hotel.bedroom(placement.bedroomId).isUnderRepair()) {
        next.push(placement);
      } else {
        try {
          await gateway.execute(placement);
          placed.push(placement);
        } catch (refusal) {
          const tries = (refusals.get(placement) ?? 0) + 1;
          refusals.set(placement, tries);
          if (tries < TRIES) next.push(placement);
          else abandoned.push({ action: placement, reason: messageOf(refusal) });
        }
      }
    }
    waiting = next;
  }
  return { placed, abandoned, stillWaiting: waiting };
}
