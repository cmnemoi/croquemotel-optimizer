import type { Bedroom } from "./bedroom.ts";
import type { Equipment } from "./equipment.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import type { ResearchBonuses } from "./research.ts";
import { Damage } from "./values/damage.ts";
import type { GameHour } from "./values/game-hour.ts";
import { Money } from "./values/money.ts";
import { Satisfaction } from "./values/satisfaction.ts";
import type { Departure } from "./stays.ts";

/** `Const.REPAIR_COST`, raised by half at the second bedroom level and doubled at the third. */
const REPAIR_COST_PER_POINT = 6;
const REPAIR_FACTOR_BY_ROOM_LEVEL = { 1: 1, 2: 1.5, 3: 2 } as const;
/** Bricol-boys at its highest level halves the repairs. */
const REPAIR_TALENT_SAVING = 0.5;
/** `BASE_DIRT_CHANCE` and what changes it, in points out of 100. */
const BASE_DIRT_CHANCE = 50;
const DAMAGE_RESISTANCE_SAVING = 20;
const PYROMANIAC_DIRT_CHANCE = 100;
const FIRE_MASTERY_SAVING = 75;
/** `Std.random(100) <= chanceDirt`: the draw is an integer and the comparison is not strict. */
const INCLUSIVE_DRAW = 1;
const PERCENT = 100;
/** A saturated emotional Bomb explodes this long after. */
const BOMB_FUSE_HOURS = 3;
/** `BASE_DROP_CHANCE` and what raises it, in points out of 100. */
const BASE_DROP_CHANCE = 20;
const ITEM_DROP_BONUS = 20;
const CAPITALIST_DROP_BONUS = 30;
const CUPBOARD_DROP_BONUS = 30;
/** Up to this many items in the pocket, a beginner gets one on every departure. */
const BEGINNER_ITEM_FLOOR = 4;
const BEGINNER_HOTEL_LEVEL = 1;

/** They vanish whatever happens: on departure, or at the first midnight for the Fireworks. */
const SINGLE_USE: readonly Equipment[] = ["diamondBed", "isolation", "fireworks"];

/** @spec departure.bomb */
export function isSaturatedBomb(guest: Guest, satisfaction: Satisfaction): boolean {
  return guest.family === "bomb" && (satisfaction.isLowest() || satisfaction.isHighest());
}

/**
 * When a Bomb saturated now blows up, if it does before leaving.
 *
 * @spec departure.bomb
 */
export function explosionOf(guest: Guest, satisfaction: Satisfaction, now: GameHour): GameHour | null {
  if (!isSaturatedBomb(guest, satisfaction)) return null;
  const explosion = now.plusHours(BOMB_FUSE_HOURS);
  return guest.stay.departureFrom(now).isAfter(explosion) ? explosion : null;
}

/**
 * What the departure of a guest will cost the hotel. The usual wear (a
 * 50 % chance of a damage point and of broken equipment) is not counted,
 * and the hotel's money is no constraint: the game makes it pay the repairs
 * even with an empty till.
 *
 * @spec departure.zero-satisfaction
 * @spec departure.bomb
 * @spec departure.pyromaniac
 * @spec departure.no-ordinary-wear
 * @spec departure.debt-allowed
 */
export function departureCostOf(departure: Departure, hotel: Hotel, installedByPlan: readonly Equipment[]): Money {
  const { bedroom, satisfaction, explodes, lostAtNight } = departure;
  const guest = bedroom.guest!;
  const breaksEverything = satisfaction.isLowest() || explodes || guest.family === "pyromaniac";
  const lost = equipmentValueLost([...lostAtNight, ...(breaksEverything ? bedroom.equipment : [])], hotel, installedByPlan);
  if (satisfaction.isLowest() || explodes) return repairUpToDestruction(bedroom, hotel.research).plus(lost);
  if (guest.family === "pyromaniac") return repairUpToDestruction(bedroom, hotel.research).times(pyromaniacDestructionChance(hotel.research)).plus(lost);
  return lost;
}

