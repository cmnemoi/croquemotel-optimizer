import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Inventory } from "./inventory.ts";
import { ItemValuation } from "./item.ts";
import type { ResearchBonuses } from "./research.ts";
import { sortedById } from "./stable-order.ts";
import { GameHour } from "./values/game-hour.ts";
import { Integer } from "./values/number-sets.ts";
import type { HotelLevel } from "./values/hotel-level.ts";

export type HotelState = {
  /** The server's game hour at the instant the hotel was read. */
  now: GameHour;
  level: HotelLevel;
  research: ResearchBonuses;
  bedrooms: readonly Bedroom[];
  waitingGuests: readonly Guest[];
  inventory: Inventory;
  /** The player's rate for a token: what the items are worth. */
  valuation?: ItemValuation;
  /** Staff members waiting in the hall, free to be sent anywhere. */
  idleStaff?: number;
  /** Staff members at work at the reception, sent elsewhere after those of the hall. */
  receptionStaff?: number;
  /** How many staff members the reception takes. */
  receptionSeats?: number;
};

/** The hotel at one instant: the aggregate every rule reads. Changing it gives a new hotel. */
export class Hotel {
  readonly now: GameHour;
  readonly level: HotelLevel;
  readonly research: ResearchBonuses;
  readonly bedrooms: readonly Bedroom[];
  readonly waitingGuests: readonly Guest[];
  readonly inventory: Inventory;
  readonly valuation: ItemValuation;
  readonly idleStaff: number;
  readonly receptionStaff: number;
  readonly receptionSeats: number;
  /** Built on first use, and shared with the hotels derived from this one that keep every bedroom in its place. */
  #layout: Layout | null = null;
  #occupiedBedrooms: readonly Bedroom[] | null = null;

  constructor(state: HotelState) {
    this.now = state.now;
    this.level = state.level;
    this.research = state.research;
    this.bedrooms = state.bedrooms;
    this.waitingGuests = state.waitingGuests;
    this.inventory = state.inventory;
    this.valuation = state.valuation ?? ItemValuation.DEFAULT;
    this.idleStaff = Integer.from(0).require(state.idleStaff ?? 0, "A count of idle staff");
    this.receptionStaff = Integer.from(0).require(state.receptionStaff ?? 0, "A count of staff at the reception");
    this.receptionSeats = Integer.from(0).require(state.receptionSeats ?? 0, "A count of seats at the reception");
  }

  bedroom(bedroomId: string): Bedroom {
    const index = this.#placed().indexOf(bedroomId);
    if (index === undefined) throw new Error(`No bedroom ${bedroomId}`);
    return this.bedrooms[index]!;
  }

