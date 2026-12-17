import type { Bedroom } from "./bedroom.ts";
import { forEachLayout } from "./dispositions.ts";
import { canImproveGuestWith, type Equipment } from "./equipment.ts";
import type { Guest } from "./guest.ts";
import type { Hotel } from "./hotel.ts";
import { Outcome } from "./objective.ts";
import { placementSpace } from "./placement-space.ts";
import { EquipAction, UseAction, type Action } from "./plan.ts";
import { actionsReaching } from "./reaching.ts";
import type { SearchOptions } from "./search-options.ts";
import type { SearchTime } from "./search-time.ts";
import { Money } from "./values/money.ts";

/**
 * Gifts cannot change a neighbour's stay here, nor the chance of a drop across the hotel.
 * Without a Bomb, an effect a guest hates cannot pay, so only liked effects are offered.
 * Above level 1, the pocket never makes a beginner hotel, so a bedroom's offers do not
 * depend on the items the other bedrooms use, and the cache keyed on the neighbourhood holds.
 */
export function hasIndependentReceptions(hotel: Hotel): boolean {
  const guests = [...hotel.waitingGuests, ...hotel.occupiedBedrooms().map(bedroom => bedroom.guest!)];
  return hotel.idleStaff === 0 && !hotel.inventory.has("repairKit") && !hotel.level.isAtMost(1) &&
    hotel.valuation.moneyPerToken.amount >= 0 && guests.every(guest => guest.family !== "bomb" && !guest.isHysteric());
}

