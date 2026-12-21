import type { Bedroom } from "./bedroom.ts";
import { forEachLayout } from "./dispositions.ts";
import { repairCostOf } from "./departure.ts";
import { canImproveGuestWith, type Equipment } from "./equipment.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { placementSpace } from "./placement-space.ts";
import { attentionCost, mayAttend } from "./attention.ts";
import { AttendAction, EquipAction, RepairAction, UseAction, type Action } from "./plan.ts";
import { mayRepair } from "./repair.ts";
import { actionsReaching } from "./reaching.ts";
import type { SearchOptions } from "./search-options.ts";
import type { SearchTime } from "./search-time.ts";
import { Money } from "./values/money.ts";

/**
 * Gifts, repair kits and the staff's work cannot change a neighbour's stay
 * here, nor the chance of a drop across the hotel: from level 2 on, a kit
 * only changes its own bedroom's damage, so its guest's satisfaction, its
 * departure cost and the repair it saves; a staff member repairs one empty
 * bedroom for the guest placed there at the end, or attends to one guest.
 */
export function hasIndependentReceptions(hotel: Hotel): boolean {
  const guests = [...hotel.waitingGuests, ...hotel.occupiedBedrooms().map(bedroom => bedroom.guest!)];
  return !hotel.level.isAtMost(1) &&
    hotel.valuation.moneyPerToken.amount >= 0 && guests.every(guest => guest.family !== "bomb" && !guest.isHysteric());
}

const GIFTS = ["present", "bigPresent"] as const;
/** What a bedroom may be given once its equipment is chosen: a gift, a repair kit, or both. */
const USES = [...GIFTS, "repairKit"] as const;
type Use = typeof USES[number];
/**
 * What a bedroom receives once its equipment is chosen: items and
 * attentions after the placements, or a repair before its guest is placed.
 */
type UseOffer = { actions: readonly (UseAction | AttendAction)[]; repairs: readonly RepairAction[]; value: number; atTen: boolean };
type EquipmentStock = Partial<Record<Equipment, number>>;
/** The items to give, and the free staff, shared by every bedroom. */
type UseStock = Record<Use | "staff", number>;
/**
 * An empty bedroom only takes part for the repair kit it may receive. A
 * bedroom where a guest of the queue goes may instead be repaired by a staff
 * member first, the guest entering at the end.
 */
type Room = { bedroom: Bedroom; receptionKey: string; neighbours: readonly number[]; equipmentOffers: readonly (readonly EquipAction[])[]; isEmpty: boolean; repairable: boolean };

/** A cache entry describes a local neighbourhood, not a whole hotel's disposition. */
const MAX_CACHED_RECEPTIONS = 100_000;

/**
 * For ordinary stays, only equipment that changes isolation can alter
 * other guests' stays. Once the equipment is chosen, local gift choices
 * can be priced independently, then combined within the stock. This
 * avoids evaluating the same stay for every distribution of gifts.
 *
 * @spec search.whole-proof
 */
export function independentProof(hotel: Hotel, time: SearchTime, options: SearchOptions, seed: Outcome): { best: Outcome; finished: boolean } {
  return new IndependentProof(hotel, time, options, seed).run();
}

class IndependentProof {
  readonly #hotel: Hotel;
  readonly #time: SearchTime;
  readonly #options: SearchOptions;
  readonly #receptions = new Map<string, readonly UseOffer[]>();
  #collects: readonly Action[] = [];
  #best: Outcome;
  #finished = true;

  constructor(hotel: Hotel, time: SearchTime, options: SearchOptions, seed: Outcome) {
    this.#hotel = hotel;
    this.#time = time;
    this.#options = options;
    this.#best = seed;
  }

