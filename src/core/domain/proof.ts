import { mayAttend } from "./attention.ts";
import type { Bedroom } from "./bedroom.ts";
import { dispositionsOf, forEachDisposition, MAX_DISPOSITIONS, placementSpace } from "./dispositions.ts";
import { canChangeAnythingWith, type Equipment } from "./equipment.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import type { UsableItem } from "./item.ts";
import { Outcome } from "./objective.ts";
import { AttendAction, CollectAction, EquipAction, RepairAction, UseAction, type Action } from "./plan.ts";
import { actionsReaching } from "./reaching.ts";
import { mayRepair } from "./repair.ts";
import type { SearchOptions } from "./search.ts";

/** Beyond this many plans to try, the proof is not even started: about 40 000 are tried a second, the budget is 2 s by default. */
export const MAX_PROOF_PLANS = 50_000;

const EQUIPMENT_SLOTS = 2;
const GIFTS: readonly UsableItem[] = ["present", "bigPresent"];

/**
 * An upper bound on the plans the proof would try, counted before trying
 * any: the sets of repairs, times the dispositions, times what each guest
 * may receive wherever they end up, times the sets of attentions. Infinite
 * when the dispositions alone are too many to try them all.
 *
 * @spec search.whole-proof
 */
export function plansToProve(hotel: Hotel, options: SearchOptions): number {
  const start = hotel.after(collectsOf(hotel));
  const space = placementSpace(hotel, collectsOf(hotel), options);
  const bedroomsForQueue = space.freeBedrooms.length + space.afterRepair.length;
  const dispositions = dispositionsOf(start.waitingGuests.length, bedroomsForQueue, space.movable.length);
  if (dispositions > (options.maxDispositions ?? MAX_DISPOSITIONS)) return Number.POSITIVE_INFINITY;

  const movable = new Set(space.movable.map(bedroom => bedroom.id));
  const stayingPut = start.occupiedBedrooms().filter(bedroom => !movable.has(bedroom.id));
  const placedAnywhere = [...start.occupiedBedrooms().filter(bedroom => movable.has(bedroom.id)).map(bedroom => bedroom.guest!), ...start.waitingGuests];
  const receptions = product([
    ...stayingPut.map(bedroom => offersBound(bedroom.guest!, bedroom, start)),
    ...placedAnywhere.map(guest => offersBound(guest, null, start)),
  ]);
  const kits = start.inventory.has("repairKit") ? 2 ** start.bedrooms.filter(bedroom => bedroom.damage.points > 0).length : 1;
  const occupied = start.occupiedBedrooms().length + Math.min(start.waitingGuests.length, bedroomsForQueue);
  const attentions = countSubsetsUpTo(occupied, start.idleStaff);
  return countSubsetsUpTo(repairableBy(start).length, start.idleStaff) * dispositions * receptions * kits * attentions;
}

/** How many offers a guest may receive in this bedroom, or in any when it is not known yet. */
function offersBound(guest: Guest, bedroom: Bedroom | null, hotel: Hotel): number {
  const equipment = countSubsetsUpTo(equipmentFor(guest, bedroom, hotel).length, EQUIPMENT_SLOTS - (bedroom?.equipment.length ?? 0));
  const gifts = guest.bonus === 0 ? GIFTS.filter(gift => hotel.inventory.has(gift)).length : 0;
  return equipment * (1 + gifts);
}

/**
 * The best plan, every plan having been tried: each set of repairs the
 * idle staff could start, each disposition of the guests, and for each,
 * each way to install and use the items of the stock, then each set of
 * attentions. Null when out of time before the end.
 *
 * @spec search.whole-proof
 */
export function provenBest(hotel: Hotel, isOutOfTime: () => boolean, options: SearchOptions): Outcome | null {
  return new Proof(hotel, isOutOfTime, options).run();
}

/** A depth-first walk of every plan, each step extending the outcome of the previous one instead of evaluating it again. */
class Proof {
  readonly #hotel: Hotel;
  readonly #isOutOfTime: () => boolean;
  readonly #options: SearchOptions;
  readonly #collects: readonly Action[];
  #best: Outcome | null = null;
  #finished = true;

  constructor(hotel: Hotel, isOutOfTime: () => boolean, options: SearchOptions) {
    this.#hotel = hotel;
    this.#isOutOfTime = isOutOfTime;
    this.#options = options;
    this.#collects = collectsOf(hotel);
  }

