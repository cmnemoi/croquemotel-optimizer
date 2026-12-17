import * as fc from "fast-check";
import { Bedroom } from "../../src/core/domain/bedroom.ts";
import { PLACEABLE_EQUIPMENT, type Equipment } from "../../src/core/domain/equipment.ts";
import { Guest, type GuestFamily } from "../../src/core/domain/guest.ts";
import { Hotel } from "../../src/core/domain/hotel.ts";
import { Inventory } from "../../src/core/domain/inventory.ts";
import { USABLE_ITEMS, type Item } from "../../src/core/domain/item.ts";
import { ResearchBonuses } from "../../src/core/domain/research.ts";
import { Stay } from "../../src/core/domain/stay.ts";
import { Damage } from "../../src/core/domain/values/damage.ts";
import { Effects, type Effect } from "../../src/core/domain/values/effects.ts";
import { GameHour } from "../../src/core/domain/values/game-hour.ts";
import { HotelLevel } from "../../src/core/domain/values/hotel-level.ts";
import { RoomLevel } from "../../src/core/domain/values/room-level.ts";
import { snapshotForReplay } from "../../src/infrastructure/userscript/diagnostic.ts";

/**
 * The hotels of the property tests, described to fast-check rather than
 * drawn by hand: when a property fails, fast-check shrinks the hotel
 * (fewer bedrooms, fewer guests, fewer items, smaller numbers) to the
 * smallest one that still fails, and prints it in the diagnostic format,
 * ready for `node tools/replay.ts`.
 */

const EFFECTS: Effect[] = ["neighborhood", "humidity", "heat", "noise", "smells", "food"];
const FAMILIES: GuestFamily[] = ["witch", "zombie", "ghost", "hysteric", "blob", "plant", "bomb", "deafFish", "parcel"];
const EQUIPMENT: Equipment[] = ["radiator", "humidifier", "dj", "friend", "isolation", "diamondBed"];
const BUSY_EQUIPMENT: Equipment[] = ["radiator", "humidifier", "dj", "isolation", "mattress", "fireworks", "diamondBed"];
const BUSY_FAMILIES: GuestFamily[] = ["hysteric", "hysteric", "bomb", "bomb", "zombie", "ghost", "witch", "blob"];
export const ITEMS: readonly Item[] = [...PLACEABLE_EQUIPMENT, ...USABLE_ITEMS];
const NOON_OF_DAY_5000 = 5000 * 24 + 12;
const NO_RESEARCH = { satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 };

/** The seed of every property: the same hotels on every run, unless `PROPERTY_SEED` says otherwise. */
export const PROPERTY_SEED = Number(process.env.PROPERTY_SEED ?? 20261217);

/**
 * Checks a property on `numRuns` hotels, shrinking the first one that fails.
 * Since fast-check 5, even a synchronous property gives a promise: await it,
 * or the test passes whatever happens.
 */
export async function check(property: Parameters<typeof fc.assert>[0], numRuns: number): Promise<void> {
  await fc.assert(property, { seed: PROPERTY_SEED, numRuns });
}

/** The same values a property would get, to count how often something happens. */
export async function sampled<T>(arbitrary: fc.Arbitrary<T>, numRuns: number): Promise<T[]> {
  return [...(await fc.sample(arbitrary, { seed: PROPERTY_SEED, numRuns }))];
}

/** True with this probability; shrinks to false. */
export function chance(probability: number): fc.Arbitrary<boolean> {
  return fc.oneof(
    { arbitrary: fc.constant(false), weight: Math.round((1 - probability) * 100) },
    { arbitrary: fc.constant(true), weight: Math.round(probability * 100) },
  );
}

/** Some value with this probability, otherwise `absent`; shrinks to `absent`. */
export function sometimes<T>(probability: number, arbitrary: fc.Arbitrary<T>, absent: T): fc.Arbitrary<T> {
  return fc.tuple(chance(probability), arbitrary).map(([present, value]) => (present ? value : absent));
}

function effects(maxCount: number): fc.Arbitrary<Effects> {
  return fc.array(fc.constantFrom(...EFFECTS), { maxLength: maxCount }).map(list => Effects.of(...list));
}

type GuestTraits = Omit<ConstructorParameters<typeof Guest>[0], "id" | "stay">;

function guestTraits(families: readonly GuestFamily[], maxBonus: number, maxTroubles: number): fc.Arbitrary<GuestTraits> {
  return fc.record({
    family: fc.constantFrom(...families),
    isVip: chance(0.1),
    likes: effects(2),
    dislikes: effects(1),
    emits: fc.constantFrom(...EFFECTS).map(effect => Effects.of(effect)),
    masteryBonus: fc.constant(0),
    bonus: fc.integer({ min: 0, max: maxBonus }),
    troubles: fc.integer({ min: 0, max: maxTroubles }),
    movePenalty: fc.constant(0),
  });
}

/** Prints the hotel of a counterexample in the diagnostic format, which `tools/replay.ts` reads back. */
function replayable(hotel: Hotel): Hotel {
  Object.defineProperty(hotel, fc.toStringMethod, { value: () => JSON.stringify(snapshotForReplay(hotel)) });
  return hotel;
}

const smallBedroom = fc.record({
  lodged: chance(0.4),
  level: fc.constantFrom(1, 1, 2, 3),
  damage: sometimes(0.2, fc.integer({ min: 1, max: 3 }), 0),
  equipment: sometimes(0.3, fc.constantFrom(...EQUIPMENT).map(equipment => [equipment]), [] as Equipment[]),
  guest: guestTraits(FAMILIES, 3, 1),
  extraNights: fc.integer({ min: 0, max: 2 }),
  forgotten: chance(0.15),
  staff: chance(0.1),
});

