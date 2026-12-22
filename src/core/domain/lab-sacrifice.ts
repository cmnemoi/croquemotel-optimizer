import { attentionCost } from "./attention.ts";
import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { SacrificeAction, type Action } from "./plan.ts";
import { repairPriceOf } from "./repair.ts";
import { GameHour } from "./values/game-hour.ts";
import { Money } from "./values/money.ts";

const HOURS_PER_DAY = 24;
/** `LAB_FEAR_MAX_SPARE`: at its last tier, Cellule capitonnée spares 66 % of the witnesses. */
const MOST_SPARED = 0.66;

/**
 * The sacrifices to add after the plan: each free Institute takes a guest
 * the plan leaves in the queue, except those a bedroom freed before
 * midnight could still welcome. None before the Consortium's tax is covered.
 *
 * @spec lab.tax-first
 * @spec lab.sacrifice-unplaced
 * @spec lab.keeps-for-tonight
 */
export function sacrificesAfter(hotel: Hotel, actions: readonly Action[]): SacrificeAction[] {
  if (!coversTax(hotel, actions)) return [];
  const reached = hotel.after(actions);
  const unplaced = reached.waitingGuests.filter(guest => !guest.isParcel());
  const sacrificed = byPriority(unplaced.slice(bedroomsFreedBeforeMidnight(reached)));
  const freeLabs = reached.labs.filter(lab => lab.isFreeAt(reached.now));
  return freeLabs.flatMap((lab, index) => {
    const guest = sacrificed[index];
    return guest ? [new SacrificeAction({ guest: guest.id, lab: lab.id })] : [];
  });
}

/** Whether the till still covers the Consortium's next tax once the plan's staff are paid. */
function coversTax(hotel: Hotel, actions: readonly Action[]): boolean {
  return hotel.moneyAfterTax !== null && !staffCostsOf(hotel, actions).isGreaterThan(hotel.moneyAfterTax);
}

function staffCostsOf(hotel: Hotel, actions: readonly Action[]): Money {
  return Money.sum(
    actions.map(action => {
      if (action.kind === "repair") return repairPriceOf(hotel.bedroom(action.bedroomId), hotel, action.points);
      if (action.kind === "attend") return attentionCost(hotel.research);
      return Money.ZERO;
    }),
  );
}

/** Abominations first, as they count double; then from the back of the queue. */
function byPriority(guests: readonly Guest[]): Guest[] {
  const fromTheBack = guests.toReversed();
  return [...fromTheBack.filter(isAbomination), ...fromTheBack.filter(guest => !isAbomination(guest))];
}

function isAbomination(guest: Guest): boolean {
  return guest.family === "abomination";
}

function bedroomsFreedBeforeMidnight(hotel: Hotel): number {
  const midnight = GameHour.of((Math.floor(hotel.now.hours / HOURS_PER_DAY) + 1) * HOURS_PER_DAY);
  return hotel.bedrooms.filter(bedroom => freesBetween(bedroom, hotel.now, midnight)).length;
}

function freesBetween(bedroom: Bedroom, now: GameHour, midnight: GameHour): boolean {
  const freedAt = bedroom.guest ? bedroom.guest.stay.departure : (bedroom.repairEnd ?? bedroom.constructionEnd);
  return freedAt !== null && freedAt.isAfter(now) && midnight.isAfter(freedAt);
}

/**
 * What each sacrifice of the plan costs the stay: the value lost to the
 * other guests' trouble, on average over those Cellule capitonnée spares.
 *
 * @spec lab.witnesses
 */
export function sacrificeCostsIn(hotel: Hotel, actions: readonly Action[]): ReadonlyMap<string, Money> {
  const witnessesUpset = 1 - hotel.research.ratioOf("paddedCell") * MOST_SPARED;
  return new Map(
    actions.flatMap((action, index) => {
      if (action.kind !== "sacrifice") return [];
      const before = Outcome.of(hotel, actions.slice(0, index)).value;
      const after = Outcome.of(hotel, actions.slice(0, index + 1)).value;
      return [[action.guestId, Money.of(before.minus(after).amount * witnessesUpset)]];
    }),
  );
}