  /**
   * The bedrooms that differ from those of `before`, when this hotel was
   * derived from it bedroom by bedroom; null when it was built otherwise.
   */
  bedroomsChangedSince(before: Hotel): Bedroom[] | null {
    if (this.#layout === null || this.#layout !== before.#layout) return null;
    return this.bedrooms.filter((bedroom, index) => bedroom !== before.bedrooms[index]);
  }

  bedroomOf(guestId: string): Bedroom {
    const bedroom = this.bedrooms.find(candidate => candidate.guest?.id === guestId);
    if (!bedroom) throw new Error(`No lodged guest ${guestId}`);
    return bedroom;
  }

  waitingGuest(guestId: string): Guest {
    const guest = this.waitingGuests.find(candidate => candidate.id === guestId);
    if (!guest) throw new Error(`Guest ${guestId} is not waiting`);
    return guest;
  }

  /**
   * Left, right, above and below: the cross along which effects spread.
   *
   * @spec satisfaction.neighbor-effects
   */
  neighboursOf(bedroom: Bedroom): Bedroom[] {
    return this.#placed().neighbourIndexes(bedroom).map(index => this.bedrooms[index]!);
  }

  occupiedBedrooms(): readonly Bedroom[] {
    this.#occupiedBedrooms ??= this.bedrooms.filter(bedroom => bedroom.guest);
    return this.#occupiedBedrooms;
  }

  freeBedrooms(): Bedroom[] {
    return this.bedrooms.filter(bedroom => bedroom.acceptsGuestAt(this.now));
  }

  bedroomsWithForgottenItems(): Bedroom[] {
    return this.bedrooms.filter(bedroom => bedroom.forgottenItem);
  }

  withBedroom(replacement: Bedroom): Hotel {
    const layout = this.#placed();
    const current = this.bedroom(replacement.id);
    const bedrooms = [...this.bedrooms];
    bedrooms[layout.indexOf(replacement.id)!] = replacement;
    const replaced = this.#with({ bedrooms });
    const staysInPlace = current.floor === replacement.floor && current.position === replacement.position;
    if (staysInPlace) replaced.#layout = layout;
    return replaced;
  }

  withWaitingGuest(guest: Guest): Hotel {
    return this.#with({ waitingGuests: [...this.waitingGuests, guest] });
  }

  withoutWaitingGuest(guest: Guest): Hotel {
    return this.#with({ waitingGuests: this.waitingGuests.filter(waiting => waiting.id !== guest.id) });
  }

  withInventory(inventory: Inventory): Hotel {
    return this.#with({ inventory });
  }

  withIdleStaff(idleStaff: number): Hotel {
    return this.#with({ idleStaff });
  }

  /** @spec staff.reception-available */
  availableStaff(): number {
    return this.idleStaff + this.receptionStaff;
  }

  /**
   * One staff member leaves for a task: one of the hall if any, else one of
   * the reception.
   *
   * @spec staff.reception-available
   */
  withStaffSentToWork(): Hotel {
    if (this.idleStaff > 0) return this.#with({ idleStaff: this.idleStaff - 1 });
    return this.#with({ receptionStaff: this.receptionStaff - 1 });
  }

  /** @spec staff.back-to-reception */
  freeReceptionSeats(): number {
    return Math.max(0, this.receptionSeats - this.receptionStaff);
  }

  /** @spec staff.back-to-reception */
  canSendIdleStaffToReception(): boolean {
    return this.idleStaff > 0 && this.freeReceptionSeats() > 0;
  }

  /** @spec staff.back-to-reception */
  withStaffBackAtReception(): Hotel {
    return this.#with({ idleStaff: this.idleStaff - 1, receptionStaff: this.receptionStaff + 1 });
  }

  withValuation(valuation: ItemValuation): Hotel {
    return this.#with({ valuation });
  }

  /** The hotel as it will be once the changes are done, in order. */
  after(changes: readonly { appliedTo(hotel: Hotel): Hotel }[]): Hotel {
    return changes.reduce<Hotel>((current, change) => change.appliedTo(current), this);
  }

  /**
   * A text that changes whenever something the rules read changes, except
   * the clock and the order in which the server happens to list things.
   */
  fingerprint(): string {
    return this.#fingerprint();
  }

  /** The plan only reads these dates through remaining payments and construction status. */
  planningFingerprint(): string {
    return this.#fingerprint((key, date) => {
      if (key === "departure") return this.now.midnightsUntil(date);
      if (key === "constructionEnd") return date.isAfter(this.now);
      return date;
    });
  }

  #fingerprint(planningDate?: (key: string, date: GameHour) => number | boolean | GameHour): string {
    const { now: _clock, ...withoutClock } = this;
    const inStableOrder = {
      ...withoutClock,
      bedrooms: sortedById(this.bedrooms),
      waitingGuests: sortedById(this.waitingGuests),
    };
    return JSON.stringify(inStableOrder, (key, value) => {
      if (planningDate && value instanceof GameHour) return planningDate(key, value);
      return value && typeof value.list === "function" ? value.list() : value;
    });
  }

  #with(changes: Partial<HotelState>): Hotel {
    const changed = new Hotel({ ...this, ...changes });
    if (!changes.bedrooms) changed.#layout = this.#layout;
    return changed;
  }

  #placed(): Layout {
    this.#layout ??= new Layout(this.bedrooms);
    return this.#layout;
  }
}

/** Where each bedroom stands, in the list and in the building. */
class Layout {
  readonly #indexById: ReadonlyMap<string, number>;
  readonly #indexByPlace: ReadonlyMap<string, number>;
  readonly #neighbourIndexes = new Map<string, readonly number[]>();

  constructor(bedrooms: readonly Bedroom[]) {
    this.#indexById = new Map(bedrooms.map((bedroom, index) => [bedroom.id, index]));
    this.#indexByPlace = new Map(bedrooms.map((bedroom, index) => [placeOf(bedroom.floor, bedroom.position), index]));
  }

  indexOf(bedroomId: string): number | undefined {
    return this.#indexById.get(bedroomId);
  }

  /** Left, right, above and below. */
  neighbourIndexes({ floor, position }: { floor: number; position: number }): readonly number[] {
    const place = placeOf(floor, position);
    let indexes = this.#neighbourIndexes.get(place);
    if (!indexes) {
      indexes = [placeOf(floor, position - 1), placeOf(floor, position + 1), placeOf(floor - 1, position), placeOf(floor + 1, position)].flatMap(
        neighbour => this.#indexByPlace.get(neighbour) ?? [],
      );
      this.#neighbourIndexes.set(place, indexes);
    }
    return indexes;
  }
}

function placeOf(floor: number, position: number): string {
  return `${floor}:${position}`;
}
