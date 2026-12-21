import { repairEndFor } from "../../../src/core/domain/repair.ts";
import { attentionEndFor } from "../../../src/core/domain/attention.ts";
import type { HotelGateway } from "../../../src/core/application/hotel-gateway.ts";
import type { Equipment } from "../../../src/core/domain/equipment.ts";
import type { UsableItem } from "../../../src/core/domain/item.ts";
import { Damage } from "../../../src/core/domain/values/damage.ts";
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

  /** Every staff member repairing a bedroom is done and back in the hall. */
  finishRepairs(): void {
    const repairing = this.#hotel.bedrooms.filter(bedroom => bedroom.isUnderRepair());
    for (const bedroom of repairing) this.#replaceBedroom(bedroom.withoutRepair());
    this.#hotel = this.#hotel.withIdleStaff(this.#hotel.idleStaff + repairing.length);
  }

  /** The guest leaves the queue. */
  sendAway(guestId: string): void {
    this.#hotel = this.#hotel.withoutWaitingGuest(this.#hotel.waitingGuest(guestId));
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
    if (action.kind === "buy") {
      // The server's `buy`: refused without the tokens, the item in stock at once.
      if (!action.isAcceptedIn(this.#hotel)) throw new Error("Pas assez de jetons");
      this.#hotel = action.appliedTo(this.#hotel);
      this.executed.push(action);
      return;
    }
    if (action.kind === "sacrifice") {
      this.#sacrifice(action.guestId, action.labId);
      this.executed.push(action);
      return;
    }
    const bedroom = this.#hotel.bedrooms.find(candidate => candidate.id === action.bedroomId);
    if (!bedroom) throw new Error("Pièce introuvable");
    if (action.kind === "collect") {
      if (!bedroom.forgottenItem) throw new Error("Rien à ramasser ici");
      this.#replaceBedroom(bedroom.withoutForgottenItem());
    } else if (action.kind === "equip") {
      this.#equip(bedroom, action.equipment);
    } else if (action.kind === "use") {
      this.#use(bedroom, action.item);
    } else if (action.kind === "move") {
      this.#move(action.guestId, bedroom);
    } else if (action.kind === "attend") {
      this.#attend(bedroom);
    } else if (action.kind === "repair") {
      this.#repair(bedroom);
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

  /** The server's `assignGuestToLabRoom`, in its order of refusals; nobody is spared here. */
  #sacrifice(guestId: string, labId: string): void {
    const guest = this.#hotel.waitingGuests.find(waiting => waiting.id === guestId);
    if (!guest) throw new Error("Client introuvable");
    const lab = this.#hotel.labs.find(candidate => candidate.id === labId);
    if (!lab) throw new Error("Pièce introuvable");
    if (lab.constructionEnd !== null && lab.constructionEnd.hours > this.#hotel.now.hours) throw new Error("RoomUnderConstruction");
    if (lab.serviceEnd !== null && lab.serviceEnd.hours > this.#hotel.now.hours) throw new Error("RoomUnderService");
    this.#hotel = this.#hotel.withoutWaitingGuest(guest).withEveryGuestTroubled().withLab(lab.servingFrom(this.#hotel.now));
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

  /** The server's `moveGuest`, in its order of refusals; the staff follows its guest. */
  #move(guestId: string, destination: Hotel["bedrooms"][number]): void {
    const origin = this.#hotel.bedrooms.find(candidate => candidate.guest?.id === guestId);
    if (!origin) throw new Error("Ce client n'est dans aucune chambre");
    if (destination.id === origin.id) throw new Error("Ce client est déjà dans cette chambre");
    if (destination.guest || destination.hasStaff) throw new Error("RoomNotVacant");
    if (destination.constructionEnd !== null && destination.constructionEnd.hours > this.#hotel.now.hours) throw new Error("RoomUnderConstruction");
    if (destination.forgottenItem) throw new Error("ItemToPick");
    const guest = origin.guest!;
    const departureDay = Math.floor(guest.stay.departure!.hours / 24);
    if (departureDay === Math.floor(this.#hotel.now.hours / 24)) throw new Error("CantMoveOnLastDay");
    const moved = guest.withMovePenalty(this.#hotel.research.adaptability >= 1 ? -1 : -2);
    this.#replaceBedroom(origin.withGuest(null).withStaff(false));
    this.#replaceBedroom(destination.withGuest(moved).withStaff(origin.hasStaff));
  }

  /** The server's staff `assign` to an occupied bedroom, in its order of refusals; whether the attentions succeed is left to the game. */
  #attend(bedroom: Hotel["bedrooms"][number]): void {
    if (this.#hotel.idleStaff === 0) throw new Error("Larbin introuvable");
    if (bedroom.hasStaff) throw new Error("OnlyOneStaff");
    if (!bedroom.guest) throw new Error(bedroom.damage.points > 0 ? "Pas de client à choyer" : "UselessCleaning");
    const end = attentionEndFor(bedroom.guest, this.#hotel);
    if (bedroom.guest.stay.departure && !bedroom.guest.stay.departure.isAfter(end)) throw new Error("TooLateToAttend");
    this.#hotel = this.#hotel.withIdleStaff(this.#hotel.idleStaff - 1);
    this.#replaceBedroom(bedroom.withGuest(bedroom.guest.withAttentionUntil(end)).withStaff(true));
  }

  /** The server's staff `assign` to an empty bedroom, in its order of refusals: it is clean once every point is repaired. */
  #repair(bedroom: Hotel["bedrooms"][number]): void {
    if (this.#hotel.idleStaff === 0) throw new Error("Larbin introuvable");
    if (bedroom.hasStaff) throw new Error("OnlyOneStaff");
    if (bedroom.guest) throw new Error("Ce n'est pas une réparation");
    if (bedroom.damage.points === 0) throw new Error("UselessCleaning");
    this.#hotel = this.#hotel.withIdleStaff(this.#hotel.idleStaff - 1);
    this.#replaceBedroom(bedroom.withRepairUntil(repairEndFor(bedroom, this.#hotel)));
  }

  /** The server's `useRoomItem`, in its order of refusals. */
  #use(bedroom: Hotel["bedrooms"][number], item: UsableItem): void {
    if (bedroom.constructionEnd !== null && bedroom.constructionEnd.hours > this.#hotel.now.hours) throw new Error("Cette chambre est en travaux");
    if ((this.#hotel.inventory.copies[item] ?? 0) <= 0) throw new Error("Vous n'avez plus cet objet dans votre inventaire");
    if (item === "repairKit") {
      if (bedroom.damage.points === 0) throw new Error("RoomNotDirty");
      this.#replaceBedroom(bedroom.withDamage(Damage.of(0)));
    } else {
      if (!bedroom.guest) throw new Error("InvalidRoom");
      if (bedroom.guest.bonus > 0) throw new Error("PresentForbidden");
      this.#replaceBedroom(bedroom.withGuest(bedroom.guest.withExtraBonus(item === "bigPresent" ? 2 : 1)));
    }
    this.#hotel = this.#hotel.withInventory(this.#hotel.inventory.withoutOne(item));
  }

  #replaceBedroom(replacement: Hotel["bedrooms"][number]): void {
    this.#hotel = this.#hotel.withBedroom(replacement);
  }
}
