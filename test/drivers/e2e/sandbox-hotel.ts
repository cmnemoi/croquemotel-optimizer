import { REPAIR_HOURS_PER_POINT } from "../../../src/core/domain/repair.ts";
import pg from "pg";
import type { Equipment } from "../../../src/core/domain/equipment.ts";
import type { ResearchLevels } from "../../../src/core/domain/research.ts";
import type { Http } from "../../../src/infrastructure/croquemotel/game-api.ts";
import type { GameHotel } from "../../../src/infrastructure/croquemotel/game-format.ts";
import { NOON } from "../../dsl/hotel-dsl.ts";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import type { Sandbox } from "./sandbox.ts";
import type { BedroomDeclaration, GuestDeclaration, LabDeclaration, ServiceMachineDeclaration, WaitingGuestDeclaration } from "../../dsl/hotel-driver.ts";
import { gameEquipment, gameMask, gameType, talentRows } from "./sandbox-rows.ts";
import type { Item } from "../../../src/core/domain/item.ts";
import { GAME_ITEM_NAMES } from "../../../src/infrastructure/croquemotel/croquemotel-gateway.ts";

const HOTEL_ID = 1;
const HOURS_PER_DAY = 24;
const CHECKOUT_HOUR = 10;
const FAR_AWAY_HOURS = 10_000;
const LOBBY_POSITION = 50;
/** The remake's `EPOCH_WEEKDAY`: day 0 of the game clock was a Friday (Monday = 0). */
const EPOCH_WEEKDAY = 4;

function weekdayOf(day: number): number {
  return (((day + EPOCH_WEEKDAY) % 7) + 7) % 7;
}

type Declared = {
  bedrooms: Map<string, BedroomDeclaration & { id: number }>;
  labs: Map<string, LabDeclaration & { id: number }>;
  lodged: Map<string, GuestDeclaration & { id: number }>;
  waiting: Map<string, WaitingGuestDeclaration & { id: number }>;
};

/**
 * The e2e driver's hotel: written straight into the database of a real
 * server of the remake, and read back from that server, whose satisfactions
 * and gains are the ones expected.
 */
export class SandboxHotel {
  readonly #declared: Declared = { bedrooms: new Map(), labs: new Map(), lodged: new Map(), waiting: new Map() };
  readonly #machines: ServiceMachineDeclaration[] = [];
  #level = 1;
  readonly #stock: Record<string, number> = {};
  #research: ResearchLevels = { satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 };
  #idleStaff = 0;
  #tokens = 0;
  #money = 0;
  #nextId = 1000;
  #written = false;
  readonly #sandbox: Sandbox;
  readonly #http: Http;

