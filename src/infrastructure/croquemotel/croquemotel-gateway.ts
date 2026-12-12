import type { HotelGateway, ServerFigures } from "../../core/application/hotel-gateway.ts";
import { Bedroom } from "../../core/domain/bedroom.ts";
import { REPAIR_HOURS_PER_POINT } from "../../core/domain/repair.ts";
import type { Equipment } from "../../core/domain/equipment.ts";
import type { Item, UsableItem } from "../../core/domain/item.ts";
import { Guest, type GuestFamily } from "../../core/domain/guest.ts";
import { Hotel } from "../../core/domain/hotel.ts";
import { Inventory } from "../../core/domain/inventory.ts";
import type { Action } from "../../core/domain/plan.ts";
import { ResearchBonuses } from "../../core/domain/research.ts";
import { Stay } from "../../core/domain/stay.ts";
import { Damage } from "../../core/domain/values/damage.ts";
import { Duration } from "../../core/domain/values/duration.ts";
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

/** The game's items used at once on a bedroom, named the domain's way. */
export const USABLE: Readonly<Record<string, UsableItem>> = {
  present: "present",
  present_xl: "bigPresent",
  repair: "repairKit",
};

/** Items the plan does not use: the inventory only counts them. */
const OTHER_ITEMS: ReadonlySet<string> = new Set([
  "money",
  "randpaint",
  "randbottom",
  "randtexture",
  "randdeco",
  "randpaintwarm",
  "randpaintcool",
  "research",
  "research_gold",
]);

export const GAME_EQUIPMENT_NAMES = Object.fromEntries(Object.entries(EQUIPMENT).map(([gameName, equipment]) => [equipment, gameName])) as Record<Equipment, string>;
export const GAME_ITEM_NAMES = {
  ...GAME_EQUIPMENT_NAMES,
  ...Object.fromEntries(Object.entries(USABLE).map(([gameName, item]) => [item, gameName])),
} as Record<Item, string>;

/** Reads and changes the hotel through the game's own HTTP API, with the player's session. */
export class CroquemotelGateway implements HotelGateway {
  readonly #http: Http;
  readonly #guestNames = new Map<string, string>();
  readonly #roomNumbers = new Map<string, number>();
  /** Staff waiting in the hall at the last read; each is sent once. */
  #idleStaffIds: number[] = [];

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
   * @spec snapshot.staff
   * @spec snapshot.repairs
   * @spec read.fail-loudly
   */
  async snapshotWithServerFigures(): Promise<{ hotel: Hotel; figures: ServerFigures[] }> {
    const game = (await this.#read("/api/hotel")) as GameHotel;
    const research = (await this.#read("/api/research/bonuses")) as GameResearch;
    const staff = new StaffAtRead(game.staffs ?? []);
    this.#idleStaffIds = staff.idleIds();
    const hotel = hotelFrom(game, research, staff);
    this.#rememberRoomNumbers(game);
    this.#rememberGuestNames(game);
    return { hotel, figures: serverFiguresIn(game) };
  }

  #rememberRoomNumbers(game: GameHotel): void {
    const firstColumn = Math.min(0, ...roomsOf(game).map(room => room.position));
    for (const floor of game.floors) {
      for (const room of floor.rooms) this.#roomNumbers.set(String(room.id), floor.level * ROOM_NUMBERS_PER_FLOOR + (room.position - firstColumn) + 1);
    }
  }

  #rememberGuestNames(game: GameHotel): void {
    for (const guest of [...(game.waitingList ?? []), ...roomsOf(game).flatMap(room => room.guest ?? [])]) {
      if (guest.name) this.#guestNames.set(String(guest.id), guest.name);
    }
  }

  /** The name the game shows for a guest seen in the last read, for the player's eyes only. */
  guestName(guestId: string): string {
    return this.#guestNames.get(guestId) ?? `client ${guestId}`;
  }

  /**
   * The number the game shows for a bedroom seen in the last read — `_Room.getNumber`.
   *
   * @spec panel.room-numbers
   */
  roomNumber(bedroomId: string): number {
    const number = this.#roomNumbers.get(bedroomId);
    if (number === undefined) throw new Error(`No bedroom ${bedroomId} in the last read`);
    return number;
  }

  /** @spec apply.sequential @spec apply.stop-on-failure @spec apply.attend @spec apply.repair */
  async execute(action: Action): Promise<void> {
    const roomId = Number(action.bedroomId);
    if (action.kind === "collect") return this.#send("POST", "/api/lost-objects/collect", { roomId });
    if (action.kind === "equip") {
      return this.#send("PATCH", "/api/hotel/build/room", { room: roomId, type: "equip", equipment: GAME_EQUIPMENT_NAMES[action.equipment] });
    }
    if (action.kind === "use") return this.#send("PATCH", "/api/hotel/build/room", { room: roomId, type: "use", equipment: GAME_ITEM_NAMES[action.item] });
    if (action.kind === "move") return this.#send("POST", "/api/guest/move", { guestId: Number(action.guestId), roomId });
    if (action.kind === "attend" || action.kind === "repair") {
      const staffId = this.#idleStaffIds.shift();
      if (staffId === undefined) throw new Error("Aucun larbin libre");
      return this.#send("POST", "/api/staff/assign", { staffId, roomId });
    }
    return this.#send("POST", "/api/guest/assign", { guestId: Number(action.guestId), roomId });
  }

  async #read(path: string): Promise<unknown> {
    const response = await this.#http(path);
    if (!response.ok) throw new Error(`The game refused to show the hotel: ${await reasonOf(response)}`);
    return response.json();
  }

  async #send(method: "POST" | "PATCH", path: string, body: unknown): Promise<void> {
    const response = await this.#http(path, { method, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(await reasonOf(response));
  }
}

