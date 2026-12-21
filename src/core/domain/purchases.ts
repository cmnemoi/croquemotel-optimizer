import type { Hotel } from "./hotel.ts";
import { supermarketPrice, type Item } from "./item.ts";
import { Outcome } from "./objective.ts";
import { BuyAction, type Action } from "./plan.ts";
import { searchBestPlan } from "./search.ts";
import type { SearchOptions } from "./search-options.ts";
import type { SearchTime } from "./search-time.ts";

/**
 * What the Supermarket sells that the plan can use, in its order
 * (`supermarket.service.ts` of the remake). The purse is not here: it never
 * goes into a plan.
 */
const SUPERMARKET: readonly Item[] = [
  "radiator", "humidifier", "mummy", "buffet", "hifi", "friend",
  "cupboard", "repairKit", "present", "bigPresent", "isolation", "mattress", "fireworks",
];

/** How many items the quick estimate puts forward for a plan rebuilt around them. */
const REBUILT_CANDIDATES = 3;

/** The plan with its purchases first, and whether the budget let every candidate be tried. */
export type PlanWithPurchases = { best: Outcome; triedEveryCandidate: boolean };

/**
 * The proposed plan, preceded by the purchases that make it better: one
 * item at a time, the plan rebuilt around one more copy of it, as long as a
 * purchase brings more than the item is worth.
 *
 * @spec purchase.in-plan
 * @spec purchase.only-what-helps
 * @spec purchase.tokens
 * @spec purchase.out-of-time
 */
export function withPurchases(hotel: Hotel, proposed: Outcome, time: SearchTime, options: SearchOptions, from = 0): PlanWithPurchases {
  let best = proposed;
  let buys: BuyAction[] = [];
  let roundStart = from;
  for (;;) {
    if (time.isOver()) return { best, triedEveryCandidate: false };
    const stocked = hotel.after(buys);
    const roundEnd = roundStart + (1 - roundStart) * ROUND_SHARE;
    const candidates = candidatesFor(stocked, best.actions.slice(buys.length), time.first(roundEnd).unshared());
    let better: Outcome | null = null;
    for (const [index, item] of candidates.entries()) {
      if (time.isOver()) return { best, triedEveryCandidate: false };
      const buy = new BuyAction(item);
      const slice = time.first(roundStart + ((roundEnd - roundStart) * (index + 1)) / candidates.length).unshared();
      const rebuilt = searchBestPlan(buy.appliedTo(stocked), slice, options).best;
      if (!uses(rebuilt.actions, item)) continue;
      const candidate = Outcome.of(hotel, [...buys, buy, ...rebuilt.actions]);
      if (candidate.value.isGreaterThan((better ?? best).value)) better = candidate;
    }
    if (!better) return { best, triedEveryCandidate: true };
    best = better;
    buys = best.actions.filter((action): action is BuyAction => action.kind === "buy");
    roundStart = roundEnd;
  }
}

/** The share of what is left that each round of purchases may take: the next one gets the rest. */
const ROUND_SHARE = 0.6;

/** Whether the tokens pay for anything the Supermarket sells. */
export function canBuyAnything(hotel: Hotel): boolean {
  return SUPERMARKET.some(item => new BuyAction(item).isAcceptedIn(hotel));
}

/**
 * The items worth rebuilding the plan for: the ones the quick estimate
 * ranks first, with the placements kept and one more copy, and the repair
 * kit whenever a bedroom is damaged, since it pays by changing who goes
 * where, which the estimate does not see. Cheapest first at equal rank.
 *
 * @spec purchase.candidates
 */
function candidatesFor(hotel: Hotel, plan: readonly Action[], time: SearchTime): Item[] {
  const affordable = SUPERMARKET.filter(item => new BuyAction(item).isAcceptedIn(hotel))
    .toSorted((first, second) => supermarketPrice(first).count - supermarketPrice(second).count);
  const proposed = Outcome.of(hotel, plan);
  const placements = plan.filter(action => action.kind !== "equip" && action.kind !== "use");
  const estimated = affordable
    .map(item => ({ item, gain: quickGainOf(hotel, proposed, placements, item, time) }))
    .filter(estimate => estimate.gain !== null)
    .toSorted((first, second) => second.gain! - first.gain!)
    .slice(0, REBUILT_CANDIDATES)
    .map(estimate => estimate.item);
  const wantsKit = affordable.includes("repairKit") && hotel.bedrooms.some(bedroom => bedroom.damage.points > 0);
  return wantsKit && !estimated.includes("repairKit") ? [...estimated, "repairKit"] : estimated;
}

/** What one more copy adds over the plan, its placements kept; none if no plan would use it. */
function quickGainOf(hotel: Hotel, proposed: Outcome, placements: readonly Action[], item: Item, time: SearchTime): number | null {
  if ((hotel.inventory.copies[item] ?? 0) > usesOf(proposed.actions, item)) return null;
  const stocked = hotel.withInventory(hotel.inventory.withOne(item));
  const receptions = searchBestPlan(stocked.after(placements), time, { moveCap: 0 }).best.actions;
  if (usesOf(receptions, item) + usesOf(placements, item) <= usesOf(proposed.actions, item)) return null;
  return Outcome.of(stocked, [...placements, ...receptions]).value.minus(proposed.value).amount;
}

function uses(actions: readonly Action[], item: Item): boolean {
  return usesOf(actions, item) > 0;
}

function usesOf(actions: readonly Action[], item: Item): number {
  return actions.filter(action =>
    (action.kind === "equip" && action.equipment === item) || (action.kind === "use" && action.item === item)).length;
}