/** Small hotels, small enough for a brute force, varied enough to exercise every rule: one or two floors of one to three bedrooms. The ground floor sets the width; with no `chain`, both shrink. */
export const smallHotel: fc.Arbitrary<Hotel> = fc
  .record({
    groundFloor: fc.array(smallBedroom, { minLength: 1, maxLength: 3 }),
    firstFloor: sometimes(0.5, fc.array(smallBedroom, { minLength: 3, maxLength: 3 }), null),
    level: fc.integer({ min: 1, max: 5 }),
    waiting: fc.array(fc.record({ traits: guestTraits(FAMILIES, 3, 1), nights: fc.integer({ min: 1, max: 3 }) }), { maxLength: 3 }),
  })
  .map(({ groundFloor, firstFloor, level, waiting }) => replayable(new Hotel({
    inventory: Inventory.EMPTY,
    now: GameHour.of(NOON_OF_DAY_5000),
    level: HotelLevel.of(level),
    research: new ResearchBonuses(NO_RESEARCH),
    bedrooms: [groundFloor, ...(firstFloor ? [firstFloor.slice(0, groundFloor.length)] : [])].flatMap((rooms, floorIndex) => rooms.map((room, position) => {
      const id = `R${floorIndex + 1}${position}`;
      return new Bedroom({
        id,
        floor: floorIndex + 1,
        position,
        level: RoomLevel.of(room.level),
        damage: Damage.of(room.damage),
        equipment: room.equipment,
        guest: room.lodged ? new Guest({ ...room.guest, id: `L${id}`, stay: Stay.lodgedUntil(GameHour.of(NOON_OF_DAY_5000 + 22 + 24 * room.extraNights)) }) : null,
        constructionEnd: null,
        forgottenItem: !room.lodged && room.forgotten ? "radiator" : null,
        hasStaff: !room.lodged && room.staff,
      });
    })),
    waitingGuests: waiting.map(({ traits, nights }, index) => new Guest({ ...traits, id: `W${index}`, stay: Stay.waiting(nights) })),
  })));

const busyBedroom = fc.record({
  lodged: chance(0.7),
  level: fc.constantFrom(1, 2, 3),
  damage: sometimes(0.3, fc.integer({ min: 0, max: 3 }), 0),
  equipment: sometimes(0.5, fc.uniqueArray(fc.constantFrom(...BUSY_EQUIPMENT), { minLength: 1, maxLength: 2 }), [] as Equipment[]),
  guest: guestTraits(BUSY_FAMILIES, 7, 2),
  extraNights: fc.integer({ min: 0, max: 4 }),
});

/**
 * Larger hotels where everything that reaches beyond a bedroom happens at
 * once: Hysterics, Bombs, night items, isolation, long stays.
 */
export const busyHotel: fc.Arbitrary<Hotel> = fc
  .record({
    rooms: fc.array(busyBedroom, { minLength: 12, maxLength: 12 }),
    level: fc.integer({ min: 1, max: 5 }),
    waiting: fc.array(fc.record({ traits: guestTraits(BUSY_FAMILIES, 7, 2), nights: fc.integer({ min: 1, max: 4 }) }), { minLength: 4, maxLength: 4 }),
  })
  .map(({ rooms, level, waiting }) => replayable(new Hotel({
    inventory: Inventory.of({ radiator: 2, isolation: 2, mattress: 2, fireworks: 2, present: 2, repairKit: 1 }),
    now: GameHour.of(NOON_OF_DAY_5000),
    level: HotelLevel.of(level),
    research: new ResearchBonuses(NO_RESEARCH),
    bedrooms: rooms.map((room, index) => {
      const floor = 1 + Math.floor(index / 4);
      const position = index % 4;
      const id = `R${floor}${position}`;
      return new Bedroom({
        id,
        floor,
        position,
        level: RoomLevel.of(room.level),
        damage: Damage.of(room.damage),
        equipment: room.equipment,
        guest: room.lodged ? new Guest({ ...room.guest, id: `L${id}`, stay: Stay.lodgedUntil(GameHour.of(NOON_OF_DAY_5000 + 22 + 24 * room.extraNights)) }) : null,
        constructionEnd: null,
        forgottenItem: null,
        hasStaff: false,
      });
    }),
    waitingGuests: waiting.map(({ traits, nights }, index) => new Guest({ ...traits, id: `W${index}`, stay: Stay.waiting(nights) })),
  })));

/** A stock of `minPicks` to `maxPicks` items drawn among all, at most `cap` copies of each. */
export function stock(minPicks: number, maxPicks: number, cap: number): fc.Arbitrary<Inventory> {
  return fc.array(fc.constantFrom(...ITEMS), { minLength: minPicks, maxLength: maxPicks }).map(items => {
    const copies: Partial<Record<Item, number>> = {};
    for (const item of items) copies[item] = Math.min(cap, (copies[item] ?? 0) + 1);
    return Inventory.of(copies);
  });
}

/** Builds a hotel from a tuple of generated parts, keeping it printable: for `fc.tuple(...).map`. */
export function derived<T extends unknown[]>(build: (...parts: T) => Hotel): (parts: T) => Hotel {
  return parts => replayable(build(...parts));
}

/** One extra damage per possible bedroom of a small hotel (six at most), applied in order. */
export function roomDamages(probability: number, max: number): fc.Arbitrary<number[]> {
  return fc.array(sometimes(probability, fc.integer({ min: 1, max }), 0), { minLength: 6, maxLength: 6 });
}