const GIFTS = ["present", "bigPresent"] as const;
type Gift = typeof GIFTS[number];
type GiftOffer = { action: UseAction | null; value: number; atTen: boolean };
type EquipmentStock = Partial<Record<Equipment, number>>;
type GiftStock = Record<Gift, number>;
type Room = { bedroom: Bedroom; receptionKey: string; neighbours: readonly number[]; equipmentOffers: readonly (readonly EquipAction[])[] };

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
  readonly #receptions = new Map<string, readonly GiftOffer[]>();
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
    const finished = forEachLayout(space, this.#time, (partial, settled) => {
      if (!this.#finished) return;
      if (this.#options.counts) this.#options.counts.dispositions++;
      const placements = actionsReaching(settled, space.freeBedrooms, space.moveCap);
      if (!placements) return;
      const rooms = roomsIn(partial);
      this.#tryEquipment(rooms, [], { ...partial.inventory.copies }, [...space.collected.actions, ...placements]);
    });
    return { best: this.#best, finished: finished && this.#finished };
  }

  #tryEquipment(rooms: readonly Room[], chosen: (readonly EquipAction[])[], stock: EquipmentStock, placements: readonly Action[]): void {
    if (!this.#withinBudget()) return;
    const room = rooms[chosen.length];
    if (!room) {
      this.#tryGifts(rooms, chosen, placements);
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

  #tryGifts(rooms: readonly Room[], equipment: readonly (readonly EquipAction[])[], placements: readonly Action[]): void {
    let equipped: Outcome | null = null;
    const reached = () => equipped ??= Outcome.of(this.#hotel, [...placements, ...equipment.flat()]);
    const offers = rooms.map((room, index) => this.#offersIn(room, equipment[index]!, neighbourhoodKey(rooms, equipment, index), reached));
    const remainingBest = Array(offers.length + 1).fill(0) as number[];
    for (let index = offers.length - 1; index >= 0; index--) {
      remainingBest[index] = remainingBest[index + 1]! + offers[index]![0]!.value;
    }
    if (this.#best.value.isGreaterThan(Money.of(remainingBest[0]!))) return;
    const stock: GiftStock = { present: this.#hotel.inventory.copies.present ?? 0, bigPresent: this.#hotel.inventory.copies.bigPresent ?? 0 };
    this.#tryGiftOffers(offers, remainingBest, stock, [], 0, 0, 0, [...placements, ...equipment.flat()]);
  }

  #offersIn(room: Room, equipment: readonly EquipAction[], key: string, reached: () => Outcome): readonly GiftOffer[] {
    const cached = this.#receptions.get(key);
    if (cached) {
      if (this.#options.counts) this.#options.counts.cacheHits++;
      return cached;
    }
    if (this.#options.counts) this.#options.counts.localEvaluations++;
    const outcome = reached();
    const equipmentCost = equipment.reduce((cost, action) => cost + this.#hotel.valuation.valueOf(action.equipment).amount, 0);
    const priced = (candidate: Outcome, action: UseAction | null): GiftOffer => {
      const stay = candidate.stayValueIn(room.bedroom.id);
      const giftCost = action ? this.#hotel.valuation.valueOf(action.item).amount : 0;
      return { action, value: stay.value.amount - equipmentCost - giftCost, atTen: stay.atTen };
    };
    const offers = [priced(outcome, null)];
    for (const gift of GIFTS) {
      const action = new UseAction({ item: gift, bedroom: room.bedroom.id });
      if (action.isAcceptedIn(outcome.reached)) offers.push(priced(outcome.then(action), action));
    }
    offers.sort((first, second) => second.value - first.value);
    if (this.#receptions.size < MAX_CACHED_RECEPTIONS) this.#receptions.set(key, offers);
    return offers;
  }

  /**
   * The sum of the best remaining offers, ignoring the stock, is an
   * upper bound. Even the best imaginable continuation cannot beat it.
   */
  #tryGiftOffers(
    offers: readonly (readonly GiftOffer[])[],
    remainingBest: readonly number[],
    stock: GiftStock,
    gifts: UseAction[],
    index: number,
    value: number,
    atTen: number,
    actions: readonly Action[],
  ): void {
    if (this.#best.value.isGreaterThan(Money.of(value + remainingBest[index]!))) return;
    if (!this.#withinBudget()) return;
    const choices = offers[index];
    if (!choices) {
      this.#consider(value, atTen, actions, gifts);
      return;
    }
    for (const offer of choices) {
      if (!this.#finished) break;
      const gift = offer.action;
      if (gift && stock[gift.item as Gift] === 0) continue;
      if (gift) {
        stock[gift.item as Gift]--;
        gifts.push(gift);
      }
      this.#tryGiftOffers(offers, remainingBest, stock, gifts, index + 1, value + offer.value, atTen + Number(offer.atTen), actions);
      if (gift) {
        stock[gift.item as Gift]++;
        gifts.pop();
      }
    }
  }

  #consider(value: number, atTen: number, actions: readonly Action[], gifts: readonly UseAction[]): void {
    if (this.#best.value.isSameAs(Money.of(value))) {
      if (atTen < this.#best.guestsAtTen) return;
      if (atTen === this.#best.guestsAtTen && actions.length + gifts.length > this.#best.actions.length) return;
    }
    const candidate = Outcome.of(this.#hotel, [...actions, ...gifts]);
    if (!candidate.isBetterThan(this.#best)) return;
    this.#best = candidate;
    this.#options.onProofBest?.();
  }

  #withinBudget(): boolean {
    this.#finished &&= !this.#time.isOver();
    return this.#finished;
  }
}

function roomsIn(hotel: Hotel): Room[] {
  const occupied = hotel.occupiedBedrooms();
  const indexOf = new Map(occupied.map((bedroom, index) => [bedroom.id, index]));
  return occupied.map(bedroom => {
    const guest = bedroom.guest!;
    const adjacent = hotel.neighboursOf(bedroom).flatMap(neighbour => indexOf.get(neighbour.id) ?? []);
    const neighbours = adjacent.filter(index => affects(occupied[index]!.guest!, guest));
    const isolationHelps = adjacent.some(index => {
      const other = occupied[index]!.guest!;
      return bothers(guest, other) || bothers(other, guest);
    });
    // Arbitrary ids need escaping only once per disposition, not per equipment combination.
    const receptionKey = JSON.stringify([bedroom.id, guest.id, guest.movePenalty, neighbours.map(index => occupied[index]!.guest!.id)]);
    return { bedroom, neighbours, receptionKey, equipmentOffers: equipmentOffersIn(bedroom, hotel, isolationHelps) };
  });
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
