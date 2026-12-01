import { assessHotel } from "../../src/core/application/assess-hotel.ts";
import type { HotelGateway } from "../../src/core/application/hotel-gateway.ts";
import type { Bedroom, HotelSnapshot, ResearchBonuses } from "../../src/core/domain/hotel.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Effects } from "../../src/core/domain/values/effects.ts";
import { RoomLevel } from "../../src/core/domain/values/room-level.ts";
import type { BedroomDeclaration, GuestDeclaration, HotelDriver } from "../dsl/hotel-driver.ts";

/** Runs the core directly, with a hotel held in memory. Aliases are used as ids. */
export class InMemoryDriver implements HotelDriver {
  readonly #bedrooms = new Map<string, Bedroom>();
  #level = 1;
  #research: ResearchBonuses = { satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 };

  declareHotelLevel(level: number): void {
    this.#level = level;
  }

  declareResearch(research: ResearchBonuses): void {
    this.#research = research;
  }

  declareBedroom(alias: string, bedroom: BedroomDeclaration): void {
    this.#bedrooms.set(alias, {
      id: alias,
      floor: bedroom.floor,
      position: bedroom.position,
      level: RoomLevel.of(bedroom.level),
      damage: Damage.boundedFrom(bedroom.damages),
      equipment: bedroom.equipment,
      guest: null,
    });
  }

  declareLodgedGuest(alias: string, guest: GuestDeclaration): void {
    const bedroom = this.#bedrooms.get(guest.room);
    if (!bedroom) throw new Error(`Unknown bedroom ${guest.room}`);
    this.#bedrooms.set(guest.room, {
      ...bedroom,
      guest: {
        id: alias,
        family: guest.family,
        isVip: guest.vip,
        likes: Effects.of(...guest.likes),
        dislikes: Effects.of(...guest.dislikes),
        emits: Effects.of(...guest.emits),
        masteryBonus: guest.masteryBonus,
        bonus: guest.bonus,
        troubles: guest.troubles,
        movePenalty: guest.movePenalty,
      },
    });
  }

  async satisfactionOf(guestAlias: string): Promise<number> {
    const assessment = await assessHotel(this.#gateway());
    return assessment.satisfactionOf(guestAlias).value;
  }

  async nightGainOf(guestAlias: string): Promise<number> {
    const assessment = await assessHotel(this.#gateway());
    return assessment.nightGainOf(guestAlias).amount;
  }

  #gateway(): HotelGateway {
    const snapshot: HotelSnapshot = { level: this.#level, research: this.#research, bedrooms: [...this.#bedrooms.values()] };
    return { snapshot: async () => snapshot };
  }
}
