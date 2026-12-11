import type { Equipment } from "../../src/core/domain/equipment.ts";
import { Bedroom } from "../../src/core/domain/bedroom.ts";
import { Guest, type GuestTraits } from "../../src/core/domain/guest.ts";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { ResearchBonuses } from "../../src/core/domain/research.ts";
import { Stay } from "../../src/core/domain/stay.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Effects } from "../../src/core/domain/values/effects.ts";
import { GameHour } from "../../src/core/domain/values/game-hour.ts";
import { HotelLevel } from "../../src/core/domain/values/hotel-level.ts";
import { RoomLevel } from "../../src/core/domain/values/room-level.ts";

/** Builders for direct domain tests; scenarios go through the DSL instead. */
export function aGuest(id: string, traits: Partial<GuestTraits> = {}): Guest {
  return new Guest({
    id,
    stay: Stay.waiting(1),
    family: "witch",
    isVip: false,
    likes: Effects.of(),
    dislikes: Effects.of(),
    emits: Effects.of(),
    masteryBonus: 0,
    bonus: 0,
    troubles: 0,
    movePenalty: 0,
    ...traits,
  });
}

export function aBedroom(id: string, position: number, guest: Guest | null = null, equipment: Equipment[] = []): Bedroom {
  return new Bedroom({
    id,
    floor: 1,
    position,
    level: RoomLevel.of(1),
    damage: Damage.of(0),
    equipment,
    guest,
    constructionEnd: null,
    forgottenItem: null,
    hasStaff: false,
  });
}

export function aHotel(bedrooms: Bedroom[], waitingGuests: Guest[] = [], inventory = Inventory.EMPTY): Hotel {
  return new Hotel({
    now: GameHour.of(5000 * 24 + 12),
    level: HotelLevel.of(1),
    research: new ResearchBonuses({ satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 }),
    bedrooms,
    waitingGuests,
    inventory,
  });
}
