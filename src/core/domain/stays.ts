import { ATTENTION_BONUS } from "./attention.ts";
import type { Bedroom } from "./bedroom.ts";
import { explosionOf, isSaturatedBomb } from "./departure.ts";
import type { Equipment } from "./equipment.ts";
import { paymentOf } from "./gain.ts";
import type { Hotel } from "./hotel.ts";
import { satisfactionAmong, screamingHysterics, screamsHeardBy } from "./satisfaction.ts";
import { Damage } from "./values/damage.ts";
import { Money } from "./values/money.ts";
import type { Satisfaction } from "./values/satisfaction.ts";

const MATTRESS_BONUS = 1;
const FIREWORKS_BONUS = 6;
const FIREWORKS_DAMAGE = 3;

/** How a guest's stay ends: the bedroom and satisfaction they leave with. */
export type Departure = {
  bedroom: Bedroom;
  satisfaction: Satisfaction;
  /** A saturated Bomb blows up before leaving. */
  explodes: boolean;
  /** Equipment taken away at midnight by Fireworks, their own aside. */
  lostAtNight: readonly Equipment[];
};

export type StaysForecast = {
  /** What every guest feels now, before any midnight. */
  satisfactionsNow: ReadonlyMap<string, Satisfaction>;
  revenue: Money;
  departures: readonly Departure[];
};

/** One lodged guest, from now to their departure. */
type GuestStay = {
  guestId: string;
  satisfactionNow: Satisfaction;
  /** Midnights the guest is expected to pay at, read from now: an explosion cuts them short. */
  plannedMidnights: number;
  revenue: Money;
  departure: Departure;
  /** The same stay if the attentions under way succeed: +1 from the first payment after they end. */
  attended?: GuestStay;
};

/** A Hysteric, and what she would feel with nobody screaming, at each midnight from now. */
type CalmHysteric = { guestId: string; satisfactions: readonly Satisfaction[] };

/** Who screams at each midnight, now first; past the last one, nothing changes any more. */
type Screams = readonly ReadonlySet<string>[];

/**
 * Every stay, night by night, until the last guest leaves. The hotel is
 * known to stay as it is, except for what the night items do to their own
 * bedroom: each midnight, they act, then every guest still there pays.
 * The departure pays with the satisfaction of the last midnight.
 *
 * A guest's stay only reads their bedroom, its neighbours and the screams of
 * the Hysterics, so the evaluation keeps each stay and, after a change,
 * works out again only the bedrooms the change can reach.
 *
 * @spec stay.payments
 * @spec stay.night-items-before-payment
 * @spec stay.departure-payment
 * @spec objective.known-consequences
 * @spec objective.instant-t
 */
export class StaysEvaluation {
  readonly hotel: Hotel;
  /**
   * The bedrooms worked out again since the evaluation this one was derived
   * from, or null when everything was: their stays may have changed, the
   * others' have not.
   */
  readonly reworked: ReadonlySet<string> | null;
  /** By bedroom id: what each Hysteric would feel with nobody screaming, at each midnight. */
  readonly #calm: ReadonlyMap<string, CalmHysteric>;
  readonly #screams: Screams;
  /** By bedroom id. */
  readonly #stays: ReadonlyMap<string, GuestStay>;
  #forecast: StaysForecast | null = null;

  private constructor(hotel: Hotel, reworked: ReadonlySet<string> | null, calm: ReadonlyMap<string, CalmHysteric>, screams: Screams, stays: ReadonlyMap<string, GuestStay>) {
    this.hotel = hotel;
    this.reworked = reworked;
    this.#calm = calm;
    this.#screams = screams;
    this.#stays = stays;
  }

  static of(hotel: Hotel): StaysEvaluation {
    return StaysEvaluation.#evaluated(hotel, new Set(hotel.bedrooms.map(bedroom => bedroom.id)), null);
  }

