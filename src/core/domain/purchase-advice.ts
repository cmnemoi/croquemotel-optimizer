import type { Hotel } from "./hotel.ts";
import { supermarketPrice, type Item } from "./item.ts";
import { Outcome } from "./objective.ts";
import type { Action } from "./plan.ts";
import { searchBestPlan } from "./search.ts";
import type { SearchTime } from "./search-time.ts";
import { Money } from "./values/money.ts";
import { Tokens } from "./values/tokens.ts";

/**
 * What the Supermarket sells that the plan can use, in its order
 * (`supermarket.service.ts` of the remake). The purse is not here: it never
 * goes into a plan.
 */
const SUPERMARKET: readonly Item[] = [
  "radiator", "humidifier", "mummy", "buffet", "hifi", "friend",
  "cupboard", "repairKit", "present", "bigPresent", "isolation", "mattress", "fireworks",
];

export type PurchaseSuggestion = { item: Item; price: Tokens; gain: Money };

/** Buying nothing: what an item must beat to be advised. */
const NOTHING = { gain: Money.ZERO, price: Tokens.of(0) };

/** The purchase to advise, and whether the budget let every item be tried. */
export type PurchaseAdvice = { suggestion: PurchaseSuggestion | null; triedEveryItem: boolean };

/**
 * The item worth buying for tonight: with the proposed placements kept, the
 * one whose extra copy raises the stay value the most, the item counted at
 * its value.
 *
 * @spec purchase.best-suggestion
 * @spec purchase.same-placements
 * @spec purchase.out-of-time
 */
export function bestPurchase(hotel: Hotel, proposed: Outcome, time: SearchTime): PurchaseAdvice {
  const placements = proposed.actions.filter(isPlacement);
  const timeLeft = time.unshared();
  let best: PurchaseSuggestion | null = null;
  for (const item of SUPERMARKET) {
    if (time.isOver()) return { suggestion: best, triedEveryItem: false };
    if (leavesACopyUnused(hotel, proposed, item)) continue;
    const gain = gainOfOneMore(hotel, proposed, placements, item, timeLeft);
    if (gain === null || !isAhead({ item, price: supermarketPrice(item), gain }, best ?? NOTHING)) continue;
    best = { item, price: supermarketPrice(item), gain };
  }
  return { suggestion: best, triedEveryItem: true };
}

/** Installations and gifts are what an extra item changes; everything else stays. */
function isPlacement(action: Action): boolean {
  return action.kind !== "equip" && action.kind !== "use";
}

/** The plan already leaves a copy unused: one more cannot help, so it is not tried. */
function leavesACopyUnused(hotel: Hotel, proposed: Outcome, item: Item): boolean {
  return (hotel.inventory.copies[item] ?? 0) > usesOf(proposed.actions, item);
}

/** What one more copy adds over the proposed plan, if a plan would use it. */
function gainOfOneMore(hotel: Hotel, proposed: Outcome, placements: readonly Action[], item: Item, time: SearchTime): Money | null {
  const stocked = hotel.withInventory(hotel.inventory.withOne(item));
  const receptions = searchBestPlan(stocked.after(placements), time, { moveCap: 0 }).best.actions;
  if (usesOf(receptions, item) + usesOf(placements, item) <= usesOf(proposed.actions, item)) return null;
  return Outcome.of(stocked, [...placements, ...receptions]).value.minus(proposed.value);
}

function usesOf(actions: readonly Action[], item: Item): number {
  return actions.filter(action =>
    (action.kind === "equip" && action.equipment === item) || (action.kind === "use" && action.item === item)).length;
}

/**
 * The higher gain; at equal gain, the cheaper item; then the Supermarket's
 * order. Against buying nothing, an item must bring more than it is worth.
 *
 * @spec purchase.only-what-helps
 */
function isAhead(candidate: PurchaseSuggestion, best: { gain: Money; price: Tokens }): boolean {
  if (!candidate.gain.isSameAs(best.gain)) return candidate.gain.isGreaterThan(best.gain);
  return candidate.price.count < best.price.count;
}
