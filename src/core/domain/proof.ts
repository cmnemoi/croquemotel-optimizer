import { SearchTime } from "./search-time.ts";
import { mayAttend } from "./attention.ts";
import type { Bedroom } from "./bedroom.ts";
import { dispositionsIn, forEachDisposition, MAX_DISPOSITIONS } from "./dispositions.ts";
import { isWorthInstalling, type Equipment } from "./equipment.ts";
import type { Hotel } from "./hotel.ts";
import { hasIndependentReceptions, independentProof } from "./independent-proof.ts";
import type { UsableItem } from "./item.ts";
import { Outcome } from "./objective.ts";
import { collectsOf, placementSpace } from "./placement-space.ts";
import { AttendAction, EquipAction, RepairAction, UseAction, type Action } from "./plan.ts";
import { actionsReaching } from "./reaching.ts";
import { mayRepair } from "./repair.ts";
import type { SearchOptions } from "./search-options.ts";

const GIFTS: readonly UsableItem[] = ["present", "bigPresent"];

const MAX_INDEPENDENT_DISPOSITIONS = 500_000;

/** Explicit limits (including hypothetical parcels) override both defaults.
 * @spec search.whole-proof
 */
export function proofScope(hotel: Hotel, options: SearchOptions) {
  const totalDispositions = dispositionsIn(placementSpace(hotel, [], options.moveCap));
  const independent = hasIndependentReceptions(hotel);
  const proofLimit = options.maxDispositions ?? (independent ? MAX_INDEPENDENT_DISPOSITIONS : MAX_DISPOSITIONS);
  return { totalDispositions, proofLimit, independent, mayProve: totalDispositions <= proofLimit };
}

/**
 * The best plan, every plan having been tried: each set of repairs the
 * idle staff could start, each disposition of the guests, and for each,
 * each way to install and use the items of the stock, then each set of
 * attentions. An interrupted proof still returns its best plan, without a guarantee.
 *
 * @spec search.whole-proof
 */
export function provenBest(hotel: Hotel, time: SearchTime, options: SearchOptions, seed = Outcome.of(hotel, collectsOf(hotel))): { best: Outcome; finished: boolean } {
  options.onProofBest?.();
  if (hasIndependentReceptions(hotel)) return independentProof(hotel, time, options, seed);
  return new Proof(hotel, time, options, seed).run();
}

/** A depth-first walk of every plan, each step extending the outcome of the previous one instead of evaluating it again. */
class Proof {
  readonly #hotel: Hotel;
  readonly #time: SearchTime;
  readonly #options: SearchOptions;
  readonly #collects: readonly Action[];
  #best: Outcome;
  #finished = true;

  constructor(hotel: Hotel, time: SearchTime, options: SearchOptions, seed: Outcome) {
    this.#hotel = hotel;
    this.#time = time;
    this.#options = options;
    this.#collects = collectsOf(hotel);
    this.#best = seed;
  }