  /** The same evaluation for a hotel that differs from this one by a few bedrooms. */
  after(next: Hotel): StaysEvaluation {
    const changed = this.#changedBedrooms(next);
    if (changed === null) return StaysEvaluation.of(next);
    if (changed.length === 0) return new StaysEvaluation(next, new Set(), this.#calm, this.#screams, this.#stays);
    return StaysEvaluation.#evaluated(next, reachedBy(changed, next), this);
  }

  /** The stay of the guest lodged in this bedroom. */
  stayIn(bedroomId: string): { revenue: Money; satisfactionNow: Satisfaction; departure: Departure; attended?: { revenue: Money; departure: Departure } } {
    const stay = this.#stays.get(bedroomId);
    if (!stay) throw new Error(`Nobody stays in ${bedroomId}`);
    return stay;
  }

  get forecast(): StaysForecast {
    this.#forecast ??= this.#forecastOfStays();
    return this.#forecast;
  }

  #forecastOfStays(): StaysForecast {
    const stays = this.hotel.occupiedBedrooms().map(bedroom => this.#stays.get(bedroom.id)!);
    return {
      satisfactionsNow: new Map(stays.map(stay => [stay.guestId, stay.satisfactionNow])),
      revenue: Money.sum(stays.map(stay => stay.revenue)),
      departures: stays.map(stay => stay.departure),
    };
  }

  /** Null when the change reaches the whole hotel: another clock, research or layout. */
  #changedBedrooms(next: Hotel): Bedroom[] | null {
    const before = this.hotel;
    if (next.now !== before.now || next.research !== before.research || next.level !== before.level) return null;
    return next.bedroomsChangedSince(before);
  }

  /**
   * Works out again the bedrooms in `dirty`, and keeps the rest from
   * `previous`; everything when the screams change, since everybody hears
   * them.
   */
  static #evaluated(hotel: Hotel, dirty: ReadonlySet<string>, previous: StaysEvaluation | null): StaysEvaluation {
    const occupiedDirty = [...dirty].map(id => hotel.bedroom(id)).filter(bedroom => bedroom.guest !== null);
    const hystericsDirty = occupiedDirty.filter(bedroom => bedroom.guest!.isHysteric());

