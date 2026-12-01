import { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { AssignAction } from "./plan.ts";
import { satisfactionsIn } from "./satisfaction.ts";
import { Stay } from "./stay.ts";
import { Effects, type Effect } from "./values/effects.ts";
import { Money } from "./values/money.ts";

/** What a friend can give a Suspicious Parcel: `PARCEL_TASTES` and `PARCEL_EFFECTS` of the remake. */
const PARCEL_TASTES: readonly Effect[] = ["neighborhood", "humidity", "heat", "noise", "smells", "food"];
const PARCEL_EFFECTS: readonly Effect[] = ["humidity", "heat", "noise", "smells", "food"];
const SUGGESTED_PARCEL_ID = "suggested-parcel";

export type ParcelSuggestion = {
  bedroomId: string;
  emits: Effect;
  likes: Effect[];
  dislikes: Effect[];
  nightGain: Money;
};

type Tastes = { likes: Effect[]; dislikes: Effect[] };

/**
 * The parcel a friend should send: in the free bedroom and with the effect
 * that raise one night of the hotel the most. None when no parcel would.
 *
 * @spec parcel.best-suggestion
 * @spec parcel.no-suggestion
 */
export function bestParcel(hotel: Hotel): ParcelSuggestion | null {
  const tonight = Outcome.of(hotel, []).nightValue;
  let best: { bedroomId: string; emits: Effect; nightGain: Money } | null = null;
  for (const bedroom of [...hotel.freeBedrooms()].sort((first, second) => (first.id < second.id ? -1 : 1))) {
    for (const effect of PARCEL_EFFECTS) {
      const nightGain = Outcome.of(withParcel(hotel, effect, NO_TASTES), [placement(bedroom.id)]).nightValue.minus(tonight);
      if (!best || nightGain.isGreaterThan(best.nightGain)) best = { bedroomId: bedroom.id, emits: effect, nightGain };
    }
  }
  if (!best || !best.nightGain.isGreaterThan(Money.ZERO)) return null;
  return { ...best, ...happiestTastes(hotel, best.bedroomId, best.emits) };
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
