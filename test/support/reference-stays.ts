import type { Bedroom } from "../../src/core/domain/bedroom.ts";
import { explosionOf, isSaturatedBomb } from "../../src/core/domain/departure.ts";
import type { Equipment } from "../../src/core/domain/equipment.ts";
import { paymentOf } from "../../src/core/domain/gain.ts";
import type { Hotel } from "../../src/core/domain/hotel.ts";
import { satisfactionsIn } from "../../src/core/domain/satisfaction.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Money } from "../../src/core/domain/values/money.ts";
import type { Satisfaction } from "../../src/core/domain/values/satisfaction.ts";

const MATTRESS_BONUS = 1;
const FIREWORKS_BONUS = 6;
const FIREWORKS_DAMAGE = 3;

/** How a guest's stay ends: the bedroom and satisfaction they leave with. */
type Departure = {
  bedroom: Bedroom;
  satisfaction: Satisfaction;
  /** A saturated Bomb blows up before leaving. */
  explodes: boolean;
  /** Equipment taken away at midnight by Fireworks, their own aside. */
  lostAtNight: readonly Equipment[];
};

type StaysForecast = {
  /** What every guest feels now, before any midnight. */
  satisfactionsNow: ReadonlyMap<string, Satisfaction>;
  revenue: Money;
  departures: readonly Departure[];
};

type Stay = {
  guestId: string;
  bedroomId: string;
  /** Midnights the guest still pays, the departure aside. */
  midnights: number;
  revenue: Money;
  satisfaction: Satisfaction;
  explodes: boolean;
  lostAtNight: Equipment[];
};

/**
 * The whole hotel simulated night by night, as the spec words it: the oracle
 * that the incremental evaluation of the core must always agree with.
 *
 * Every stay, night by night, until the last guest leaves. The hotel is
 * known to stay as it is, except for what the night items do to their own
 * bedroom: each midnight, they act, then every guest still there pays.
 * The departure pays with the satisfaction of the last midnight.
 *
 */
export function referenceForecast(hotel: Hotel): StaysForecast {
  let night = hotel;
  let satisfactions = satisfactionsIn(night);
  const satisfactionsNow = satisfactions;
  const stays: Stay[] = hotel.occupiedBedrooms().map(bedroom => {
    const guest = bedroom.guest!;
    const satisfaction = satisfactions.get(guest.id)!;
    const explosion = explosionOf(guest, satisfaction, hotel.now);
    const midnights = explosion ? hotel.now.midnightsUntil(explosion) : guest.paymentsLeftAt(hotel.now) - 1;
    return { guestId: guest.id, bedroomId: bedroom.id, midnights, revenue: Money.ZERO, satisfaction, explodes: explosion !== null, lostAtNight: [] };
  });
  const lastMidnight = Math.max(0, ...stays.map(stay => stay.midnights));
  for (let midnight = 1; midnight <= lastMidnight; midnight++) {
    const present = stays.filter(stay => midnight <= stay.midnights);
    const { hotel: afterItems, acted } = withNightItemsPlayed(night, present);
    night = afterItems;
    if (acted) satisfactions = satisfactionsIn(night);
    for (const stay of present) {
      const bedroom = night.bedroom(stay.bedroomId);
      stay.satisfaction = satisfactions.get(stay.guestId)!;
      stay.revenue = stay.revenue.plus(paymentOf(bedroom.guest!, bedroom, stay.satisfaction, night.research));
      if (!stay.explodes && isSaturatedBomb(bedroom.guest!, stay.satisfaction)) {
        stay.explodes = true;
        stay.midnights = midnight;
      }
    }
  }
  const departures = stays.map(stay => {
    const bedroom = night.bedroom(stay.bedroomId);
    if (!stay.explodes) stay.revenue = stay.revenue.plus(paymentOf(bedroom.guest!, bedroom, stay.satisfaction, night.research));
    return { bedroom, satisfaction: stay.satisfaction, explodes: stay.explodes, lostAtNight: stay.lostAtNight };
  });
  return { satisfactionsNow, revenue: Money.sum(stays.map(stay => stay.revenue)), departures };
}

/**
 * `playNightItem`: the Matelalala adds a point every night; the Fireworks
 * add six, then damage the bedroom by three points and take all its
 * equipment away, themselves included.
 *
 */
function withNightItemsPlayed(hotel: Hotel, present: readonly Stay[]): { hotel: Hotel; acted: boolean } {
  let night = hotel;
  let acted = false;
  for (const stay of present) {
    let bedroom = night.bedroom(stay.bedroomId);
    if (!bedroom.has("mattress") && !bedroom.has("fireworks")) continue;
    acted = true;
    if (bedroom.has("mattress")) bedroom = bedroom.withGuest(bedroom.guest!.withExtraBonus(MATTRESS_BONUS));
    if (bedroom.has("fireworks")) {
      stay.lostAtNight.push(...bedroom.equipment.filter(equipment => equipment !== "fireworks"));
      bedroom = bedroom
        .withGuest(bedroom.guest!.withExtraBonus(FIREWORKS_BONUS))
        .withDamageAndNoEquipment(Damage.boundedFrom(bedroom.damage.points + FIREWORKS_DAMAGE));
    }
    night = night.withBedroom(bedroom);
  }
  return { hotel: night, acted };
}