    const calm = new Map(previous ? previous.#calm : []);
    for (const id of dirty) calm.delete(id);
    const calmNow = new Map([...calm].map(([id, hysteric]) => [id, { id: hysteric.guestId, satisfaction: calmSatisfactionAt(hysteric, 0) }]));
    for (const bedroom of hystericsDirty) {
      calmNow.set(bedroom.id, { id: bedroom.guest!.id, satisfaction: satisfactionAmong(bedroom, hotel.neighboursOf(bedroom), hotel, 0) });
    }
    const screamsNow = screamingHysterics([...calmNow.values()]);
    if (previous && !sameScreamers(screamsNow, screamersAt(previous.#screams, 0))) return StaysEvaluation.of(hotel);

    const plannedDirty = new Map(occupiedDirty.map(bedroom => [bedroom.id, plannedMidnightsIn(bedroom, hotel, screamsNow)]));
    const night = new NightNeighbourhood(hotel, id => plannedDirty.get(id) ?? previous!.#stays.get(id)!.plannedMidnights);

    for (const bedroom of hystericsDirty) {
      calm.set(bedroom.id, { guestId: bedroom.guest!.id, satisfactions: night.calmSatisfactions(bedroom, plannedDirty.get(bedroom.id)!) });
    }
    const screams = screamsByMidnight([...calm.values()]);
    if (previous && !sameScreams(screams, previous.#screams)) return StaysEvaluation.of(hotel);

    const stays = new Map(previous ? previous.#stays : []);
    for (const id of dirty) stays.delete(id);
    for (const bedroom of occupiedDirty) stays.set(bedroom.id, night.stayOf(bedroom, screams));
    return new StaysEvaluation(hotel, previous ? dirty : null, calm, screams, stays);
  }
}

/** The midnights the guest is expected to pay at: all those before their departure, or before their explosion. */
function plannedMidnightsIn(bedroom: Bedroom, hotel: Hotel, screamsNow: ReadonlySet<string>): number {
  const guest = bedroom.guest!;
  if (guest.family === "bomb") {
    const satisfaction = satisfactionAmong(bedroom, hotel.neighboursOf(bedroom), hotel, screamsHeardBy(guest.id, screamsNow));
    const explosion = explosionOf(guest, satisfaction, hotel.now);
    if (explosion) return hotel.now.midnightsUntil(explosion);
  }
  const departurePayment = 1;
  return guest.paymentsLeftAt(hotel.now) - departurePayment;
}

/**
 * The bedrooms whose stay a change can alter: the changed ones and their
 * neighbours. Fireworks reach no further: they matter to the neighbours only
 * by taking an isolation away, and an isolated bedroom hears no neighbour
 * that could decide whether its guest is still there to light them.
 */
function reachedBy(changed: readonly Bedroom[], hotel: Hotel): Set<string> {
  const reached = new Set<string>();
  for (const bedroom of changed) {
    reached.add(bedroom.id);
    for (const neighbour of hotel.neighboursOf(bedroom)) reached.add(neighbour.id);
  }
  return reached;
}

/** What the bedrooms look like at each midnight, as far as their neighbours are concerned. */
class NightNeighbourhood {
  readonly #hotel: Hotel;
  readonly #planned: (bedroomId: string) => number;

  constructor(hotel: Hotel, planned: (bedroomId: string) => number) {
    this.#hotel = hotel;
    this.#planned = planned;
  }

  /** What a Hysteric feels with nobody screaming, from now to the midnight after which nothing around her changes. */
  calmSatisfactions(bedroom: Bedroom, plannedMidnights: number): Satisfaction[] {
    const calm: Satisfaction[] = [];
    let own = bedroom;
    for (let midnight = 0; midnight <= Math.max(1, plannedMidnights); midnight++) {
      if (midnight >= 1 && midnight <= plannedMidnights) own = withNightItemsPlayed(own).bedroom;
      calm.push(satisfactionAmong(own, this.#neighboursAt(bedroom, midnight), this.#hotel, 0));
    }
    return calm;
  }

  /**
   * The stay, and for a guest being attended to, the stay should the
   * attentions succeed. The Hysterics' screams ignore that uncertain +1.
   *
   * @spec attend.expected-value
   * @spec attend.ongoing
   */
  stayOf(bedroom: Bedroom, screams: Screams): GuestStay {
    const stay = this.#stayOf(bedroom, screams, null);
    const end = bedroom.guest!.attentionEndsAt;
    if (!end) return stay;
    return { ...stay, attended: this.#stayOf(bedroom, screams, this.#hotel.now.midnightsUntil(end) + 1) };
  }

  /** `attendedFrom`: the first midnight whose payment the +1 of the attentions reaches; past the last one, the departure's. */
  #stayOf(bedroom: Bedroom, screams: Screams, attendedFrom: number | null): GuestStay {
    const guest = bedroom.guest!;
    const research = this.#hotel.research;
    const heardAt = (midnight: number) => screamsHeardBy(guest.id, screamersAt(screams, midnight));
    const neighbours = this.#hotel.neighboursOf(bedroom);
    const satisfactionNow = satisfactionAmong(bedroom, neighbours, this.#hotel, heardAt(0));
    const explosion = explosionOf(guest, satisfactionNow, this.#hotel.now);
    const plannedMidnights = this.#planned(bedroom.id);
    // With no overnight changes every midnight and the departure pay alike.
    // Neighbours can change what reaches this room only by losing isolation.
    if (plannedMidnights > 0 && guest.family !== "bomb" && attendedFrom === null && screams.length === 1 &&
        !bedroom.has("mattress") && !bedroom.has("fireworks") &&
        !neighbours.some(other => other.isIsolated() && other.has("fireworks"))) {
      return {
        guestId: guest.id, satisfactionNow, plannedMidnights,
        revenue: paymentOf(guest, bedroom, satisfactionNow, research).times(plannedMidnights + 1),
        departure: { bedroom, satisfaction: satisfactionNow, explodes: false, lostAtNight: [] },
      };
    }
    let explodes = explosion !== null;
    let own = bedroom;
    let satisfaction = satisfactionNow;
    let revenue = Money.ZERO;
    const lostAtNight: Equipment[] = [];
    for (let midnight = 1; midnight <= plannedMidnights; midnight++) {
      const played = withNightItemsPlayed(own);
      own = played.bedroom;
      if (midnight === attendedFrom) own = own.withGuestBonus(ATTENTION_BONUS);
      lostAtNight.push(...played.lost);
      satisfaction = satisfactionAmong(own, this.#neighboursAt(bedroom, midnight), this.#hotel, heardAt(midnight));
      revenue = revenue.plus(paymentOf(own.guest!, own, satisfaction, research));
      if (!explodes && isSaturatedBomb(own.guest!, satisfaction)) {
        explodes = true;
        break;
      }
    }
    const attentionsOnlyReachDeparture = attendedFrom !== null && attendedFrom > plannedMidnights;
    if (!explodes && attentionsOnlyReachDeparture) {
      own = own.withGuestBonus(ATTENTION_BONUS);
      satisfaction = satisfactionAmong(own, this.#neighboursAt(bedroom, plannedMidnights), this.#hotel, heardAt(plannedMidnights));
    }
    if (!explodes) revenue = revenue.plus(paymentOf(own.guest!, own, satisfaction, research));
    return { guestId: guest.id, satisfactionNow, plannedMidnights, revenue, departure: { bedroom: own, satisfaction, explodes, lostAtNight } };
  }

  /**
   * Only Fireworks change a bedroom for its neighbours, by taking its
   * isolation away at the first midnight its guest is still there.
   */
  #neighboursAt(bedroom: Bedroom, midnight: number): Bedroom[] {
    return this.#hotel.neighboursOf(bedroom).map(neighbour => {
      const firedAway = midnight >= 1 && neighbour.has("fireworks") && neighbour.guest !== null && this.#planned(neighbour.id) >= 1;
      return firedAway ? withNightItemsPlayed(neighbour).bedroom : neighbour;
    });
  }
}

function screamsByMidnight(hysterics: readonly CalmHysteric[]): Screams {
  const lastMidnight = Math.max(0, ...hysterics.map(hysteric => hysteric.satisfactions.length - 1));
  return Array.from({ length: lastMidnight + 1 }, (_, midnight) =>
    screamingHysterics(hysterics.map(hysteric => ({ id: hysteric.guestId, satisfaction: calmSatisfactionAt(hysteric, midnight) }))),
  );
}

/** Past the last midnight worked out, nothing around her changes any more. */
function calmSatisfactionAt(hysteric: CalmHysteric, midnight: number): Satisfaction {
  return hysteric.satisfactions[Math.min(midnight, hysteric.satisfactions.length - 1)]!;
}

/** Past the last midnight worked out, the same Hysterics keep screaming. */
function screamersAt(screams: Screams, midnight: number): ReadonlySet<string> {
  return screams[Math.min(midnight, screams.length - 1)]!;
}

function sameScreams(some: Screams, others: Screams): boolean {
  const length = Math.max(some.length, others.length);
  for (let midnight = 0; midnight < length; midnight++) {
    if (!sameScreamers(screamersAt(some, midnight), screamersAt(others, midnight))) return false;
  }
  return true;
}

function sameScreamers(some: ReadonlySet<string>, others: ReadonlySet<string>): boolean {
  return some.size === others.size && [...some].every(id => others.has(id));
}

/**
 * `playNightItem`: the Matelalala adds a point every night; the Fireworks
 * add six, then damage the bedroom by three points and take all its
 * equipment away, themselves included.
 *
 * @spec item.mattress
 * @spec item.fireworks
 */
function withNightItemsPlayed(bedroom: Bedroom): { bedroom: Bedroom; lost: readonly Equipment[] } {
  let played = bedroom;
  let lost: readonly Equipment[] = [];
  if (played.has("mattress")) played = played.withGuestBonus(MATTRESS_BONUS);
  if (played.has("fireworks")) {
    lost = played.equipment.filter(equipment => equipment !== "fireworks");
    played = played.withGuestBonus(FIREWORKS_BONUS).withDamageAndNoEquipment(Damage.boundedFrom(played.damage.points + FIREWORKS_DAMAGE));
  }
  return { bedroom: played, lost };
}
