import type { Bedroom } from "./bedroom.ts";
import type { Guest } from "./guest.ts";
import type { Inventory } from "./inventory.ts";
import type { ResearchBonuses } from "./research.ts";
import { GameHour } from "./values/game-hour.ts";
import type { HotelLevel } from "./values/hotel-level.ts";

export type HotelState = {
  /** The server's game hour at the instant the hotel was read. */
  now: GameHour;
  level: HotelLevel;
  research: ResearchBonuses;
  bedrooms: readonly Bedroom[];
  waitingGuests: readonly Guest[];
  inventory: Inventory;
};

/** The hotel at one instant: the aggregate every rule reads. Changing it gives a new hotel. */
export class Hotel {
  readonly now: GameHour;
  readonly level: HotelLevel;
  readonly research: ResearchBonuses;
  readonly bedrooms: readonly Bedroom[];
  readonly waitingGuests: readonly Guest[];
  readonly inventory: Inventory;

  constructor(state: HotelState) {
    this.now = state.now;
    this.level = state.level;
    this.research = state.research;
    this.bedrooms = state.bedrooms;
    this.waitingGuests = state.waitingGuests;
    this.inventory = state.inventory;
  }

  bedroom(bedroomId: string): Bedroom {
    const bedroom = this.bedrooms.find(candidate => candidate.id === bedroomId);
    if (!bedroom) throw new Error(`No bedroom ${bedroomId}`);
    return bedroom;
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

  neighboursOf(bedroom: Bedroom): Bedroom[] {
    return this.bedrooms.filter(other => bedroom.isCrossNeighbourOf(other));
  }

  occupiedBedrooms(): Bedroom[] {
    return this.bedrooms.filter(bedroom => bedroom.guest);
  }

  freeBedrooms(): Bedroom[] {
    return this.bedrooms.filter(bedroom => bedroom.acceptsGuestAt(this.now));
  }

  bedroomsWithForgottenItems(): Bedroom[] {
    return this.bedrooms.filter(bedroom => bedroom.forgottenItem);
  }

  withBedroom(replacement: Bedroom): Hotel {
    return this.#with({ bedrooms: this.bedrooms.map(bedroom => (bedroom.id === replacement.id ? replacement : bedroom)) });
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
    return new Hotel({ ...this, ...changes });
  }
}

function sortedById<Item extends { id: string }>(items: readonly Item[]): Item[] {
  return [...items].sort((first, second) => (first.id < second.id ? -1 : first.id > second.id ? 1 : 0));
}
