import { Bedroom } from "../../src/core/domain/bedroom.ts";
import { Guest } from "../../src/core/domain/guest.ts";
import type { Equipment } from "../../src/core/domain/equipment.ts";
import type { GuestFamily } from "../../src/core/domain/guest.ts";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { ResearchBonuses } from "../../src/core/domain/research.ts";
import { Stay } from "../../src/core/domain/stay.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { GameHour } from "../../src/core/domain/values/game-hour.ts";
import { HotelLevel } from "../../src/core/domain/values/hotel-level.ts";
import { Effects, type Effect } from "../../src/core/domain/values/effects.ts";
import { RoomLevel } from "../../src/core/domain/values/room-level.ts";

const EFFECTS: Effect[] = ["neighborhood", "humidity", "heat", "noise", "smells", "food"];
const FAMILIES: GuestFamily[] = ["witch", "zombie", "ghost", "hysteric", "blob", "plant", "bomb", "deafFish", "parcel"];
const EQUIPMENT: Equipment[] = ["radiator", "humidifier", "dj", "friend", "isolation", "diamondBed"];
const NOON_OF_DAY_5000 = 5000 * 24 + 12;

/** A small pseudo-random generator (mulberry32): same seed, same hotels, on every machine. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** A small random hotel drawn by hand, for the unit tests that need one fixed hotel. The property tests use `hotel-arbitraries.ts`. */
export function randomSmallHotel(random: () => number): Hotel {
  const pick = <Item>(items: readonly Item[]): Item => items[Math.floor(random() * items.length)]!;
  const chance = (probability: number) => random() < probability;
  const someEffects = (count: number) => Effects.of(...Array.from({ length: count }, () => pick(EFFECTS)));
  const guest = (id: string, stay: Guest["stay"]): Guest => new Guest({
    id,
    stay,
    family: pick(FAMILIES),
    isVip: chance(0.1),
    likes: someEffects(Math.floor(random() * 3)),
    dislikes: someEffects(Math.floor(random() * 2)),
    emits: someEffects(1),
    masteryBonus: 0,
    bonus: Math.floor(random() * 4),
    troubles: Math.floor(random() * 2),
    movePenalty: 0,
  });

  const bedrooms: Bedroom[] = [];
  const floors = 1 + Math.floor(random() * 2);
  const width = 1 + Math.floor(random() * 3);
  for (let floor = 1; floor <= floors; floor++) {
    for (let position = 0; position < width; position++) {
      const id = `R${floor}${position}`;
      const lodged = chance(0.4);
      bedrooms.push(new Bedroom({
        id,
        floor,
        position,
        level: RoomLevel.of(pick([1, 1, 2, 3])),
        damage: Damage.of(chance(0.2) ? 1 + Math.floor(random() * 3) : 0),
        equipment: chance(0.3) ? [pick(EQUIPMENT)] : [],
        guest: lodged ? guest(`L${id}`, Stay.lodgedUntil(GameHour.of(NOON_OF_DAY_5000 + 22 + 24 * Math.floor(random() * 3)))) : null,
        constructionEnd: null,
        forgottenItem: !lodged && chance(0.15) ? "radiator" : null,
        hasStaff: !lodged && chance(0.1),
      }));
    }
  }
  const waitingCount = Math.floor(random() * 4);
  return new Hotel({
    inventory: Inventory.EMPTY,
    now: GameHour.of(NOON_OF_DAY_5000),
    level: HotelLevel.of(1 + Math.floor(random() * 5)),
    research: new ResearchBonuses({ satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 }),
    bedrooms,
    waitingGuests: Array.from({ length: waitingCount }, (_, index) =>
      guest(`W${index}`, Stay.waiting(1 + Math.floor(random() * 3))),
    ),
  });
}
