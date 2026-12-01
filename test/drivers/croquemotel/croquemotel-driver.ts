import pg from "pg";
import { applyPlan } from "../../../src/core/application/apply-plan.ts";
import { proposePlan, type ProposedPlan } from "../../../src/core/application/propose-plan.ts";
import type { Action } from "../../../src/core/domain/plan.ts";
import type { ResearchLevels } from "../../../src/core/domain/research.ts";
import { CroquemotelGateway, type Http } from "../../../src/infrastructure/croquemotel/croquemotel-gateway.ts";
import type { GameHotel } from "../../../src/infrastructure/croquemotel/game-format.ts";
import { NOON } from "../../dsl/hotel-dsl.ts";
import type { Sandbox } from "./sandbox.ts";
import type {
  ApplicationView,
  BedroomDeclaration,
  GuestDeclaration,
  HotelDriver,
  PlannedAction,
  PlanView,
  WaitingGuestDeclaration,
} from "../../dsl/hotel-driver.ts";
import { gameEquipment, gameMask, gameType, talentRows } from "./sandbox-rows.ts";

const HOTEL_ID = 1;
const HOURS_PER_DAY = 24;
const CHECKOUT_HOUR = 10;
const FAR_AWAY_HOURS = 10_000;
const LOBBY_POSITION = 50;

type Declared = {
  bedrooms: Map<string, BedroomDeclaration & { id: number }>;
  lodged: Map<string, GuestDeclaration & { id: number }>;
  waiting: Map<string, WaitingGuestDeclaration & { id: number }>;
};

/**
 * Runs the scenarios against a real server of the remake: the hotel is
 * written straight into its database, then read and changed through the real
 * gateway; satisfactions and gains are the server's own.
 */
export class CroquemotelDriver implements HotelDriver {
  readonly #declared: Declared = { bedrooms: new Map(), lodged: new Map(), waiting: new Map() };
  #level = 1;
  #research: ResearchLevels = { satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 };
  #nextId = 1000;
  #written = false;
  #lastPlan: ProposedPlan | null = null;
  readonly #sandbox: Sandbox;
  readonly #http: Http;
  readonly #gateway: CroquemotelGateway;

