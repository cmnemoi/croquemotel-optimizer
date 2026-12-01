import type { HotelGateway, ServerFigures } from "../../core/application/hotel-gateway.ts";
import { Bedroom } from "../../core/domain/bedroom.ts";
import type { Equipment } from "../../core/domain/equipment.ts";
import { Guest, type GuestFamily } from "../../core/domain/guest.ts";
import { Hotel } from "../../core/domain/hotel.ts";
import type { Action } from "../../core/domain/plan.ts";
import { ResearchBonuses } from "../../core/domain/research.ts";
import { Stay } from "../../core/domain/stay.ts";
import { Damage } from "../../core/domain/values/damage.ts";
import { Effects } from "../../core/domain/values/effects.ts";
import { GameHour } from "../../core/domain/values/game-hour.ts";
import { HotelLevel } from "../../core/domain/values/hotel-level.ts";
import { RoomLevel } from "../../core/domain/values/room-level.ts";
import type { GameEquipment, GameGuest, GameHotel, GameResearch, GameRoom } from "./game-format.ts";

export type HttpResponse = { ok: boolean; status: number; json(): Promise<unknown> };
/** The part of `fetch` the adapter needs, so that tests can answer in the game's place. */
export type Http = (path: string, init?: { method: string; body: string }) => Promise<HttpResponse>;

/** The game's guest types, named the domain's way. */
export const FAMILIES: Readonly<Record<string, GuestFamily>> = {
  witch: "witch",
  business: "capitalist",
  fire: "pyromaniac",
  doll: "abomination",
  zombie: "zombie",
  flying: "hypnoCat",
  blob: "blob",
  aqua: "deafFish",
  frank: "hysteric",
  vegetal: "plant",
  ghost: "ghost",
  bomb: "bomb",
  gift: "parcel",
};

/** The game's equipment names, named the domain's way. */
export const EQUIPMENT: Readonly<Record<string, Equipment>> = {
  radiator: "radiator",
  humidifier: "humidifier",
  hifi_system: "hifi",
  dj: "dj",
  stink_bomb: "mummy",
  buffet: "buffet",
  old_buffet: "oldBuffet",
  friend: "friend",
  isolation: "isolation",
  mattress: "mattress",
  fireworks: "fireworks",
  wallet: "diamondBed",
  laby_cupboard: "cupboard",
};

/** Reads and changes the hotel through the game's own HTTP API, with the player's session. */
export class CroquemotelGateway implements HotelGateway {
  readonly #http: Http;
  readonly #guestNames = new Map<string, string>();

  constructor(http: Http) {
    this.#http = http;
  }

  async snapshot(): Promise<Hotel> {
    return (await this.snapshotWithServerFigures()).hotel;
  }

  /**
   * @spec snapshot.from-api
   * @spec snapshot.server-time
   * @spec snapshot.research-bonuses
   * @spec read.fail-loudly
   */
  async snapshotWithServerFigures(): Promise<{ hotel: Hotel; figures: ServerFigures[] }> {
    const game = (await this.#read("/api/hotel")) as GameHotel;
    const research = (await this.#read("/api/research/bonuses")) as GameResearch;
    const clock = new ServerClock(game.gameTime);
    const staffedRoomIds = new Set((game.staffs ?? []).flatMap(staff => (staff.room ? [staff.room.id] : [])));
    const bedrooms = game.floors.flatMap(floor =>
      floor.rooms.filter(room => room.type === "bed").map(room => bedroomFrom(room, floor.level, clock, staffedRoomIds)),
    );
    const hotel = new Hotel({
      now: clock.now(),
      level: HotelLevel.of(game.level),
      research: new ResearchBonuses({
        satisfactionBonus: research.satisfaction_bonus ?? 0,
        bombMastery: research.spec_bomb ?? 0,
        deafFishMastery: research.spec_aqua ?? 0,
        plantMastery: research.spec_vegetal ?? 0,
      }),
      bedrooms,
      waitingGuests: (game.waitingList ?? []).map(guest => guestFrom(guest, Stay.waiting(guest.stayDays))),
    });
    const figures = game.floors.flatMap(floor =>
      floor.rooms.flatMap(room =>
        room.guest && room.satisfaction !== undefined && room.gain !== undefined
          ? [{ guestId: String(room.guest.id), satisfaction: room.satisfaction, gain: room.gain }]
          : [],
      ),
    );
    for (const guest of [...(game.waitingList ?? []), ...game.floors.flatMap(floor => floor.rooms.flatMap(room => room.guest ?? []))]) {
      if (guest.name) this.#guestNames.set(String(guest.id), guest.name);
    }
    return { hotel, figures };
  }

  /** The name the game shows for a guest seen in the last read, for the player's eyes only. */
  guestName(guestId: string): string {
    return this.#guestNames.get(guestId) ?? `client ${guestId}`;
  }

  /** @spec apply.sequential @spec apply.stop-on-failure */
  async execute(action: Action): Promise<void> {
    if (action.kind === "collect") {
      await this.#send("/api/lost-objects/collect", { roomId: Number(action.bedroomId) });
    } else {
      await this.#send("/api/guest/assign", { guestId: Number(action.guestId), roomId: Number(action.bedroomId) });
    }
  }

  async #read(path: string): Promise<unknown> {
    const response = await this.#http(path);
    if (!response.ok) throw new Error(`The game refused to show the hotel: ${await reasonOf(response)}`);
    return response.json();
  }

  async #send(path: string, body: unknown): Promise<void> {
    const response = await this.#http(path, { method: "POST", body: JSON.stringify(body) });
    if (!response.ok) throw new Error(await reasonOf(response));
  }
}

