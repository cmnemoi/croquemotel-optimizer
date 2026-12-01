import type { Bedroom, Equipment, Guest, GuestFamily, HotelSnapshot } from "../../src/core/domain/hotel.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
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

/** Small hotels, small enough for a brute force, varied enough to exercise every rule. */
export function randomSmallHotel(random: () => number): HotelSnapshot {
  const pick = <Item>(items: readonly Item[]): Item => items[Math.floor(random() * items.length)]!;
  const chance = (probability: number) => random() < probability;
  const someEffects = (count: number) => Effects.of(...Array.from({ length: count }, () => pick(EFFECTS)));
  const guest = (id: string, stay: Guest["stay"]): Guest => ({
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
      bedrooms.push({
        id,
        floor,
        position,
        level: RoomLevel.of(pick([1, 1, 2, 3])),
        damage: Damage.of(chance(0.2) ? 1 + Math.floor(random() * 3) : 0),
        equipment: chance(0.3) ? [pick(EQUIPMENT)] : [],
        guest: lodged ? guest(`L${id}`, { kind: "lodged", departureHours: NOON_OF_DAY_5000 + 22 + 24 * Math.floor(random() * 3) }) : null,
        constructionEndHours: null,
        forgottenItem: !lodged && chance(0.15) ? "radiator" : null,
        hasStaff: !lodged && chance(0.1),
      });
    }
  }
  const waitingCount = Math.floor(random() * 4);
  return {
    now: NOON_OF_DAY_5000,
    level: 1 + Math.floor(random() * 5),
    research: { satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 },
    bedrooms,
    waitingGuests: Array.from({ length: waitingCount }, (_, index) =>
      guest(`W${index}`, { kind: "waiting", nights: 1 + Math.floor(random() * 3) }),
    ),
  };
}