  constructor(sandbox: Sandbox) {
    this.#sandbox = sandbox;
    this.#http = (path, init) =>
      fetch(`${sandbox.url}${path}`, {
        method: init?.method ?? "GET",
        body: init?.body,
        headers: { Origin: sandbox.url, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
      });
  }

  declareTime(time: { day: number; hour: number }): void {
    if (time.day !== NOON.day || time.hour !== NOON.hour) throw new Error("The sandbox's clock is fixed at noon");
  }

  declareHotelLevel(level: number): void {
    this.#level = level;
  }

  declareResearch(research: ResearchLevels): void {
    if (research.satisfactionBonus > 0) throw new Error("No talent of the remake grants satisfaction_bonus");
    this.#research = research;
  }

  declareBedroom(alias: string, bedroom: BedroomDeclaration): void {
    this.#declared.bedrooms.set(alias, { ...bedroom, id: this.#nextId++ });
  }

  declareLab(alias: string, lab: LabDeclaration): void {
    this.#declared.labs.set(alias, { ...lab, id: this.#nextId++ });
  }

  declareServiceMachine(machine: ServiceMachineDeclaration): void {
    this.#machines.push(machine);
  }

  declareTokens(count: number): void {
    this.#tokens = count;
  }

  declareMoney(amount: number): void {
    this.#money = amount;
  }

  async tokensLeft(): Promise<number> {
    return (await this.#gameHotel()).tokens ?? 0;
  }

  declareIdleStaff(count: number): void {
    this.#idleStaff = count;
  }

  async repairedRooms(): Promise<string[]> {
    const staffs = (await this.#gameHotel()).staffs ?? [];
    return staffs.flatMap(staff => (staff.job === "housework" && staff.room ? [this.#bedroomAlias(String(staff.room.id))] : []));
  }

  async attendedRooms(): Promise<string[]> {
    const staffs = (await this.#gameHotel()).staffs ?? [];
    return staffs.flatMap(staff => (staff.job === "attend" && staff.room ? [this.#bedroomAlias(String(staff.room.id))] : []));
  }

  declareStock(item: Item, count: number): void {
    this.#stock[GAME_ITEM_NAMES[item]] = count;
  }

  declareLodgedGuest(alias: string, guest: GuestDeclaration): void {
    this.#declared.lodged.set(alias, { ...guest, id: this.#nextId++ });
  }

  declareWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void {
    this.#declared.waiting.set(alias, { ...guest, id: this.#nextId++ });
  }

  refuseToPlace(): void {
    throw new Error("The real game cannot be told to refuse one precise placement");
  }

  welcomeWaitingGuest(alias: string, guest: WaitingGuestDeclaration): void {
    this.#declared.waiting.set(alias, { ...guest, id: this.#nextId++ });
    this.#pendingArrival = this.#pendingArrival.then(() => this.#withDatabase(client => this.#insertWaiting(client, alias)));
  }

  #pendingArrival: Promise<void> = Promise.resolve();

  async satisfactionOf(guestAlias: string): Promise<number> {
    return (await this.#serverFigures(guestAlias)).satisfaction;
  }

  async nightGainOf(guestAlias: string): Promise<number> {
    return (await this.#serverFigures(guestAlias)).gain;
  }

  async roomOf(guestAlias: string): Promise<string | null> {
    const room = (await this.#gameHotel()).floors.flatMap(floor => floor.rooms).find(candidate => candidate.guest?.name === guestAlias);
    return room ? this.#bedroomAlias(String(room.id)) : null;
  }

  async isInHotel(guestAlias: string): Promise<boolean> {
    const hotel = await this.#gameHotel();
    const lodged = hotel.floors.flatMap(floor => floor.rooms).some(room => room.guest?.name === guestAlias);
    return lodged || (hotel.waitingList ?? []).some(guest => guest.name === guestAlias);
  }

  async #serverFigures(guestAlias: string): Promise<{ satisfaction: number; gain: number }> {
    const room = (await this.#gameHotel()).floors.flatMap(floor => floor.rooms).find(candidate => candidate.guest?.name === guestAlias);
    if (room?.satisfaction === undefined || room.gain === undefined) throw new Error(`The server shows no figures for ${guestAlias}`);
    return { satisfaction: room.satisfaction, gain: room.gain };
  }

  async #gameHotel(): Promise<GameHotel & { floors: Array<{ rooms: Array<{ guest?: { name?: string } | null }> }> }> {
    await this.#write();
    await this.#pendingArrival;
    return (await (await this.#http("/api/hotel")).json()) as never;
  }

  #bedroomAlias(bedroomId: string): string {
    return [...this.#declared.bedrooms].find(([, bedroom]) => String(bedroom.id) === bedroomId)?.[0] ?? `room ${bedroomId}`;
  }

  /** Writes the declared hotel into the sandbox's database, once, before the first read. */
  async writeHotel(): Promise<void> {
    await this.#write();
    await this.#pendingArrival;
  }

  /** The alias of the declared bedroom the game shows under this number. */
  bedroomAliasNumbered(number: number): string {
    const { floor, position } = this.#placeNumbered(number);
    return this.bedroomAliasAt(floor, position);
  }

  /** The alias of the declared Institute the game shows under this number. */
  labAliasNumbered(number: number): string {
    const { floor, position } = this.#placeNumbered(number);
    const found = [...this.#declared.labs].find(([, lab]) => lab.floor === floor && lab.position === position);
    if (!found) throw new Error(`No declared lab at floor ${floor}, position ${position}`);
    return found[0];
  }

  #placeNumbered(number: number): { floor: number; position: number } {
    const rooms = [...this.#declared.bedrooms.values(), ...this.#declared.labs.values()];
    const firstColumn = Math.min(0, LOBBY_POSITION, ...rooms.map(room => room.position));
    return { floor: Math.floor(number / 100), position: (number % 100) - 1 + firstColumn };
  }

  /** The alias of the declared bedroom at this place. */
  bedroomAliasAt(floor: number, position: number): string {
    const found = [...this.#declared.bedrooms].find(([, bedroom]) => bedroom.floor === floor && bedroom.position === position);
    if (!found) throw new Error(`No declared bedroom at floor ${floor}, position ${position}`);
    return found[0];
  }

  async #write(): Promise<void> {
    if (this.#written) return;
    this.#written = true;
    await this.#withDatabase(async client => {
      await client.query("BEGIN");
      for (const table of ["staff", "lab_talent", "guest", "room", "floor"]) {
        await client.query(`DELETE FROM "${table}" WHERE ${table === "room" ? `"floorId" IN (SELECT id FROM floor WHERE "hotelId" = $1)` : `"hotelId" = $1`}`, [HOTEL_ID]);
      }
      await this.#writeHotel(client);
      const floorIds = await this.#writeFloors(client);
      for (const [alias, guest] of this.#declared.lodged) await this.#insertGuest(client, alias, guest, 0);
      for (const alias of this.#declared.waiting.keys()) await this.#insertWaiting(client, alias);
      for (const bedroom of this.#declared.bedrooms.values()) await this.#insertBedroom(client, bedroom, floorIds);
      for (const lab of this.#declared.labs.values()) await this.#insertLab(client, lab, floorIds);
      for (const machine of this.#machines) {
        await client.query(`INSERT INTO room (type, "floorId", position, service) VALUES ('service', $1, $2, $3)`, [floorIds.get(machine.floor), machine.position, machine.service]);
      }
      await client.query(`INSERT INTO room (type, "floorId", position, level, damages) VALUES ('lobby', $1, $2, 0, 0)`, [floorIds.get(0), LOBBY_POSITION]);
      for (let staff = 0; staff < this.#idleStaff; staff++) await client.query(`INSERT INTO staff ("hotelId") VALUES ($1)`, [HOTEL_ID]);
      for (const talent of talentRows(HOTEL_ID, this.#research)) {
        await client.query(`INSERT INTO lab_talent ("hotelId", "talentId", level) VALUES ($1, $2, $3)`, [talent.hotelId, talent.talentId, talent.level]);
      }
      await client.query("COMMIT");
    });
  }

  async #writeHotel(client: pg.Client): Promise<void> {
    const today = NOON.day;
    // The server reads `lastTaxDay` as the Monday of the week whose tax was
    // settled; a later day looks invalid to it, and it charges the tax again,
    // which raises the hotel by one level in the middle of a scenario.
    const thisWeeksMonday = today - weekdayOf(today);
    await client.query(
      `UPDATE hotel SET level = $2, items = $8, "pendingCampaigns" = '[]', "gameLog" = '[]',
        "lastWakeUpDay" = $3, "lastMidnightDay" = $3, "lastTaxDay" = $7, "nextEventHours" = $4,
        "lastClientAt" = $5, "lastSeenAt" = $5, "nextSpawnAt" = $6, tokens = $9, money = $10 WHERE id = $1`,
      [HOTEL_ID, this.#level, today, this.#nowHours() + FAR_AWAY_HOURS, this.#dateAt(this.#nowHours()), this.#dateAt(this.#nowHours() + FAR_AWAY_HOURS), thisWeeksMonday, JSON.stringify(this.#stock), this.#tokens, this.#money],
    );
  }

  async #writeFloors(client: pg.Client): Promise<Map<number, number>> {
    const levels = new Set([0, ...[...this.#declared.bedrooms.values(), ...this.#declared.labs.values(), ...this.#machines].map(room => room.floor)]);
    const floorIds = new Map<number, number>();
    for (const level of levels) {
      const inserted = await client.query(
        `INSERT INTO floor ("hotelId", level, paint, wallpaper, "wallpaperTilt") VALUES ($1, $2, -1, 1, 0) RETURNING id`,
        [HOTEL_ID, level],
      );
      floorIds.set(level, inserted.rows[0].id);
    }
    return floorIds;
  }

  async #insertBedroom(client: pg.Client, bedroom: BedroomDeclaration & { id: number }, floorIds: Map<number, number>): Promise<void> {
    const lodged = [...this.#declared.lodged.values()].find(guest => guest.room === this.#bedroomAlias(String(bedroom.id)));
    const departure = lodged ? this.#dateAt((Math.floor(this.#nowHours() / HOURS_PER_DAY) + lodged.leavesAfterNights) * HOURS_PER_DAY + CHECKOUT_HOUR) : null;
    await client.query(
      `INSERT INTO room (id, type, "floorId", position, level, damages, equipment1, equipment2, "buildingEndAt", "itemToTake", "serviceEndAt", "guestId")
       VALUES ($1, 'bed', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        bedroom.id,
        floorIds.get(bedroom.floor),
        bedroom.position,
        bedroom.level,
        bedroom.damages,
        gameEquipment(bedroom.equipment[0]),
        gameEquipment(bedroom.equipment[1]),
        bedroom.constructionEndsInHours === null ? null : this.#dateAt(this.#nowHours() + bedroom.constructionEndsInHours),
        bedroom.forgottenItem,
        departure,
        lodged?.id ?? null,
      ],
    );
    if (bedroom.staffInside) {
      await client.query(`INSERT INTO staff ("hotelId", job, "jobEndHours", "roomId") VALUES ($1, 'repair', $2, $3)`, [
        HOTEL_ID,
        this.#nowHours() + FAR_AWAY_HOURS,
        bedroom.id,
      ]);
    }
    if (bedroom.repairing) {
      await client.query(`INSERT INTO staff ("hotelId", job, "jobEndHours", "roomId") VALUES ($1, 'housework', $2, $3)`, [
        HOTEL_ID,
        this.#nowHours() + REPAIR_HOURS_PER_POINT,
        bedroom.id,
      ]);
    }
  }

  async #insertLab(client: pg.Client, lab: LabDeclaration & { id: number }, floorIds: Map<number, number>): Promise<void> {
    const inHours = (hours: number | null) => (hours === null ? null : this.#dateAt(this.#nowHours() + hours));
    await client.query(
      `INSERT INTO room (id, type, "floorId", position, service, "buildingEndAt", "serviceEndAt", progress) VALUES ($1, 'special', $2, $3, 'lab', $4, $5, 0)`,
      [lab.id, floorIds.get(lab.floor), lab.position, inHours(lab.constructionEndsInHours), inHours(lab.busyForHours)],
    );
  }

  async #insertWaiting(client: pg.Client, alias: string): Promise<void> {
    const guest = this.#declared.waiting.get(alias)!;
    await this.#insertGuest(client, alias, { ...guest, room: "", leavesAfterNights: guest.stayNights }, [...this.#declared.waiting.keys()].indexOf(alias) + 1);
  }

  async #insertGuest(client: pg.Client, alias: string, guest: GuestDeclaration & { id: number }, queueOrder: number): Promise<void> {
    await client.query(
      `INSERT INTO guest (id, "hotelId", type, name, likes, dislikes, effects, "isVip", "movePenalty", "stayDays", "lastPayHours",
        "serviceEndHours", "activityEndHours", "troubleCount", "bonusHappy", "queueOrder", "baseHappyBonus", "serviceType", "pendingFriend")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, false)`,
      [
        guest.id,
        HOTEL_ID,
        gameType(guest.family),
        alias,
        gameMask(guest.likes),
        gameMask(guest.dislikes),
        gameMask(guest.emits),
        guest.vip,
        guest.movePenalty,
        Math.max(1, guest.leavesAfterNights),
        this.#nowHours(),
        this.#nowHours() + (guest.asksFor?.expiresInHours ?? FAR_AWAY_HOURS),
        this.#nowHours() + FAR_AWAY_HOURS,
        guest.troubles,
        guest.bonus,
        queueOrder,
        guest.masteryBonus,
        guest.asksFor?.service ?? null,
      ],
    );
  }

  /** The sandbox's game hour now: its clock started at noon of day 5000 and runs a hundred times slower than real time. */
  #nowHours(): number {
    return Duration.between(this.#sandbox.epochMs, Date.now()).dividedBy(this.#sandbox.gameHour);
  }

  #dateAt(gameHours: number): Date {
    return new Date(this.#sandbox.epochMs + gameHours * this.#sandbox.gameHour.milliseconds);
  }

  async #withDatabase<Result>(work: (client: pg.Client) => Promise<Result>): Promise<Result> {
    const client = new pg.Client({ connectionString: this.#sandbox.databaseUrl });
    await client.connect();
    try {
      return await work(client);
    } finally {
      await client.end();
    }
  }
}

