import { mayAttend } from "./attention.ts";
import type { Hotel } from "./hotel.ts";
import type { Outcome } from "./objective.ts";
import { AssignAction, AttendAction, EquipAction, ReceptionAction, RepairAction, UseAction, type Action } from "./plan.ts";
import { mayRepair } from "./repair.ts";

/** One thing a staff member from the hall can do, and how to fit it in a plan. */
type Gesture = { gain: number; fittedTo: (outcome: Outcome) => Outcome | null };

/**
 * What the staff do once the guests are placed and the equipment installed.
 * First, each bedroom already under repair gets the best guest of the
 * queue. Then each idle staff member gets one gesture: attentions, a repair
 * before a guest the plan places in a damaged bedroom, or a repair of an
 * empty bedroom for the best guest left waiting. Each gesture is priced on
 * its own, then they are kept, best first, as long as one still adds to the
 * plan.
 *
 * @spec attend.best-expected
 * @spec attend.idle-staff
 * @spec attend.too-late
 * @spec repair.value
 * @spec repair.idle-staff
 * @spec repair.deferred-placement
 */
export function withStaffWork(outcome: Outcome): Outcome {
  let best = withQueueInBedroomsUnderRepair(outcome);
  if (best.reached.availableStaff() === 0) return best;
  const worthwhile = gesturesFor(best)
    .filter(gesture => gesture.gain > 0)
    .toSorted((first, second) => second.gain - first.gain);
  for (const gesture of worthwhile) {
    if (best.reached.availableStaff() === 0) break;
    const candidate = gesture.fittedTo(best);
    if (candidate && candidate.value.isGreaterThan(best.value)) best = candidate;
  }
  return best;
}

/**
 * The plan ends by sending back to the reception the staff members it
 * leaves idle in the hall, as long as the reception has seats.
 *
 * @spec staff.back-to-reception
 */
export function withIdleStaffBackAtReception(outcome: Outcome): Outcome {
  let sentBack = outcome;
  while (sentBack.reached.canSendIdleStaffToReception()) sentBack = sentBack.then(new ReceptionAction());
  return sentBack;
}

function withQueueInBedroomsUnderRepair(outcome: Outcome): Outcome {
  return outcome.reached.bedrooms
    .filter(bedroom => bedroom.awaitsGuestAfterRepair())
    .reduce((filling, bedroom) => withBestGuestIn(bedroom.id, filling) ?? filling, outcome);
}

/** Every gesture open to one staff member, each priced as if it were the only one. */
function gesturesFor(outcome: Outcome): Gesture[] {
  const reached = outcome.reached;
  const priced = (fittedTo: (outcome: Outcome) => Outcome | null): Gesture => {
    const fitted = fittedTo(outcome);
    return { gain: fitted ? fitted.value.minus(outcome.value).amount : 0, fittedTo };
  };
  const attentions = reached.occupiedBedrooms().map(bedroom =>
    priced(current => (mayAttend(current.reached.bedroom(bedroom.id), current.reached) ? current.then(new AttendAction(bedroom.id)) : null)),
  );
  const beforeGuests = outcome.actions.flatMap(action => (action instanceof AssignAction ? [priced(current => repairedBefore(action, current))] : []));
  const emptyRepairs = reached.bedrooms
    .filter(bedroom => reached.waitingGuests.length > 0 && mayRepair(bedroom, reached))
    .map(bedroom => priced(current => repairedForBestGuest(bedroom.id, current)));
  return [...attentions, ...beforeGuests, ...emptyRepairs];
}

/** The repair, sent just before the guest the plan places there. */
function repairedBefore(placement: AssignAction, outcome: Outcome): Outcome | null {
  const bedroomId = placement.bedroomId;
  const bedroom = outcome.reached.bedroom(bedroomId);
  if (!outcome.actions.includes(placement) || bedroom.guest?.id !== placement.guestId) return null;
  if (outcome.actions.some(action => touches(action, bedroomId) && action !== placement)) return null;
  if (!mayRepair(bedroom.withGuest(null), outcome.reached)) return null;
  const repair = new RepairAction({ bedroom: bedroomId, points: bedroom.damage.points });
  const repaired = outcome.then(repair);
  const actions = outcome.actions.flatMap(action => (action === placement ? [repair, placement] : [action]));
  return outcome.rearrangedTo(repaired.reached, actions);
}

/** The repair of an empty bedroom, and the guest of the queue it helps most. */
function repairedForBestGuest(bedroomId: string, outcome: Outcome): Outcome | null {
  const bedroom = outcome.reached.bedroom(bedroomId);
  if (!mayRepair(bedroom, outcome.reached)) return null;
  return withBestGuestIn(bedroomId, outcome.then(new RepairAction({ bedroom: bedroomId, points: bedroom.damage.points })));
}

/** The guest of the queue worth most in this bedroom under repair, placed at its end; null if none is worth it. */
function withBestGuestIn(bedroomId: string, outcome: Outcome): Outcome | null {
  let best: Outcome | null = null;
  for (const guest of outcome.reached.waitingGuests) {
    const candidate = outcome.then(new AssignAction({ guest: guest.id, bedroom: bedroomId }));
    if (candidate.value.isGreaterThan((best ?? outcome).value)) best = candidate;
  }
  return best;
}

function touches(action: Action, bedroomId: string): boolean {
  return (action instanceof EquipAction || action instanceof UseAction || action instanceof AttendAction) && action.bedroomId === bedroomId;
}
