import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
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
export function satisfactionsIn(hotel: Hotel): Map<string, Satisfaction> {
  const screamers = screamingHysterics(
    hotel
      .occupiedBedrooms()
      .filter(bedroom => bedroom.guest!.isHysteric())
      .map(bedroom => ({ id: bedroom.guest!.id, satisfaction: satisfactionAmong(bedroom, hotel.neighboursOf(bedroom), hotel, 0) })),
  );
  return new Map(
    hotel.occupiedBedrooms().map(bedroom => {
      const guest = bedroom.guest!;
      return [guest.id, satisfactionAmong(bedroom, hotel.neighboursOf(bedroom), hotel, screamsHeardBy(guest.id, screamers))];
    }),
  );
}

/** Every screaming Hysteric but herself. */
export function screamsHeardBy(guestId: string, screamers: ReadonlySet<string>): number {
  return screamers.size - (screamers.has(guestId) ? 1 : 0);
}

/**
 * Who screams, from what each Hysteric would feel with nobody screaming.
 *
 * @spec hysteria.scream-threshold
 * @spec hysteria.cascade
 */
export function screamingHysterics(calm: readonly { id: string; satisfaction: Satisfaction }[]): Set<string> {
  const calmSatisfactions = calm.map(hysteric => ({ id: hysteric.id, satisfaction: hysteric.satisfaction.value }));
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

/**
 * What the guest of this bedroom feels among these neighbouring bedrooms.
 *
 * @spec satisfaction.clamp
 */
export function satisfactionAmong(bedroom: Bedroom, neighbourBedrooms: readonly Bedroom[], hotel: Pick<Hotel, "level" | "research">, screamsHeard: number): Satisfaction {
  const guest = bedroom.guest!;
  const neighbours = neighbouringGuests(bedroom, neighbourBedrooms);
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
function neighbouringGuests(bedroom: Bedroom, neighbourBedrooms: readonly Bedroom[]): Guest[] {
  if (bedroom.isIsolated()) return [];
  return neighbourBedrooms
    .filter(other => !other.isIsolated())
    .flatMap(other => (other.guest ? [other.guest] : []));
}

/**
 * @spec satisfaction.no-self-effect
 * @spec satisfaction.equipment-effects
 * @spec isolation.own-equipment-works
 * @spec satisfaction.neighborhood
 * @spec satisfaction.ghost
 */
function effectSources(bedroom: Bedroom, neighbours: Guest[]): Effect[] {
  const fromEquipment = bedroom.emittedEffects();
  const fromNeighbours = neighbours.flatMap(neighbour => neighbour.emits.list());
  const neighbourhood = neighbours.filter(neighbour => !neighbour.isGhost()).map(() => "neighborhood" as const);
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
  return neighbours.filter(neighbour => neighbour.isZombie()).length * ZOMBIE_JOY;
}

/** @spec satisfaction.vip-luxury */
function luxuryScore(guest: Guest, bedroom: Bedroom, hotel: Pick<Hotel, "level">): number {
  if (!guest.isVip) return 0;
  return bedroom.isLuxuryFor(hotel.level) ? LIKED_PRESENT : LIKED_ABSENT;
}

/** @spec satisfaction.damages @spec satisfaction.vip-damages */
function damageCost(guest: Guest, bedroom: Bedroom): number {
  return bedroom.damage.points * (guest.isVip ? VIP_DAMAGE_COST : DAMAGE_COST);
}