  run(): { best: Outcome; finished: boolean } {
    const space = placementSpace(this.#hotel, [], this.#options.moveCap);
    const start = space.collected.reached;
    this.#collects = space.collected.actions;
    const finished = forEachLayout(space, this.#time, (partial, settled) => {
      if (!this.#finished) return;
      if (this.#options.counts) this.#options.counts.dispositions++;
      const placements = actionsReaching(settled, space.freeBedrooms, space.moveCap);
      if (!placements) return;
      const rooms = roomsIn(partial, start);
      this.#tryEquipment(rooms, [], { ...partial.inventory.copies }, placements);
    });
    return { best: this.#best, finished: finished && this.#finished };
  }

  #tryEquipment(rooms: readonly Room[], chosen: (readonly EquipAction[])[], stock: EquipmentStock, placements: readonly Action[]): void {
    if (!this.#withinBudget()) return;
    const room = rooms[chosen.length];
    if (!room) {
      this.#tryUses(rooms, chosen, placements);
      return;
    }
    for (const offer of room.equipmentOffers) {
      if (!this.#finished) break;
      if (!offer.every(action => (stock[action.equipment] ?? 0) > 0)) continue;
      for (const action of offer) stock[action.equipment]!--;
      chosen.push(offer);
      this.#tryEquipment(rooms, chosen, stock, placements);
      chosen.pop();
      for (const action of offer) stock[action.equipment]!++;
    }
  }

  #tryUses(rooms: readonly Room[], equipment: readonly (readonly EquipAction[])[], placements: readonly Action[]): void {
    let equipped: Outcome | null = null;
    const rest = [...placements, ...equipment.flat()];
    const reached = () => equipped ??= Outcome.of(this.#hotel, [...this.#collects, ...rest]);
    const repairedFirst = (repair: RepairAction) => Outcome.of(this.#hotel, [...this.#collects, repair, ...rest]);
    const offers = rooms.map((room, index) => this.#offersIn(room, equipment[index]!, neighbourhoodKey(rooms, equipment, index), reached, repairedFirst));
    const remainingBest = Array(offers.length + 1).fill(0) as number[];
    for (let index = offers.length - 1; index >= 0; index--) {
      remainingBest[index] = remainingBest[index + 1]! + offers[index]![0]!.value;
    }
    if (this.#best.value.isGreaterThan(Money.of(remainingBest[0]!))) return;
    const copies = this.#hotel.inventory.copies;
    const stock: UseStock = { present: copies.present ?? 0, bigPresent: copies.bigPresent ?? 0, repairKit: copies.repairKit ?? 0, staff: this.#hotel.idleStaff };
    this.#tryUseOffers(offers, remainingBest, stock, { uses: [], repairs: [] }, 0, 0, 0, rest);
  }

  #offersIn(room: Room, equipment: readonly EquipAction[], key: string, reached: () => Outcome, repairedFirst: (repair: RepairAction) => Outcome): readonly UseOffer[] {
    const cached = this.#receptions.get(key);
    if (cached) {
      if (this.#options.counts) this.#options.counts.cacheHits++;
      return cached;
    }
    if (this.#options.counts) this.#options.counts.localEvaluations++;
    const offers = room.isEmpty ? this.#kitOffersIn(room, reached()) : this.#offersInStay(room, equipment, reached(), repairedFirst);
    offers.sort((first, second) => second.value - first.value);
    if (this.#receptions.size < MAX_CACHED_RECEPTIONS) this.#receptions.set(key, offers);
    return offers;
  }

  /** In an empty bedroom, a kit is only worth the repair it saves, less what the kit is worth. */
  #kitOffersIn(room: Room, outcome: Outcome): UseOffer[] {
    const offers: UseOffer[] = [{ actions: [], repairs: [], value: 0, atTen: false }];
    const kit = new UseAction({ item: "repairKit", bedroom: room.bedroom.id });
    if (kit.isAcceptedIn(outcome.reached)) offers.push({ actions: [kit], repairs: [], value: this.#savedBy(kit, room.bedroom), atTen: false });
    return offers;
  }

  /**
   * Each gift, or none, with a repair kit or without, then an attention or
   * not, priced on the stay of this bedroom alone; or, for a guest of the
   * queue in a damaged bedroom, a staff member's repair before they enter.
   */
  #offersInStay(room: Room, equipment: readonly EquipAction[], outcome: Outcome, repairedFirst: (repair: RepairAction) => Outcome): UseOffer[] {
    const id = room.bedroom.id;
    const equipmentCost = equipment.reduce((cost, action) => cost + this.#hotel.valuation.valueOf(action.equipment).amount, 0);
    const priced = (actions: readonly (UseAction | AttendAction)[]): UseOffer => {
      const stay = actions.reduce((extended, action) => extended.then(action), outcome).stayValueIn(id);
      const costs = actions.reduce((total, action) => total + this.#savedBy(action, room.bedroom), 0);
      return { actions, repairs: [], value: stay.value.amount - equipmentCost + costs, atTen: stay.atTen };
    };
    const kit = new UseAction({ item: "repairKit", bedroom: id });
    const kits: UseAction[][] = kit.isAcceptedIn(outcome.reached) ? [[], [kit]] : [[]];
    const gifts: UseAction[][] = [[], ...GIFTS.map(gift => new UseAction({ item: gift, bedroom: id })).filter(gift => gift.isAcceptedIn(outcome.reached)).map(gift => [gift])];
    const given = gifts.flatMap(gift => kits.map(withKit => [...gift, ...withKit]));
    const attended = this.#hotel.idleStaff === 0 ? [] : given.flatMap(uses => {
      const reached = uses.reduce((extended, action) => extended.then(action), outcome).reached;
      return mayAttend(reached.bedroom(id), reached) ? [[...uses, new AttendAction(id)]] : [];
    });
    const offers = [...given, ...attended].map(priced);
    if (room.repairable) offers.push(this.#repairOffer(room, equipmentCost, repairedFirst));
    return offers;
  }

  /** The bedroom repaired first, its guest entering at the end: the stay in a clean bedroom, less the repair. */
  #repairOffer(room: Room, equipmentCost: number, repairedFirst: (repair: RepairAction) => Outcome): UseOffer {
    const repair = new RepairAction({ bedroom: room.bedroom.id, points: room.bedroom.damage.points });
    const stay = repairedFirst(repair).stayValueIn(room.bedroom.id);
    const price = repairCostOf(room.bedroom, this.#hotel.research, room.bedroom.damage.points).amount;
    return { actions: [], repairs: [repair], value: stay.value.amount - equipmentCost - price, atTen: stay.atTen };
  }

  /** What a use or an attention brings besides the stay: the repair a kit saves, less what the item or the attention costs. */
  #savedBy(action: UseAction | AttendAction, bedroom: Bedroom): number {
    if (action instanceof AttendAction) return -attentionCost(this.#hotel.research).amount;
    const repair = action.item === "repairKit" ? repairCostOf(bedroom, this.#hotel.research, bedroom.damage.points).amount : 0;
    return repair - this.#hotel.valuation.valueOf(action.item).amount;
  }

  /**
   * The sum of the best remaining offers, ignoring the stock, is an
   * upper bound. Even the best imaginable continuation cannot beat it.
   */
  #tryUseOffers(
    offers: readonly (readonly UseOffer[])[],
    remainingBest: readonly number[],
    stock: UseStock,
    chosen: { uses: (UseAction | AttendAction)[]; repairs: RepairAction[] },
    index: number,
    value: number,
    atTen: number,
    actions: readonly Action[],
  ): void {
    if (this.#best.value.isGreaterThan(Money.of(value + remainingBest[index]!))) return;
    if (!this.#withinBudget()) return;
    const choices = offers[index];
    if (!choices) {
      this.#consider(value, atTen, actions, chosen);
      return;
    }
    for (const offer of choices) {
      if (!this.#finished) break;
      const needs = needsOf(offer);
      if (needs.some(need => stock[need] === 0) || needs.filter(need => need === "staff").length > stock.staff) continue;
      for (const need of needs) stock[need]--;
      chosen.uses.push(...offer.actions);
      chosen.repairs.push(...offer.repairs);
      this.#tryUseOffers(offers, remainingBest, stock, chosen, index + 1, value + offer.value, atTen + Number(offer.atTen), actions);
      for (const need of needs) stock[need]++;
      chosen.uses.length -= offer.actions.length;
      chosen.repairs.length -= offer.repairs.length;
    }
  }

  /** The repairs go before the placements: their guests enter at the end. */
  #consider(value: number, atTen: number, actions: readonly Action[], chosen: { uses: readonly Action[]; repairs: readonly RepairAction[] }): void {
    const count = this.#collects.length + chosen.repairs.length + actions.length + chosen.uses.length;
    if (this.#best.value.isSameAs(Money.of(value))) {
      if (atTen < this.#best.guestsAtTen) return;
      if (atTen === this.#best.guestsAtTen && count > this.#best.actions.length) return;
    }
    const candidate = Outcome.of(this.#hotel, [...this.#collects, ...chosen.repairs, ...actions, ...chosen.uses]);
    if (!candidate.isBetterThan(this.#best)) return;
    this.#best = candidate;
    this.#options.onProofBest?.();
  }

  #withinBudget(): boolean {
    this.#finished &&= !this.#time.isOver();
    return this.#finished;
  }
}

/** What an offer takes from the shared stock: its items, and a staff member per repair or attention. */
function needsOf(offer: UseOffer): (Use | "staff")[] {
  return [...offer.actions.map(action => (action instanceof AttendAction ? "staff" : action.item as Use)), ...offer.repairs.map(() => "staff" as const)];
}

function roomsIn(hotel: Hotel, start: Hotel): Room[] {
  const occupied = hotel.occupiedBedrooms();
  const indexOf = new Map(occupied.map((bedroom, index) => [bedroom.id, index]));
  const lodgedRooms = occupied.map((bedroom): Room => {
    const guest = bedroom.guest!;
    const adjacent = hotel.neighboursOf(bedroom).flatMap(neighbour => indexOf.get(neighbour.id) ?? []);
    const neighbours = adjacent.filter(index => affects(occupied[index]!.guest!, guest));
    const isolationHelps = adjacent.some(index => {
      const other = occupied[index]!.guest!;
      return bothers(guest, other) || bothers(other, guest);
    });
    // Arbitrary ids need escaping only once per disposition, not per equipment combination.
    const before = start.bedroom(bedroom.id);
    // Only a guest of the queue enters a bedroom once it is repaired: nobody moves there.
    const repairable = start.waitingGuests.some(waiting => waiting.id === guest.id) && mayRepair(before, start);
    const receptionKey = JSON.stringify([bedroom.id, guest.id, guest.movePenalty, repairable, neighbours.map(index => occupied[index]!.guest!.id)]);
    return { bedroom, neighbours, receptionKey, equipmentOffers: equipmentOffersIn(bedroom, hotel, isolationHelps), isEmpty: false, repairable };
  });
  return [...lodgedRooms, ...damagedEmptyRoomsIn(hotel)];
}

/** The empty bedrooms a repair kit of the stock could repair. */
function damagedEmptyRoomsIn(hotel: Hotel): Room[] {
  if (!hotel.inventory.has("repairKit")) return [];
  return hotel.bedrooms.filter(bedroom => bedroom.guest === null && bedroom.damage.points > 0).map(bedroom => ({
    bedroom, neighbours: [], equipmentOffers: [[]], isEmpty: true, repairable: false,
    receptionKey: JSON.stringify(["empty", bedroom.id]),
  }));
}

/** Independent stays have no screams or explosions. Removing only neutral or
 * positive influences cannot pay, even if fireworks later undo the isolation. */
function bothers(source: Guest, recipient: Guest): boolean {
  return (!source.isGhost() && recipient.dislikes.has("neighborhood")) ||
    source.emits.list().some(effect => recipient.dislikes.has(effect));
}

function affects(source: Guest, recipient: Guest): boolean {
  return source.isZombie() || (!source.isGhost() && recipient.caresAbout("neighborhood")) ||
    source.emits.list().some(effect => recipient.caresAbout(effect));
}

function equipmentOffersIn(bedroom: Bedroom, hotel: Hotel, isolationHelps: boolean): EquipAction[][] {
  const available = hotel.inventory.equipment()
    .filter(equipment => equipment !== "isolation" || isolationHelps)
    .filter(equipment => canImproveGuestWith(equipment, bedroom.guest!) && bedroom.acceptsEquipmentAt(equipment, hotel.now));
  const offers: Equipment[][] = [[]];
  for (const [index, first] of available.entries()) {
    offers.push([first]);
    if (bedroom.freeEquipmentSlots() < 2) continue;
    for (const second of available.slice(index + 1)) offers.push([first, second]);
  }
  return offers.filter(offer => !wastesEquipmentAtMidnight(bedroom, hotel, offer))
    .map(offer => offer.map(equipment => new EquipAction({ equipment, bedroom: bedroom.id })));
}

function wastesEquipmentAtMidnight(bedroom: Bedroom, hotel: Hotel, equipment: readonly Equipment[]): boolean {
  const playsFireworks = bedroom.has("fireworks") || equipment.includes("fireworks");
  const hasNightLeft = bedroom.guest!.paymentsLeftAt(hotel.now) > 1;
  // The mattress is played first, so its bonus survives the fireworks.
  return playsFireworks && hasNightLeft && equipment.some(kind => kind !== "fireworks" && kind !== "mattress" && hotel.valuation.valueOf(kind).isGreaterThan(Money.ZERO));
}

/**
 * The room and guest are unchanged across layouts except for a move's
 * penalty. Only a neighbour's isolation (possibly removed by fireworks)
 * affects which of its guest's effects reach this bedroom.
 */
function neighbourhoodKey(rooms: readonly Room[], equipment: readonly (readonly EquipAction[])[], index: number): string {
  const room = rooms[index]!;
  let key = room.receptionKey;
  for (const action of equipment[index]!) key += "/" + action.equipment;
  for (const neighbour of room.neighbours) {
    const bedroom = rooms[neighbour]!.bedroom;
    const has = (kind: Equipment) => bedroom.has(kind) || equipment[neighbour]!.some(action => action.equipment === kind);
    key += has("isolation") ? (has("fireworks") ? "2" : "1") : "0";
  }
  return key;
}
