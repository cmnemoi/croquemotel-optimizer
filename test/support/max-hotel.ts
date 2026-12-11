import { Bedroom } from "../../src/core/domain/bedroom.ts";
import type { Equipment } from "../../src/core/domain/equipment.ts";
import { Guest, type GuestFamily } from "../../src/core/domain/guest.ts";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { ResearchBonuses } from "../../src/core/domain/research.ts";
import { Stay } from "../../src/core/domain/stay.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Effects, type Effect } from "../../src/core/domain/values/effects.ts";
import { GameHour } from "../../src/core/domain/values/game-hour.ts";
import { HotelLevel } from "../../src/core/domain/values/hotel-level.ts";
import { RoomLevel } from "../../src/core/domain/values/room-level.ts";
import { seededRandom } from "./random-hotels.ts";

const EFFECTS: Effect[] = ["neighborhood", "humidity", "heat", "noise", "smells", "food"];
const FAMILIES: GuestFamily[] = ["witch", "zombie", "ghost", "hysteric", "blob", "plant", "bomb", "deafFish"];
const EQUIPMENT: Equipment[] = ["buffet", "diamondBed", "dj", "friend", "hifi", "humidifier", "isolation", "mummy", "oldBuffet", "radiator"];
const NOON_OF_DAY_5000 = 5000 * 24 + 12;
const FLOORS = 7;
const BEDROOMS_PER_FLOOR = 21;

/**
 * The biggest hotel the game allows, 7 floors of 21 bedrooms, nearly full:
 * about 140 guests lodged, 15 waiting, 20 pieces of equipment in stock.
 */
export function maxHotel(seed: number): Hotel {
  const random = seededRandom(seed);
  const pick = <Item>(items: readonly Item[]): Item => items[Math.floor(random() * items.length)]!;
  const chance = (probability: number) => random() < probability;
  const some = (count: number) => Effects.of(...Array.from({ length: count }, () => pick(EFFECTS)));
  const guest = (id: string, stay: Stay) =>
    new Guest({
      id,
      stay,
      family: pick(FAMILIES),
      isVip: chance(0.1),
      likes: some(Math.floor(random() * 3)),
      dislikes: some(Math.floor(random() * 2)),
      emits: some(1),
      masteryBonus: 0,
      bonus: Math.floor(random() * 3),
      troubles: Math.floor(random() * 2),
      movePenalty: 0,
    });
  const bedrooms: Bedroom[] = [];
  for (let floor = 1; floor <= FLOORS; floor++) {
    for (let position = 0; position < BEDROOMS_PER_FLOOR; position++) {
      const id = `R${floor}-${position}`;
      bedrooms.push(
        new Bedroom({
          id,
          floor,
          position,
          level: RoomLevel.of(pick([1, 2, 3])),
          damage: Damage.of(chance(0.2) ? 1 + Math.floor(random() * 2) : 0),
          equipment: chance(0.2) ? [pick(EQUIPMENT)] : [],
          guest: chance(0.95) ? guest(`L${id}`, Stay.lodgedUntil(GameHour.of(NOON_OF_DAY_5000 + 22 + 24 * Math.floor(random() * 4)))) : null,
          constructionEnd: null,
          forgottenItem: null,
          hasStaff: false,
        }),
      );
    }
  }
  const stock: Partial<Record<Equipment, number>> = {};
  for (let piece = 0; piece < 20; piece++) {
    const equipment = pick(EQUIPMENT);
    stock[equipment] = (stock[equipment] ?? 0) + 1;
  }
  return new Hotel({
    inventory: Inventory.of(stock),
    now: GameHour.of(NOON_OF_DAY_5000),
    level: HotelLevel.of(3),
    research: new ResearchBonuses({ satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 }),
    bedrooms,
    waitingGuests: Array.from({ length: 15 }, (_, index) => guest(`W${index}`, Stay.waiting(1 + Math.floor(random() * 3)))),
  });
}