  constructor(sandbox: Sandbox) {
    this.#sandbox = sandbox;
    this.#http = (path, init) =>
      fetch(`${sandbox.url}${path}`, {
        method: init?.method ?? "GET",
        body: init?.body,
        headers: { Origin: sandbox.url, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
      });
    this.#gateway = new CroquemotelGateway(this.#http);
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

  async roomShownByGameOf(): Promise<string | null> {
    throw new Error("Only the userscript driver shows the game on screen");
  }

  makeServerAnnounce(): void {
    throw new Error("Only the userscript driver can make the server announce a figure");
  }

  async applyLastPlanWithDoubleClick(): Promise<ApplicationView> {
    throw new Error("Only the userscript driver has a button to click");
  }

  async proposePlan(): Promise<PlanView> {
    await this.#write();
    this.#lastPlan = await proposePlan(this.#gateway, { isOutOfTime: () => false });
    return this.#planView(this.#lastPlan);
  }

  async applyLastPlan(): Promise<ApplicationView> {
    if (!this.#lastPlan) throw new Error("No plan to apply");
    await this.#pendingArrival;
    const result = await applyPlan(this.#gateway, this.#lastPlan, { isOutOfTime: () => false });
    if (result.kind === "applied") return result;
    if (result.kind === "outdated") return { kind: "outdated", newPlan: this.#planView(result.newPlan) };
    if (result.refused.kind !== "assign") throw new Error("Only placements can be refused in these scenarios");
    return {
      kind: "refused",
      done: result.done.map(action => this.#plannedAction(action)),
      refusedGuest: this.#guestAlias(result.refused.guestId),
      reason: result.reason,
    };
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

  #planView(plan: ProposedPlan): PlanView {
    return {
      actions: plan.actions.map(action => this.#plannedAction(action)),
      guaranteedOptimal: plan.guaranteedOptimal,
      valueBefore: plan.valueBefore.amount,
      valueAfter: plan.valueAfter.amount,
      gaps: [],
      predictedSatisfactions: new Map(
        [...plan.predictedSatisfactions].map(([guestId, satisfaction]) => [this.#guestAlias(guestId), satisfaction.value]),
      ),
    };
  }

  #plannedAction(action: Action): PlannedAction {
    return action.kind === "collect"
      ? { kind: "collect", room: this.#bedroomAlias(action.bedroomId) }
      : { kind: "assign", guest: this.#guestAlias(action.guestId), room: this.#bedroomAlias(action.bedroomId) };
  }

  #bedroomAlias(bedroomId: string): string {
    return [...this.#declared.bedrooms].find(([, bedroom]) => String(bedroom.id) === bedroomId)?.[0] ?? `room ${bedroomId}`;
  }

  #guestAlias(guestId: string): string {
    const all = [...this.#declared.lodged, ...this.#declared.waiting];
    return all.find(([, guest]) => String(guest.id) === guestId)?.[0] ?? `guest ${guestId}`;
  }

  /** Writes the declared hotel into the sandbox's database, once, before the first read. */
  async writeHotel(): Promise<void> {
    await this.#write();
    await this.#pendingArrival;
  }

  /** The alias of the declared bedroom at this place, as the panel describes it. */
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
      await client.query(`INSERT INTO room (type, "floorId", position, level, damages) VALUES ('lobby', $1, $2, 0, 0)`, [floorIds.get(0), LOBBY_POSITION]);
      for (const talent of talentRows(HOTEL_ID, this.#research)) {
        await client.query(`INSERT INTO lab_talent ("hotelId", "talentId", level) VALUES ($1, $2, $3)`, [talent.hotelId, talent.talentId, talent.level]);
      }
      await client.query("COMMIT");
    });
  }

  async #writeHotel(client: pg.Client): Promise<void> {
    const today = NOON.day;
    await client.query(
      `UPDATE hotel SET level = $2, items = '{}', "pendingCampaigns" = '[]', "gameLog" = '[]',
        "lastWakeUpDay" = $3, "lastMidnightDay" = $3, "lastTaxDay" = $3, "nextEventHours" = $4,
        "lastClientAt" = $5, "lastSeenAt" = $5, "nextSpawnAt" = $6 WHERE id = $1`,
      [HOTEL_ID, this.#level, today, this.#nowHours() + FAR_AWAY_HOURS, this.#dateAt(this.#nowHours()), this.#dateAt(this.#nowHours() + FAR_AWAY_HOURS)],
    );
  }

  async #writeFloors(client: pg.Client): Promise<Map<number, number>> {
    const levels = new Set([0, ...[...this.#declared.bedrooms.values()].map(bedroom => bedroom.floor)]);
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
  }

  async #insertWaiting(client: pg.Client, alias: string): Promise<void> {
    const guest = this.#declared.waiting.get(alias)!;
    await this.#insertGuest(client, alias, { ...guest, room: "", leavesAfterNights: guest.stayNights }, [...this.#declared.waiting.keys()].indexOf(alias) + 1);
  }

  async #insertGuest(client: pg.Client, alias: string, guest: GuestDeclaration & { id: number }, queueOrder: number): Promise<void> {
    await client.query(
      `INSERT INTO guest (id, "hotelId", type, name, likes, dislikes, effects, "isVip", "movePenalty", "stayDays", "lastPayHours",
        "serviceEndHours", "activityEndHours", "troubleCount", "bonusHappy", "queueOrder", "baseHappyBonus", "pendingFriend")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12, $13, $14, $15, $16, false)`,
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
        this.#nowHours() + FAR_AWAY_HOURS,
        guest.troubles,
        guest.bonus,
        queueOrder,
        guest.masteryBonus,
      ],
    );
  }

  /** The sandbox's game hour now: its clock started at noon of day 5000 and runs a hundred times slower than real time. */
  #nowHours(): number {
    return (Date.now() - this.#sandbox.epochMs) / this.#sandbox.hourMs;
  }

  #dateAt(gameHours: number): Date {
    return new Date(this.#sandbox.epochMs + gameHours * this.#sandbox.hourMs);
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

