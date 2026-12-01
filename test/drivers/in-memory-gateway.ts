import type { HotelGateway } from "../../src/core/application/hotel-gateway.ts";
import type { HotelSnapshot } from "../../src/core/domain/hotel.ts";
import type { Action } from "../../src/core/domain/plan.ts";

/**
 * A fake game server holding one hotel. It refuses actions with its own copy
 * of the server's checks (`refusalReason`, `collectLostObject`), written
 * independently from the core so that replaying a plan proves something.
 */
export class InMemoryHotelGateway implements HotelGateway {
  #hotel: HotelSnapshot;
  readonly executed: Action[] = [];
  readonly #refusals = new Map<string, string>();

  constructor(hotel: HotelSnapshot) {
    this.#hotel = hotel;
  }

  /** The game will refuse to place this guest, with this message. */
  refuseToPlace(guestId: string, reason: string): void {
    this.#refusals.set(guestId, reason);
  }

  welcome(guest: HotelSnapshot["waitingGuests"][number]): void {
    this.#hotel = { ...this.#hotel, waitingGuests: [...this.#hotel.waitingGuests, guest] };
  }

  async snapshot(): Promise<HotelSnapshot> {
    return this.#hotel;
  }

  async execute(action: Action): Promise<void> {
    const bedroom = this.#hotel.bedrooms.find(candidate => candidate.id === action.bedroomId);
    if (!bedroom) throw new Error("Pièce introuvable");
    if (action.kind === "collect") {
      if (!bedroom.forgottenItem) throw new Error("Rien à ramasser ici");
      this.#replaceBedroom({ ...bedroom, forgottenItem: null });
    } else {
      const guest = this.#hotel.waitingGuests.find(waiting => waiting.id === action.guestId);
      if (!guest) throw new Error("Client introuvable");
      const refusal = this.#refusals.get(guest.id);
      if (refusal) throw new Error(refusal);
      if (bedroom.guest || bedroom.hasStaff) throw new Error("Cette chambre n'est pas libre");
      if (bedroom.forgottenItem) throw new Error("Un objet est à ramasser dans cette chambre");
      if (bedroom.constructionEndHours !== null && bedroom.constructionEndHours > this.#hotel.now) {
        throw new Error("Cette chambre est en travaux");
      }
      this.#hotel = { ...this.#hotel, waitingGuests: this.#hotel.waitingGuests.filter(waiting => waiting !== guest) };
      this.#replaceBedroom({ ...bedroom, guest });
    }
    this.executed.push(action);
  }

  #replaceBedroom(replacement: HotelSnapshot["bedrooms"][number]): void {
    this.#hotel = {
      ...this.#hotel,
      bedrooms: this.#hotel.bedrooms.map(bedroom => (bedroom.id === replacement.id ? replacement : bedroom)),
    };
  }
}