  run(): { best: Outcome; finished: boolean } {
    const start = this.#hotel.after(this.#collects);
    for (const repaired of subsetsUpTo(repairableBy(start), start.idleStaff)) {
      if (!this.#finished) break;
      this.#tryDispositions(repaired.map(bedroom => new RepairAction({ bedroom: bedroom.id, points: bedroom.damage.points })));
    }
    return { best: this.#best, finished: this.#finished };
  }

  #tryDispositions(repairs: readonly RepairAction[]): void {
    const space = placementSpace(this.#hotel, repairs, this.#options.moveCap);
    const finished = forEachDisposition(space, this.#time, (_, settled) => {
      if (this.#options.counts) this.#options.counts.dispositions++;
      const placements = actionsReaching(settled, space.freeBedrooms, space.moveCap);
      if (!placements) return;
      const placed = Outcome.of(this.#hotel, [...space.collected.actions, ...placements]);
      this.#tryReceptions(placed, receivingBedrooms(placed.reached));
    });
    this.#finished &&= finished;
  }

  /** Each bedroom in turn receives one of its offers; once they all have, the attentions are tried. */
  #tryReceptions(outcome: Outcome, bedrooms: readonly string[]): void {
    if (!this.#finished) return;
    if (this.#time.isOver()) {
      this.#finished = false;
      return;
    }
    const [bedroom, ...others] = bedrooms;
    if (bedroom === undefined) return this.#tryAttentions(outcome, outcome.reached.occupiedBedrooms().map(occupied => occupied.id));
    for (const offer of offersIn(outcome.reached.bedroom(bedroom), outcome.reached)) {
      if (!this.#finished) break;
      this.#tryReceptions(offer.reduce((extended, action) => extended.then(action), outcome), others);
    }
  }

  /**
   * The attentions the staff can give. Without a Hysteric, an attention only
   * changes its own guest, so the best ones are the best set; with one, it
   * may calm her and spare everybody her screams, so every set is tried.
   *
   * @spec attend.best-expected
   * @spec hysteria.penalty
   */
  #tryAttentions(outcome: Outcome, bedrooms: readonly string[]): void {
    const nobodyCanScream = !outcome.reached.occupiedBedrooms().some(bedroom => bedroom.guest!.isHysteric());
    if (nobodyCanScream) return this.#consider(withBestAttentions(outcome, bedrooms));
    this.#tryEveryAttentionSet(outcome, bedrooms);
  }

  /** Each set of attentions the staff can give, the plan without any more being tried too. */
  #tryEveryAttentionSet(outcome: Outcome, bedrooms: readonly string[]): void {
    if (this.#time.isOver()) {
      this.#finished = false;
      return;
    }
    this.#consider(outcome);
    if (outcome.reached.idleStaff === 0) return;
    bedrooms.forEach((bedroom, index) => {
      if (this.#finished && mayAttend(outcome.reached.bedroom(bedroom), outcome.reached)) this.#tryEveryAttentionSet(outcome.then(new AttendAction(bedroom)), bedrooms.slice(index + 1));
    });
  }

  #consider(outcome: Outcome): void {
    if (!outcome.isBetterThan(this.#best)) return;
    this.#best = outcome;
    this.#options.onProofBest?.();
  }
}

/** The attentions worth most, one per staff member, as long as each adds to the plan on its own. */
function withBestAttentions(outcome: Outcome, bedrooms: readonly string[]): Outcome {
  const gains = bedrooms
    .filter(bedroom => mayAttend(outcome.reached.bedroom(bedroom), outcome.reached))
    .map(bedroom => ({ bedroom, gain: outcome.then(new AttendAction(bedroom)).value.minus(outcome.value).amount }))
    .filter(attention => attention.gain > 0)
    .toSorted((first, second) => second.gain - first.gain);
  return gains.slice(0, outcome.reached.idleStaff).reduce((attended, attention) => attended.then(new AttendAction(attention.bedroom)), outcome);
}

/** The bedrooms that may receive something: those with a guest, and the damaged ones when a repair kit is in stock. */
function receivingBedrooms(hotel: Hotel): string[] {
  const kit = hotel.inventory.has("repairKit");
  return hotel.bedrooms.filter(bedroom => bedroom.guest !== null || (kit && bedroom.damage.points > 0)).map(bedroom => bedroom.id);
}

/**
 * Every offer a bedroom may receive: one choice of equipment, one of gift,
 * one of repair kit, each choice including receiving nothing. At most
 * 4 sets of equipment from 2 kinds… 37 from 8, times 3 gifts, times 2 kits.
 */
function offersIn(bedroom: Bedroom, hotel: Hotel): Action[][] {
  const use = (item: UsableItem) => new UseAction({ item, bedroom: bedroom.id });
  const equipment = bedroom.guest ? equipmentFor(bedroom, hotel) : [];
  const equipmentChoices: Action[][] = subsetsUpTo(equipment, bedroom.freeEquipmentSlots()).map(set =>
    set.map(kind => new EquipAction({ equipment: kind, bedroom: bedroom.id })),
  );
  const acceptedUses = (items: readonly UsableItem[]) => items.map(use).filter(action => action.isAcceptedIn(hotel));
  const giftChoices: Action[][] = [[], ...acceptedUses(GIFTS).map(gift => [gift])];
  const kitChoices: Action[][] = [[], ...acceptedUses(["repairKit"]).map(kit => [kit])];
  return everyCombination([equipmentChoices, giftChoices, kitChoices]).map(choices => choices.flat());
}

/** The equipment in stock worth installing in this bedroom. */
function equipmentFor(bedroom: Bedroom, hotel: Hotel): Equipment[] {
  return hotel.inventory.equipment().filter(kind => isWorthInstalling(kind, bedroom, hotel));
}

function repairableBy(hotel: Hotel): Bedroom[] {
  return hotel.waitingGuests.length === 0 ? [] : hotel.bedrooms.filter(bedroom => mayRepair(bedroom, hotel));
}

/** Every subset of at most `most` items, in the order of the items. */
function subsetsUpTo<T>(items: readonly T[], most: number): T[][] {
  const [first, ...others] = items;
  if (first === undefined || most === 0) return [[]];
  return [...subsetsUpTo(others, most), ...subsetsUpTo(others, most - 1).map(subset => [first, ...subset])];
}

/** One element from each list, in every way. */
function everyCombination<T>(lists: readonly (readonly T[])[]): T[][] {
  return lists.reduce<T[][]>((combinations, list) => combinations.flatMap(combination => list.map(element => [...combination, element])), [[]]);
}