/** Converts the server's dates to game hours with the server's own clock, never the browser's. */
class ServerClock {
  readonly #gameTime: GameHotel["gameTime"];

  constructor(gameTime: GameHotel["gameTime"]) {
    this.#gameTime = gameTime;
  }

  now(): GameHour {
    return GameHour.of(this.#gameTime.totalHours);
  }

  at(isoDate: string): GameHour {
    const elapsedMs = Date.parse(isoDate) - this.#gameTime.serverTime;
    return this.now().plusHours(elapsedMs / this.#gameTime.hourMs);
  }
}

function bedroomFrom(room: GameRoom, floor: number, clock: ServerClock, staffedRoomIds: ReadonlySet<number>): Bedroom {
  const guest = room.guest ? guestFrom(room.guest, Stay.lodgedUntil(departureOf(room.guest, room, clock))) : null;
  return new Bedroom({
    id: String(room.id),
    floor,
    position: room.position,
    level: RoomLevel.of(typeof room.level === "object" ? room.level.level : (room.level ?? 1)),
    damage: Damage.boundedFrom(room.damages ?? 0),
    equipment: [room.equipment1, room.equipment2].flatMap(equipmentFrom),
    guest,
    constructionEnd: room.buildingEndAt ? clock.at(room.buildingEndAt) : null,
    forgottenItem: room.itemToTake ?? null,
    hasStaff: staffedRoomIds.has(room.id),
  });
}

/** @spec read.unknown-data */
function departureOf(guest: GameGuest, room: GameRoom, clock: ServerClock): GameHour {
  if (!room.serviceEndAt) throw new Error(`Lodged guest ${guest.id} has no departure date`);
  return clock.at(room.serviceEndAt);
}

/** @spec read.unknown-data */
function guestFrom(guest: GameGuest, stay: Stay): Guest {
  const typeName = typeof guest.type === "object" ? guest.type.name : guest.type;
  const family = FAMILIES[typeName];
  if (!family) throw new Error(`Unknown guest family: ${typeName}`);
  return new Guest({
    id: String(guest.id),
    stay,
    family,
    isVip: guest.isVip ?? false,
    likes: Effects.fromServerMask(guest.likes ?? 0),
    dislikes: Effects.fromServerMask(guest.dislikes ?? 0),
    emits: Effects.fromServerMask(guest.effects ?? 0),
    masteryBonus: guest.baseHappyBonus ?? 0,
    bonus: guest.bonusHappy ?? 0,
    troubles: guest.troubleCount ?? 0,
    movePenalty: guest.movePenalty ?? 0,
  });
}

/** @spec read.unknown-data */
function equipmentFrom(equipment: GameEquipment | undefined): Equipment[] {
  if (!equipment) return [];
  const name = typeof equipment === "object" ? equipment.name : equipment;
  const known = EQUIPMENT[name];
  if (!known) throw new Error(`Unknown equipment: ${name}`);
  return [known];
}

async function reasonOf(response: HttpResponse): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string; message?: string } | null;
    return body?.error ?? body?.message ?? `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}
