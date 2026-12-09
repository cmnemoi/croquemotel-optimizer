import type { HotelGateway } from "../../../src/core/application/hotel-gateway.ts";
import type { Equipment } from "../../../src/core/domain/equipment.ts";
import type { Guest } from "../../../src/core/domain/guest.ts";
import type { Hotel } from "../../../src/core/domain/hotel.ts";
import type { Action } from "../../../src/core/domain/plan.ts";

/**
 * A fake game server holding one hotel. It refuses actions with its own copy
 * of the server's checks (`refusalReason`, `collectLostObject`), written
 * independently from the core so that replaying a plan proves something.
 */
export class InMemoryHotelGateway implements HotelGateway {
  #hotel: Hotel;
  readonly executed: Action[] = [];
  readonly #refusals = new Map<string, string>();

  constructor(hotel: Hotel) {
    this.#hotel = hotel;
  }

  /** The game will refuse to place this guest, with this message. */
  refuseToPlace(guestId: string, reason: string): void {
    this.#refusals.set(guestId, reason);
  }

  welcome(guest: Guest): void {
    this.#hotel = this.#hotel.withWaitingGuest(guest);
  }

  async snapshot(): Promise<Hotel> {
    return this.#hotel;
  }

  /** This fake server shows no figures of its own. */
  async snapshotWithServerFigures() {
    return { hotel: this.#hotel, figures: [] };
  }

  async execute(action: Action): Promise<void> {
    const bedroom = this.#hotel.bedrooms.find(candidate => candidate.id === action.bedroomId);
    if (!bedroom) throw new Error("Pièce introuvable");
    if (action.kind === "collect") {
      if (!bedroom.forgottenItem) throw new Error("Rien à ramasser ici");
      this.#replaceBedroom(bedroom.withoutForgottenItem());
    } else if (action.kind === "equip") {
      this.#equip(bedroom, action.equipment);
    } else {
      const guest = this.#hotel.waitingGuests.find(waiting => waiting.id === action.guestId);
      if (!guest) throw new Error("Client introuvable");
      const refusal = this.#refusals.get(guest.id);
      if (refusal) throw new Error(refusal);
      if (bedroom.guest || bedroom.hasStaff) throw new Error("Cette chambre n'est pas libre");
      if (bedroom.forgottenItem) throw new Error("Un objet est à ramasser dans cette chambre");
      if (bedroom.constructionEnd !== null && bedroom.constructionEnd.hours > this.#hotel.now.hours) {
        throw new Error("Cette chambre est en travaux");
      }
      this.#hotel = this.#hotel.withoutWaitingGuest(guest);
      this.#replaceBedroom(bedroom.withGuest(guest));
    }
    this.executed.push(action);
  }

  /** The server's `equipRoom`, in its order of refusals. */
  #equip(bedroom: Hotel["bedrooms"][number], equipment: Equipment): void {
    if (bedroom.constructionEnd !== null && bedroom.constructionEnd.hours > this.#hotel.now.hours) throw new Error("Cette chambre est en travaux");
    if ((this.#hotel.inventory.copies[equipment] ?? 0) <= 0) throw new Error("Il ne vous en reste plus");
    if (bedroom.equipment.includes(equipment)) throw new Error("Cet équipement est déjà installé");
    if (bedroom.equipment.length >= 2) throw new Error("Trop d'équipements dans cette chambre");
    this.#hotel = this.#hotel.withInventory(this.#hotel.inventory.withoutOne(equipment));
    this.#replaceBedroom(bedroom.withEquipment(equipment));
  }

  #replaceBedroom(replacement: Hotel["bedrooms"][number]): void {
    this.#hotel = this.#hotel.withBedroom(replacement);
  }
}
