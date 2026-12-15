import { SearchTime } from "./search-time.ts";
import { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { PARCEL_CEILING, parcelsWaitingIn } from "./parcel.ts";
import { AssignAction } from "./plan.ts";
import { satisfactionsIn } from "./satisfaction.ts";
import { searchBestPlan } from "./search.ts";
import { DEFAULT_MOVE_CAP, type SearchOptions } from "./search-options.ts";
import { sortedById } from "./stable-order.ts";
import { Stay } from "./stay.ts";
import { Effects, EVERY_EFFECT, type Effect } from "./values/effects.ts";
import { Money } from "./values/money.ts";

/** What a friend can give a Suspicious Parcel: `PARCEL_TASTES` and `PARCEL_EFFECTS` of the remake. */
const PARCEL_TASTES = EVERY_EFFECT;
const PARCEL_EFFECTS: readonly Effect[] = ["humidity", "heat", "noise", "smells", "food"];
const SUGGESTED_PARCEL_ID = "suggested-parcel";
/** Advice is hypothetical: it should try every effect, not spend the remaining budget proving a single rebuilt plan. */
const MAX_HYPOTHETICAL_DISPOSITIONS = 1_000;

export type ParcelSuggestion = {
  bedroomId: string;
  emits: Effect;
  likes: Effect[];
  dislikes: Effect[];
  /** Waiting guests that a plan rebuilt around the parcel would place. */
  unlockedGuestIds: string[];
  gain: Money;
};

/** The parcel to suggest, and whether the budget let every rebuilt plan be tried. */
export type ParcelAdvice = { suggestion: ParcelSuggestion | null; triedEveryEffect: boolean };

type Tastes = { likes: Effect[]; dislikes: Effect[] };

/**
 * The parcel a friend should send: the better of the one that fits the
 * proposed plan and the one that would let waiting guests be placed. At equal
 * gain, the one that needs no other plan.
 *
 * @spec parcel.unlocks-waiting
 */
export function idealParcel(hotel: Hotel, proposed: Outcome, time: SearchTime, options: SearchOptions = { moveCap: DEFAULT_MOVE_CAP }): ParcelAdvice {
  const fittingPlan = bestParcel(hotel.after(proposed.actions));
  const { suggestion: unlockingQueue, triedEveryEffect } = parcelUnlockingQueue(hotel, proposed, time, options);
  const unlockingGainsMore = unlockingQueue !== null && (!fittingPlan || unlockingQueue.gain.isGreaterThan(fittingPlan.gain));
  return { suggestion: unlockingGainsMore ? unlockingQueue : fittingPlan, triedEveryEffect };
}

/**
 * The parcel a friend should send: in the free bedroom and with the effect
 * that raise the stay value of the hotel the most. None when no parcel would.
 *
 * @spec parcel.best-suggestion
 * @spec parcel.no-suggestion
 * @spec parcel.reception-ceiling
 */
function bestParcel(hotel: Hotel): ParcelSuggestion | null {
  if (parcelsWaitingIn(hotel) >= PARCEL_CEILING) return null;
  const withoutParcel = Outcome.of(hotel, []).value;
  let best: { bedroomId: string; emits: Effect; gain: Money } | null = null;
  for (const bedroom of sortedById(hotel.freeBedrooms())) {
    for (const effect of PARCEL_EFFECTS) {
      const gain = Outcome.of(withParcel(hotel, effect, NO_TASTES), [placement(bedroom.id)]).value.minus(withoutParcel);
      if (!best || gain.isGreaterThan(best.gain)) best = { bedroomId: bedroom.id, emits: effect, gain };
    }
  }
  if (!best || !best.gain.isGreaterThan(Money.ZERO)) return null;
  return { ...best, ...happiestTastes(hotel, best.bedroomId, best.emits), unlockedGuestIds: [] };
}

/**
 * The parcel that a plan rebuilt around it would use to place guests the
 * proposed plan leaves waiting, with its gain over the proposed plan. Only a
 * piece of advice: the proposed plan does not count on a parcel not there yet.
 *
 * @spec parcel.unlocks-waiting
 * @spec parcel.out-of-time
 * @spec search.budget
 */
function parcelUnlockingQueue(hotel: Hotel, proposed: Outcome, time: SearchTime, options: SearchOptions): ParcelAdvice {
  const afterProposed = hotel.after(proposed.actions);
  const leftWaiting = new Set(afterProposed.waitingGuests.map(guest => guest.id));
  if (leftWaiting.size === 0 || parcelsWaitingIn(afterProposed) >= PARCEL_CEILING) return { suggestion: null, triedEveryEffect: true };
  let best: { rebuilt: Outcome; emits: Effect; parcelPlacement: AssignAction; unlockedGuestIds: string[]; gain: Money } | null = null;
  let triedEveryEffect = true;
  const timeLeft = time.unshared();
  const hypotheticalOptions = { ...options, maxDispositions: Math.min(options.maxDispositions ?? MAX_HYPOTHETICAL_DISPOSITIONS, MAX_HYPOTHETICAL_DISPOSITIONS) };
  for (const effect of PARCEL_EFFECTS) {
    if (time.isOver()) {
      triedEveryEffect = false;
      break;
    }
    const rebuilt = searchBestPlan(withParcel(hotel, effect, NO_TASTES), timeLeft, hypotheticalOptions).best;
    const placements = rebuilt.actions.filter(action => action instanceof AssignAction);
    const parcelPlacement = placements.find(placement => placement.guestId === SUGGESTED_PARCEL_ID);
    const unlockedGuestIds = placements.map(placement => placement.guestId).filter(guestId => leftWaiting.has(guestId));
    const gain = rebuilt.value.minus(proposed.value);
    if (!parcelPlacement || unlockedGuestIds.length === 0 || !gain.isGreaterThan(best?.gain ?? Money.ZERO)) continue;
    best = { rebuilt, emits: effect, parcelPlacement, unlockedGuestIds, gain };
  }
  if (!best) return { suggestion: null, triedEveryEffect };
  const withoutParcel = hotel.after(best.rebuilt.actions.filter(action => action !== best.parcelPlacement));
  const suggestion = {
    bedroomId: best.parcelPlacement.bedroomId,
    emits: best.emits,
    ...happiestTastes(withoutParcel, best.parcelPlacement.bedroomId, best.emits),
    unlockedGuestIds: best.unlockedGuestIds,
    gain: best.gain,
  };
  return { suggestion, triedEveryEffect };
}

const NO_TASTES: Tastes = { likes: [], dislikes: [] };

/**
 * Its tastes bring nothing, since a parcel never pays; they keep it as happy
 * as possible, because a guest leaving at 0 destroys their bedroom.
 *
 * @spec parcel.own-tastes
 */
function happiestTastes(hotel: Hotel, bedroomId: string, emits: Effect): Tastes {
  let best: { tastes: Tastes; satisfaction: number } | null = null;
  for (const tastes of everyTastePair()) {
    const after = withParcel(hotel, emits, tastes).after([placement(bedroomId)]);
    const satisfaction = satisfactionsIn(after).get(SUGGESTED_PARCEL_ID)!.value;
    if (!best || satisfaction > best.satisfaction) best = { tastes, satisfaction };
  }
  return best!.tastes;
}

/** Two distinct tastes, each liked or disliked, in a stable order. */
function everyTastePair(): Tastes[] {
  const pairs: Tastes[] = [];
  PARCEL_TASTES.forEach((first, index) => {
    for (const second of PARCEL_TASTES.slice(index + 1)) {
      pairs.push({ likes: [first, second], dislikes: [] });
      pairs.push({ likes: [first], dislikes: [second] });
      pairs.push({ likes: [second], dislikes: [first] });
      pairs.push({ likes: [], dislikes: [first, second] });
    }
  });
  return pairs;
}

function withParcel(hotel: Hotel, emits: Effect, tastes: Tastes): Hotel {
  return hotel.withWaitingGuest(
    new Guest({
      id: SUGGESTED_PARCEL_ID,
      stay: Stay.waiting(1),
      family: "parcel",
      isVip: false,
      likes: Effects.of(...tastes.likes),
      dislikes: Effects.of(...tastes.dislikes),
      emits: Effects.of(emits),
      masteryBonus: 0,
      bonus: 0,
      troubles: 0,
      movePenalty: 0,
    }),
  );
}

function placement(bedroomId: string): AssignAction {
  return new AssignAction({ guest: SUGGESTED_PARCEL_ID, bedroom: bedroomId });
}