  run(): Outcome | null {
    const start = this.#hotel.after(this.#collects);
    for (const repaired of subsetsUpTo(repairableBy(start), start.idleStaff)) {
      if (!this.#finished) break;
      this.#tryDispositions(repaired.map(bedroom => new RepairAction({ bedroom: bedroom.id, points: bedroom.damage.points })));
    }
    return this.#finished ? this.#best : null;
  }

  #tryDispositions(repairs: readonly RepairAction[]): void {
    const space = placementSpace(this.#hotel, [...this.#collects, ...repairs], this.#options);
    const finished = forEachDisposition(space, this.#isOutOfTime, (_, settled) => {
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
    if (this.#isOutOfTime()) {
      this.#finished = false;
      return;
    }
    const [bedroom, ...others] = bedrooms;
    if (bedroom === undefined) return this.#tryAttentions(outcome, outcome.reached.occupiedBedrooms().map(occupied => occupied.id));
    for (const offer of offersIn(outcome.reached.bedroom(bedroom), outcome.reached)) {
      this.#tryReceptions(offer.reduce((extended, action) => extended.then(action), outcome), others);
    }
  }

  /** Each set of attentions the idle staff can give, the plan without any more being tried too. */
  #tryAttentions(outcome: Outcome, bedrooms: readonly string[]): void {
    this.#consider(outcome);
    if (outcome.reached.idleStaff === 0) return;
    bedrooms.forEach((bedroom, index) => {
      if (mayAttend(outcome.reached.bedroom(bedroom), outcome.reached)) this.#tryAttentions(outcome.then(new AttendAction(bedroom)), bedrooms.slice(index + 1));
    });
  }

  #consider(outcome: Outcome): void {
    if (!this.#best || outcome.isBetterThan(this.#best)) this.#best = outcome;
  }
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
  const equipment = bedroom.guest ? equipmentFor(bedroom.guest, bedroom, hotel) : [];
  const equipmentChoices: Action[][] = subsetsUpTo(equipment, EQUIPMENT_SLOTS - bedroom.equipment.length).map(set =>
    set.map(kind => new EquipAction({ equipment: kind, bedroom: bedroom.id })),
  );
  const giftChoices: Action[][] = [[], ...GIFTS.filter(gift => mayUse(gift, bedroom, hotel)).map(gift => [use(gift)])];
  const kitChoices: Action[][] = mayUse("repairKit", bedroom, hotel) ? [[], [use("repairKit")]] : [[]];
  return everyCombination([equipmentChoices, giftChoices, kitChoices]).map(choices => choices.flat());
}

/** The equipment in stock that can change something for this guest, and that this bedroom accepts; any bedroom when it is not known yet. */
function equipmentFor(guest: Guest, bedroom: Bedroom | null, hotel: Hotel): Equipment[] {
  return hotel.inventory
    .equipment()
    .filter(kind => canChangeAnythingWith(kind, guest) && (bedroom === null || bedroom.acceptsEquipmentAt(kind, hotel.now)));
}

function mayUse(item: UsableItem, bedroom: Bedroom, hotel: Hotel): boolean {
  return hotel.inventory.has(item) && bedroom.acceptsUseOf(item, hotel.now);
}

function repairableBy(hotel: Hotel): Bedroom[] {
  return hotel.waitingGuests.length === 0 ? [] : hotel.bedrooms.filter(bedroom => mayRepair(bedroom, hotel));
}

function collectsOf(hotel: Hotel): Action[] {
  return hotel.bedroomsWithForgottenItems().map(bedroom => new CollectAction(bedroom.id));
}

/** Every subset of at most `most` items, in the order of the items. */
function subsetsUpTo<T>(items: readonly T[], most: number): T[][] {
  const [first, ...others] = items;
  if (first === undefined || most === 0) return [[]];
  return [...subsetsUpTo(others, most), ...subsetsUpTo(others, most - 1).map(subset => [first, ...subset])];
}

function countSubsetsUpTo(among: number, most: number): number {
  let total = 0;
  let combinations = 1;
  for (let chosen = 0; chosen <= Math.min(among, most); chosen++) {
    total += combinations;
    combinations = (combinations * (among - chosen)) / (chosen + 1);
  }
  return total;
}

/** One element from each list, in every way. */
function everyCombination<T>(lists: readonly (readonly T[])[]): T[][] {
  return lists.reduce<T[][]>((combinations, list) => combinations.flatMap(combination => list.map(element => [...combination, element])), [[]]);
}

function product(numbers: readonly number[]): number {
  return numbers.reduce((total, number) => total * number, 1);
}