/** A room's number starts with its floor: 203 is the third room of the second floor. */
const ROOM_NUMBERS_PER_FLOOR = 100;

type GameStaff = NonNullable<GameHotel["staffs"]>[number];

/** The staff as the game sent them: who waits in the hall, and what the others do, in which room. */
class StaffAtRead {
  readonly #staff: readonly GameStaff[];

  constructor(staff: readonly GameStaff[]) {
    this.#staff = staff;
  }

  idleIds(): number[] {
    return this.#staff.filter(member => !member.room).map(member => member.id);
  }

  isIn(roomId: number): boolean {
    return this.#staff.some(member => member.room?.id === roomId);
  }

  attentionEndIn(roomId: number): GameHour | null {
    const jobEnd = this.#jobEndHoursIn(roomId, "attend");
    return jobEnd === null ? null : GameHour.of(jobEnd);
  }

  /** When the point of damage under repair ends, not the whole repair. */
  repairedPointEndHoursIn(roomId: number): number | null {
    return this.#jobEndHoursIn(roomId, "housework");
  }

  #jobEndHoursIn(roomId: number, job: string): number | null {
    const working = this.#staff.findLast(member => member.room?.id === roomId && member.job === job && typeof member.jobEndHours === "number");
    return working?.jobEndHours ?? null;
  }
}

function roomsOf(game: GameHotel): GameRoom[] {
  return game.floors.flatMap(floor => floor.rooms);
}

function hotelFrom(game: GameHotel, research: GameResearch, staff: StaffAtRead): Hotel {
  const clock = new ServerClock(game.gameTime);
  return new Hotel({
    now: clock.now(),
    level: HotelLevel.of(game.level),
    research: researchFrom(research),
    idleStaff: staff.idleIds().length,
    bedrooms: game.floors.flatMap(floor => floor.rooms.filter(room => room.type === "bed").map(room => bedroomFrom(room, floor.level, clock, staff))),
    waitingGuests: (game.waitingList ?? []).map(guest => guestFrom(guest, Stay.waiting(guest.stayDays))),
    inventory: inventoryFrom(game.items ?? {}),
  });
}

function researchFrom(research: GameResearch): ResearchBonuses {
  return new ResearchBonuses({
    satisfactionBonus: research.satisfaction_bonus ?? 0,
    bombMastery: research.spec_bomb ?? 0,
    deafFishMastery: research.spec_aqua ?? 0,
    plantMastery: research.spec_vegetal ?? 0,
    repairCost: research.repair_cost ?? 0,
    damageResistance: research.damage_resist ?? 0,
    fireMastery: research.spec_fire ?? 0,
    itemDrop: research.item_drop ?? 0,
    adaptability: research.adaptability ?? 0,
    attendCost: research.attend_cost ?? 0,
    attendChance: research.attend_chance ?? 0,
    attendDuration: research.attend_duration ?? 0,
  });
}

function serverFiguresIn(game: GameHotel): ServerFigures[] {
  return roomsOf(game).flatMap(room =>
    room.guest && room.satisfaction !== undefined && room.gain !== undefined ? [{ guestId: String(room.guest.id), satisfaction: room.satisfaction, gain: room.gain }] : [],
  );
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
    const sinceServerRead = Duration.between(this.#gameTime.serverTime, Date.parse(isoDate));
    return this.now().plusHours(sinceServerRead.dividedBy(Duration.ofMilliseconds(this.#gameTime.hourMs)));
  }
}

function bedroomFrom(room: GameRoom, floor: number, clock: ServerClock, staff: StaffAtRead): Bedroom {
  const lodged = room.guest ? guestFrom(room.guest, Stay.lodgedUntil(departureOf(room.guest, room, clock))) : null;
  const attentionEnd = staff.attentionEndIn(room.id);
  const bedroom = new Bedroom({
    id: String(room.id),
    floor,
    position: room.position,
    level: RoomLevel.of(typeof room.level === "object" ? room.level.level : (room.level ?? 1)),
    damage: Damage.boundedFrom(room.damages ?? 0),
    equipment: [room.equipment1, room.equipment2].flatMap(equipmentFrom),
    guest: lodged && attentionEnd ? lodged.withAttentionUntil(attentionEnd) : lodged,
    constructionEnd: room.buildingEndAt ? clock.at(room.buildingEndAt) : null,
    forgottenItem: room.itemToTake ?? null,
    hasStaff: staff.isIn(room.id),
  });
  const repairedPointEnd = staff.repairedPointEndHoursIn(room.id);
  return repairedPointEnd === null ? bedroom : bedroom.withRepairUntil(repairEndOf(repairedPointEnd, bedroom.damage.points));
}

/**
 * The server's `repairEndHours`: the point under way ends at `jobEndHours`,
 * each other one 2 min 30 later.
 *
 * @spec snapshot.repairs
 */
function repairEndOf(pointEndHours: number, damages: number): GameHour {
  return GameHour.of(pointEndHours + Math.max(0, damages - 1) * REPAIR_HOURS_PER_POINT);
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

/** @spec snapshot.inventory @spec read.unknown-data */
function inventoryFrom(items: Record<string, number>): Inventory {
  const copies: Partial<Record<Item, number>> = {};
  let otherItems = 0;
  for (const [name, count] of Object.entries(items)) {
    const item = EQUIPMENT[name] ?? USABLE[name];
    if (item) copies[item] = count;
    else if (OTHER_ITEMS.has(name)) otherItems += count;
    else throw new Error(`Unknown item: ${name}`);
  }
  return Inventory.of(copies, otherItems);
}

async function reasonOf(response: HttpResponse): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string; message?: string } | null;
    return body?.error ?? body?.message ?? `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}
