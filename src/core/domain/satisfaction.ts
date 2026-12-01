import { effectsEmittedBy } from "./equipment.ts";
import type { Bedroom, Guest, HotelSnapshot } from "./hotel.ts";
import type { Effect } from "./values/effects.ts";
import { RawScore } from "./values/raw-score.ts";
import type { Satisfaction } from "./values/satisfaction.ts";

const BASE = 3;
const VIP_BASE = 1;
const LIKED_PRESENT = 2;
const LIKED_ABSENT = -3;
const DISLIKED_PRESENT = -3;
const DISLIKED_ABSENT = 2;
const ZOMBIE_JOY = 1;
const DAMAGE_COST = 1;
const VIP_DAMAGE_COST = 2;
const SCREAM_PENALTY = 3;
const SCREAM_THRESHOLD = 4;
const TASTES: readonly Effect[] = ["neighborhood", "humidity", "heat", "noise", "smells", "food"];

/** What every lodged guest feels, screams of the hysterics included. */
export function satisfactionsIn(hotel: HotelSnapshot): Map<string, Satisfaction> {
  const screamers = screamingHysterics(hotel);
  return new Map(
    occupiedBedrooms(hotel).map(([bedroom, guest]) => {
      const screamsHeard = screamers.size - (screamers.has(guest.id) ? 1 : 0);
      return [guest.id, satisfactionIn(bedroom, guest, hotel, screamsHeard)];
    }),
  );
}

/**
 * @spec hysteria.scream-threshold
 * @spec hysteria.cascade
 */
function screamingHysterics(hotel: HotelSnapshot): Set<string> {
  const calmSatisfactions = occupiedBedrooms(hotel)
    .filter(([, guest]) => guest.family === "hysteric")
    .map(([bedroom, guest]) => ({ id: guest.id, satisfaction: satisfactionIn(bedroom, guest, hotel, 0).value }));
  const screamers = new Set<string>();
  let someoneStartedScreaming = true;
  while (someoneStartedScreaming) {
    someoneStartedScreaming = false;
    for (const hysteric of calmSatisfactions) {
      const heard = hysteric.satisfaction - SCREAM_PENALTY * screamers.size;
      if (!screamers.has(hysteric.id) && heard <= SCREAM_THRESHOLD) {
        screamers.add(hysteric.id);
        someoneStartedScreaming = true;
      }
    }
  }
  return screamers;
}

function occupiedBedrooms(hotel: HotelSnapshot): Array<[Bedroom, Guest]> {
  return hotel.bedrooms.flatMap(bedroom => (bedroom.guest ? [[bedroom, bedroom.guest] as [Bedroom, Guest]] : []));
}

/** @spec satisfaction.clamp */
function satisfactionIn(bedroom: Bedroom, guest: Guest, hotel: HotelSnapshot, screamsHeard: number): Satisfaction {
  const neighbours = neighbouringGuests(bedroom, hotel);
  const terms = [
    baseOf(guest),
    guest.masteryBonus,
    tastesScore(guest, effectSources(bedroom, neighbours)),
    zombieJoy(neighbours),
    luxuryScore(guest, bedroom, hotel),
    /** @spec satisfaction.bonus @spec satisfaction.research-bonus @spec satisfaction.troubles @spec satisfaction.move-penalty */
    guest.bonus,
    hotel.research.satisfactionBonus,
    -guest.troubles,
    guest.movePenalty,
    -damageCost(guest, bedroom),
    /** @spec hysteria.penalty @spec hysteria.not-herself */
    -SCREAM_PENALTY * screamsHeard,
  ];
  return terms.reduce((total, term) => total.plus(RawScore.of(term)), RawScore.of(0)).bounded();
}

/** @spec satisfaction.base @spec satisfaction.vip-base @spec satisfaction.mastery-base */
function baseOf(guest: Guest): number {
  return guest.isVip ? VIP_BASE : BASE;
}

/**
 * @spec satisfaction.neighbor-effects
 * @spec isolation.blocks-incoming
 * @spec isolation.blocks-outgoing
 */
function neighbouringGuests(bedroom: Bedroom, hotel: HotelSnapshot): Guest[] {
  if (isIsolated(bedroom)) return [];
  return hotel.bedrooms
    .filter(other => isCrossNeighbour(bedroom, other) && !isIsolated(other))
    .flatMap(other => (other.guest ? [other.guest] : []));
}

function isIsolated(bedroom: Bedroom): boolean {
  return bedroom.equipment.includes("isolation");
}

function isCrossNeighbour(bedroom: Bedroom, other: Bedroom): boolean {
  const besideOnSameFloor = other.floor === bedroom.floor && Math.abs(other.position - bedroom.position) === 1;
  const rightAboveOrBelow = other.position === bedroom.position && Math.abs(other.floor - bedroom.floor) === 1;
  return besideOnSameFloor || rightAboveOrBelow;
}

/**
 * @spec satisfaction.no-self-effect
 * @spec satisfaction.equipment-effects
 * @spec isolation.own-equipment-works
 * @spec satisfaction.neighborhood
 * @spec satisfaction.ghost
 */
function effectSources(bedroom: Bedroom, neighbours: Guest[]): Effect[] {
  const fromEquipment = bedroom.equipment.flatMap(equipment => effectsEmittedBy(equipment).list());
  const fromNeighbours = neighbours.flatMap(neighbour => neighbour.emits.list());
  const neighbourhood = neighbours.filter(neighbour => neighbour.family !== "ghost").map(() => "neighborhood" as const);
  return [...fromEquipment, ...fromNeighbours, ...neighbourhood];
}

/**
 * @spec satisfaction.liked-present
 * @spec satisfaction.liked-absent
 * @spec satisfaction.disliked-present
 * @spec satisfaction.disliked-absent
 */
function tastesScore(guest: Guest, sources: Effect[]): number {
  return TASTES.reduce((score, taste) => {
    const count = sources.filter(source => source === taste).length;
    const liked = guest.likes.has(taste) ? (count > 0 ? LIKED_PRESENT * count : LIKED_ABSENT) : 0;
    const disliked = guest.dislikes.has(taste) ? (count > 0 ? DISLIKED_PRESENT * count : DISLIKED_ABSENT) : 0;
    return score + liked + disliked;
  }, 0);
}

/** @spec satisfaction.zombie-joy */
function zombieJoy(neighbours: Guest[]): number {
  return neighbours.filter(neighbour => neighbour.family === "zombie").length * ZOMBIE_JOY;
}

/** @spec satisfaction.vip-luxury */
function luxuryScore(guest: Guest, bedroom: Bedroom, hotel: HotelSnapshot): number {
  if (!guest.isVip) return 0;
  return isLuxury(bedroom, hotel) ? LIKED_PRESENT : LIKED_ABSENT;
}

function isLuxury(bedroom: Bedroom, hotel: HotelSnapshot): boolean {
  const lowestLuxuryLevel = hotel.level <= 3 ? 2 : 3;
  return bedroom.level.level >= lowestLuxuryLevel;
}

/** @spec satisfaction.damages @spec satisfaction.vip-damages */
function damageCost(guest: Guest, bedroom: Bedroom): number {
  return bedroom.damage.points * (guest.isVip ? VIP_DAMAGE_COST : DAMAGE_COST);
}