/**
 * What a Labyrinthine Wardrobe adds to the departure: more chance of a
 * forgotten item, worth an average item. A Bomb that blows up leaves nothing.
 *
 * @spec item.cupboard
 */
export function wardrobeGainOf(departure: Departure, hotel: Hotel): Money {
  if (departure.explodes || !departure.bedroom.has("cupboard")) return Money.ZERO;
  if (isBeginnerHotel(hotel)) return Money.ZERO;
  const capitalist = departure.bedroom.guest!.family === "capitalist" ? CAPITALIST_DROP_BONUS : 0;
  const chance = BASE_DROP_CHANCE + ITEM_DROP_BONUS * hotel.research.ratioOf("itemDrop") + capitalist;
  const added = Math.min(PERCENT, chance + CUPBOARD_DROP_BONUS) - Math.min(PERCENT, chance);
  return hotel.valuation.expectedForgottenItem().times(added / PERCENT);
}

/** The most a Labyrinthine Wardrobe can add for the guest of this bedroom: as if they never blew up. */
export function wardrobeCeilingOf(bedroom: Bedroom, hotel: Hotel): Money {
  if (!bedroom.has("cupboard") || !bedroom.guest) return Money.ZERO;
  return wardrobeGainOf({ bedroom, satisfaction: Satisfaction.of(Satisfaction.HIGHEST), explodes: false, lostAtNight: [] }, hotel);
}

/** A beginner's guests forget nothing: a small hotel with almost empty pockets. */
/** A hotel of a beginner's level: using up items may make it a beginner hotel. */
export function mayBecomeBeginnerHotel(hotel: Hotel): boolean {
  return hotel.level.isAtMost(BEGINNER_HOTEL_LEVEL);
}

export function isBeginnerHotel(hotel: Hotel): boolean {
  return hotel.level.isAtMost(BEGINNER_HOTEL_LEVEL) && hotel.inventory.itemsInPocket <= BEGINNER_ITEM_FLOOR;
}

/** @spec departure.repair-cost */
function repairCostPerPoint(bedroom: Bedroom, research: ResearchBonuses): Money {
  const levelCost = Math.ceil(REPAIR_COST_PER_POINT * REPAIR_FACTOR_BY_ROOM_LEVEL[bedroom.level.level]);
  return Money.of(Math.ceil(levelCost * (1 - REPAIR_TALENT_SAVING * research.ratioOf("repairCost"))));
}

/** @spec departure.repair-cost */
export function repairCostOf(bedroom: Bedroom, research: ResearchBonuses, points: number): Money {
  return repairCostPerPoint(bedroom, research).times(points);
}

/** @spec departure.destruction-cost */
function repairUpToDestruction(bedroom: Bedroom, research: ResearchBonuses): Money {
  return repairCostOf(bedroom, research, Damage.DESTROYED - bedroom.damage.points);
}

/**
 * Only what was there before the plan: what the plan installs is already
 * counted as used up, and single-use equipment vanishes anyway.
 *
 * @spec departure.destruction-cost
 */
function equipmentValueLost(lost: readonly Equipment[], hotel: Hotel, installedByPlan: readonly Equipment[]): Money {
  const installed = [...installedByPlan];
  const beforeThePlan = lost.filter(equipment => {
    const index = installed.indexOf(equipment);
    if (index >= 0) installed.splice(index, 1);
    return index < 0 && !SINGLE_USE.includes(equipment);
  });
  return Money.sum(beforeThePlan.map(equipment => hotel.valuation.valueOf(equipment)));
}

/**
 * Hotels start at level 1, so the beginner's halving (`hotel._level <= 0`)
 * never applies.
 *
 * @spec departure.pyromaniac
 */
function pyromaniacDestructionChance(research: ResearchBonuses): number {
  const chance =
    BASE_DIRT_CHANCE -
    DAMAGE_RESISTANCE_SAVING * research.ratioOf("damageResistance") +
    PYROMANIAC_DIRT_CHANCE -
    FIRE_MASTERY_SAVING * research.ratioOf("fireMastery");
  return Math.min(1, (chance + INCLUSIVE_DRAW) / PERCENT);
}
