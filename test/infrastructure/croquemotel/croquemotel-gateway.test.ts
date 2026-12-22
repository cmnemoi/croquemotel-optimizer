import { Hotel } from "../../../src/core/domain/hotel.ts";
import { ItemValuation } from "../../../src/core/domain/item.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyPlan } from "../../../src/core/application/apply-plan.ts";
import { compareWithServer } from "../../../src/core/application/compare-with-server.ts";
import { proposePlan } from "../../../src/core/application/propose-plan.ts";
import { searchingWithin } from "../../../src/core/application/search-plan.ts";
import { AssignAction, AttendAction, BuyAction, CollectAction, EquipAction, MoveAction, RepairAction, SacrificeAction, UseAction } from "../../../src/core/domain/plan.ts";
import { searchBestPlan } from "../../../src/core/domain/search.ts";
import { CroquemotelGateway } from "../../../src/infrastructure/croquemotel/croquemotel-gateway.ts";
import { FakeGameServer } from "./fake-game-server.ts";

const REAL = JSON.parse(readFileSync(new URL("./fixtures/real-hotel.json", import.meta.url), "utf8"));
const SERVER_TIME = 1_796_160_804_607;
const HOUR_MS = 3_600_000;
const NOW_HOURS = 137_374.5;
const TOMORROW = new Date(SERVER_TIME + 20 * HOUR_MS).toISOString();

function serverWith(hotel: unknown, research: unknown = {}): FakeGameServer {
  return new FakeGameServer()
    .replies("GET", "/api/hotel", { status: 200, body: hotel })
    .replies("GET", "/api/research/bonuses", { status: 200, body: research });
}

/** A small hotel in the game's own format, with one bedroom per override. */
function gameHotel(overrides: { rooms?: unknown[]; waitingList?: unknown[]; staffs?: unknown[]; level?: number; items?: Record<string, number> } = {}) {
  return {
    items: overrides.items,
    level: overrides.level ?? 2,
    gameTime: { totalHours: NOW_HOURS, serverTime: SERVER_TIME, hourMs: HOUR_MS },
    staffs: overrides.staffs ?? [],
    waitingList: overrides.waitingList ?? [],
    floors: [{ id: 1, level: 1, rooms: overrides.rooms ?? [] }],
  };
}

function gameBedroom(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id, type: "bed", position: 0, level: 1, damages: 0, equipment1: null, equipment2: null,
    buildingEndAt: null, itemToTake: null, serviceEndAt: null, ...overrides,
  };
}

function gameGuest(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id, type: "witch", likes: 0, dislikes: 0, effects: 0, isVip: false, movePenalty: 0, stayDays: 1,
    troubleCount: 0, bonusHappy: 0, baseHappyBonus: 0, ...overrides,
  };
}

/** @spec snapshot.from-api @spec oracle.compare */
test("on a real hotel read from the game, the core finds exactly the server's satisfactions and gains", async () => {
  const gateway = new CroquemotelGateway(serverWith(REAL.hotel, REAL.research).http);

  assert.deepEqual(await compareWithServer(gateway), []);
});

/** @spec oracle.compare */
test("a gap with the server is reported with the guest, the server's value and the computed one", async () => {
  const tampered = structuredClone(REAL.hotel);
  tampered.floors[1].rooms[2].satisfaction = 5;
  const gateway = new CroquemotelGateway(serverWith(tampered, REAL.research).http);

  assert.deepEqual(await compareWithServer(gateway), [{ guestId: "8681", figure: "satisfaction", server: 5, computed: 4 }]);
});

/** @spec snapshot.from-api */
test("the game's families and equipment names become the domain's", async () => {
  const hotel = gameHotel({
    rooms: [gameBedroom(10, { equipment1: { name: "hifi_system" }, equipment2: "wallet", serviceEndAt: TOMORROW, guest: gameGuest(1, { type: "frank" }) })],
    waitingList: [gameGuest(2, { type: "gift", stayDays: 3 })],
  });

  const snapshot = await new CroquemotelGateway(serverWith(hotel).http).snapshot();

  const bedroom = snapshot.bedroom("10");
  assert.deepEqual(bedroom.equipment, ["hifi", "diamondBed"]);
  assert.equal(bedroom.guest?.family, "hysteric");
  assert.equal(snapshot.waitingGuest("2").family, "parcel");
  assert.equal(snapshot.waitingGuest("2").paymentsLeftAt(snapshot.now), 4);
});

/** @spec snapshot.from-api */
test("only built bedrooms enter the hotel, on their floor and position", async () => {
  const hotel = gameHotel({
    rooms: [gameBedroom(10, { position: -1 }), { id: 11, type: "lobby", position: 1 }, { id: 12, type: "empty", position: 2 }],
  });

  const snapshot = await new CroquemotelGateway(serverWith(hotel).http).snapshot();

  assert.deepEqual(snapshot.bedrooms.map(bedroom => [bedroom.id, bedroom.floor, bedroom.position]), [["10", 1, -1]]);
});

/** @spec snapshot.from-api */
test("a staff member, a forgotten item or a running construction keep a bedroom from being free", async () => {
  const hotel = gameHotel({
    rooms: [
      gameBedroom(10),
      gameBedroom(11, { position: 2 }),
      gameBedroom(12, { position: 4, itemToTake: "radiator" }),
      gameBedroom(13, { position: 6, buildingEndAt: new Date(SERVER_TIME + HOUR_MS).toISOString() }),
      gameBedroom(14, { position: 8, buildingEndAt: new Date(SERVER_TIME - 1000).toISOString() }),
    ],
    staffs: [{ id: 1, job: "repair", room: { id: 11 } }],
  });

  const snapshot = await new CroquemotelGateway(serverWith(hotel).http).snapshot();

  assert.deepEqual(snapshot.freeBedrooms().map(bedroom => bedroom.id), ["10", "14"]);
  assert.equal(snapshot.bedroom("12").forgottenItem, "radiator");
});

/** @spec panel.room-numbers */
test("bedrooms are numbered like the game: a room at position -1 makes the first column -1", async () => {
  const gateway = new CroquemotelGateway(serverWith(REAL.hotel, REAL.research).http);

  await gateway.snapshot();

  assert.equal(gateway.directory.roomNumber("3761"), 101);
  assert.equal(gateway.directory.roomNumber("3755"), 103);
  assert.equal(gateway.directory.roomNumber("3756"), 104);
  assert.equal(gateway.directory.roomNumber("3759"), 204);
});

/** @spec panel.room-numbers */
test("without any room at a negative position, the first column is 0", async () => {
  const hotel = gameHotel({ rooms: [gameBedroom(10, { position: 0 }), gameBedroom(11, { position: 3 })] });
  const gateway = new CroquemotelGateway(serverWith(hotel).http);

  await gateway.snapshot();

  assert.equal(gateway.directory.roomNumber("10"), 101);
  assert.equal(gateway.directory.roomNumber("11"), 104);
});

/** @spec snapshot.server-time */
test("dates are converted with the server's clock, whatever the browser's clock says", async () => {
  const twoHoursLater = new Date(SERVER_TIME + 2 * HOUR_MS).toISOString();
  const hotel = gameHotel({ rooms: [gameBedroom(10, { serviceEndAt: twoHoursLater, guest: gameGuest(1) })] });

  const snapshot = await new CroquemotelGateway(serverWith(hotel).http).snapshot();

  assert.equal(snapshot.now.hours, NOW_HOURS);
  assert.equal(snapshot.bedroom("10").guest?.stay.departure?.hours, NOW_HOURS + 2);
});

/** @spec snapshot.research-bonuses */
test("research bonuses are read, and a talent never bought counts as 0", async () => {
  const research = { satisfaction_bonus: 1, spec_aqua: 2, adaptability: 1, repair_cost: 3, damage_resist: 1, spec_fire: 2, item_drop: 2, attend_chance: 3, attend_duration: 1 };

  const snapshot = await new CroquemotelGateway(serverWith(gameHotel(), research).http).snapshot();

  assert.deepEqual(
    { ...snapshot.research },
    { satisfactionBonus: 1, bombMastery: 0, deafFishMastery: 2, plantMastery: 0, repairCost: 3, damageResistance: 1, fireMastery: 2, itemDrop: 2, adaptability: 1, attendCost: 0, attendChance: 3, attendDuration: 1, paddedCell: 0 },
  );
});

/** @spec read.fail-loudly */
test("a hotel the player cannot read fails with the reason, instead of looking empty", async () => {
  const server = new FakeGameServer().replies("GET", "/api/hotel", { status: 401, body: { error: "Non connecté" } });

  await assert.rejects(new CroquemotelGateway(server.http).snapshot(), /Non connecté/);
});

/** @spec read.fail-loudly */
test("a network failure fails loudly", async () => {
  const server = new FakeGameServer().replies("GET", "/api/hotel", new TypeError("Failed to fetch"));

  await assert.rejects(new CroquemotelGateway(server.http).snapshot(), /Failed to fetch/);
});

/** @spec read.unknown-data */
test("an unknown guest family is refused instead of guessed", async () => {
  const hotel = gameHotel({ waitingList: [gameGuest(2, { type: "dragon" })] });

  await assert.rejects(new CroquemotelGateway(serverWith(hotel).http).snapshot(), /Unknown guest family: dragon/);
});

/** @spec read.unknown-data */
test("a lodged guest without a departure date is refused with a clear message", async () => {
  const hotel = gameHotel({ rooms: [gameBedroom(10, { serviceEndAt: null, guest: gameGuest(1) })] });

  await assert.rejects(new CroquemotelGateway(serverWith(hotel).http).snapshot(), /Lodged guest 1 has no departure date/);
});

/** @spec read.unknown-data */
test("an unknown equipment is refused instead of ignored", async () => {
  const hotel = gameHotel({ rooms: [gameBedroom(10, { equipment1: "jetpack" })] });

  await assert.rejects(new CroquemotelGateway(serverWith(hotel).http).snapshot(), /Unknown equipment: jetpack/);
});

/** @spec snapshot.inventory */
test("the inventory keeps the items the plan can use, under the domain's names", async () => {
  const hotel = gameHotel({ items: { radiator: 2, hifi_system: 1, stink_bomb: 0, mattress: 3, present: 4, randdeco: 1 } });

  const { inventory } = await new CroquemotelGateway(serverWith(hotel).http).snapshot();

  assert.deepEqual(inventory.copies, { hifi: 1, mattress: 3, present: 4, radiator: 2 });
  assert.equal(inventory.itemsInPocket, 11);
});

/** @spec snapshot.inventory */
test("a hotel without an inventory has an empty one", async () => {
  const { inventory } = await new CroquemotelGateway(serverWith(gameHotel()).http).snapshot();

  assert.equal(inventory.isEmpty(), true);
});

/** @spec read.unknown-data @spec snapshot.inventory */
test("an unknown item in the inventory is refused instead of ignored", async () => {
  const hotel = gameHotel({ items: { jetpack: 1 } });

  await assert.rejects(new CroquemotelGateway(serverWith(hotel).http).snapshot(), /Unknown item: jetpack/);
});

/** @spec equip.greedy @spec apply.sequential */
test("installing equipment uses the game's own request and name", async () => {
  const server = new FakeGameServer().replies("PATCH", "/api/hotel/build/room", { status: 200, body: {} });

  await new CroquemotelGateway(server.http).execute(new EquipAction({ equipment: "mummy", bedroom: "12" }));

  assert.deepEqual(server.requests, [{ method: "PATCH", path: "/api/hotel/build/room", body: { room: 12, type: "equip", equipment: "stink_bomb" } }]);
});

/** @spec apply.sequential */
test("placing a guest and collecting an item use the game's own requests", async () => {
  const server = new FakeGameServer()
    .replies("POST", "/api/lost-objects/collect", { status: 200, body: {} })
    .replies("POST", "/api/guest/assign", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);

  await gateway.execute(new CollectAction("12"));
  await gateway.execute(new AssignAction({ guest: "2", bedroom: "12" }));

  assert.deepEqual(server.requests, [
    { method: "POST", path: "/api/lost-objects/collect", body: { roomId: 12 } },
    { method: "POST", path: "/api/guest/assign", body: { guestId: 2, roomId: 12 } },
  ]);
});

/** @spec apply.sequential @spec item.present @spec move.free-destination */
test("using an item and moving a guest use the game's own requests and names", async () => {
  const server = new FakeGameServer()
    .replies("PATCH", "/api/hotel/build/room", { status: 200, body: {} })
    .replies("POST", "/api/guest/move", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);

  await gateway.execute(new UseAction({ item: "repairKit", bedroom: "12" }));
  await gateway.execute(new MoveAction({ guest: "2", bedroom: "14" }));

  assert.deepEqual(server.requests, [
    { method: "PATCH", path: "/api/hotel/build/room", body: { room: 12, type: "use", equipment: "repair" } },
    { method: "POST", path: "/api/guest/move", body: { guestId: 2, roomId: 14 } },
  ]);
});

/** @spec apply.stop-on-failure */
test("a refusal without a readable message rejects with the HTTP status", async () => {
  const unreadable = async () => ({ ok: false, status: 502, json: async () => Promise.reject(new SyntaxError("Unexpected token <")) });

  await assert.rejects(new CroquemotelGateway(unreadable).execute(new AssignAction({ guest: "2", bedroom: "12" })), /HTTP 502/);
});

/** @spec panel.placement-label */
test("the directory names the guests of the last read, and says so when it does not know one", async () => {
  const gateway = new CroquemotelGateway(serverWith(gameHotel({ waitingList: [gameGuest(2, { name: "Sorcemou" })] })).http);

  await gateway.snapshot();

  assert.equal(gateway.directory.guestName("2"), "Sorcemou");
  assert.equal(gateway.directory.guestName("9"), "client 9");
});

/** @spec snapshot.staff */
test("idle staff are counted, and a staff member attending a guest marks the end of the attentions", async () => {
  const end = NOW_HOURS + 3;
  const rooms = [
    gameBedroom(10, { serviceEndAt: new Date(SERVER_TIME + 100 * HOUR_MS).toISOString(), guest: gameGuest(1, { stayDays: 5 }) }),
    gameBedroom(11, { position: 1, serviceEndAt: new Date(SERVER_TIME + 100 * HOUR_MS).toISOString(), guest: gameGuest(2, { stayDays: 5 }) }),
  ];
  const staffs = [
    { id: 7, job: null, jobEndHours: null, room: null },
    { id: 8, job: null, jobEndHours: null, room: null },
    { id: 9, job: "attend", jobEndHours: end, room: { id: 11 } },
  ];

  const snapshot = await new CroquemotelGateway(serverWith(gameHotel({ rooms, staffs })).http).snapshot();

  assert.equal(snapshot.idleStaff, 2);
  assert.equal(snapshot.bedroom("10").guest?.attentionEndsAt ?? null, null);
  assert.equal(snapshot.bedroom("11").guest?.attentionEndsAt?.hours, end);
  assert.equal(snapshot.bedroom("11").hasStaff, true);
});

/** @spec apply.attend */
test("sending a staff member uses the game's own request with an idle staff member", async () => {
  const rooms = [gameBedroom(10, { serviceEndAt: new Date(SERVER_TIME + 100 * HOUR_MS).toISOString(), guest: gameGuest(1, { stayDays: 5 }) })];
  const staffs = [
    { id: 9, job: "attend", jobEndHours: NOW_HOURS + 1, room: { id: 12 } },
    { id: 7, job: null, jobEndHours: null, room: null },
  ];
  const server = serverWith(gameHotel({ rooms, staffs })).replies("POST", "/api/staff/assign", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);

  await gateway.snapshot();
  await gateway.execute(new AttendAction("10"));

  assert.deepEqual(server.requests.at(-1), { method: "POST", path: "/api/staff/assign", body: { staffId: 7, roomId: 10 } });
});

/** @spec snapshot.repairs */
test("a bedroom under repair is read clean, waiting for the end of its last point", async () => {
  const rooms = [gameBedroom(10, { damages: 3 })];
  const staffs = [{ id: 7, job: "housework", jobEndHours: NOW_HOURS + 0.01, room: { id: 10 } }];

  const snapshot = await new CroquemotelGateway(serverWith(gameHotel({ rooms, staffs })).http).snapshot();

  const bedroom = snapshot.bedroom("10");
  assert.equal(bedroom.damage.points, 0);
  assert.equal(bedroom.hasStaff, true);
  assert.ok(Math.abs(bedroom.repairEnd!.hours - (NOW_HOURS + 0.01 + 2 * 2.5 / 60)) < 1e-9);
  assert.equal(snapshot.idleStaff, 0);
});

/** @spec apply.repair */
test("sending a staff member to repair uses the same request as attentions", async () => {
  const staffs = [{ id: 7, job: null, jobEndHours: null, room: null }];
  const server = serverWith(gameHotel({ rooms: [gameBedroom(10, { damages: 3 })], staffs })).replies("POST", "/api/staff/assign", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);

  await gateway.snapshot();
  await gateway.execute(new RepairAction({ bedroom: "10", points: 3 }));

  assert.deepEqual(server.requests.at(-1), { method: "POST", path: "/api/staff/assign", body: { staffId: 7, roomId: 10 } });
});

/** @spec apply.stop-on-failure */
test("a refusal of the game rejects with the game's message", async () => {
  const server = new FakeGameServer().replies("POST", "/api/guest/assign", { status: 403, body: { error: "Cette chambre est en travaux" } });

  await assert.rejects(
    new CroquemotelGateway(server.http).execute(new AssignAction({ guest: "2", bedroom: "12" })),
    /Cette chambre est en travaux/,
  );
});

/** @spec departure.debt-allowed */
test("the hotel's money is not read: an empty till plans like a full one", async () => {
  const rooms = [gameBedroom(10, { serviceEndAt: new Date(SERVER_TIME + 2 * HOUR_MS).toISOString(), guest: gameGuest(1, { troubleCount: 3 }) })];
  const inDebt = await new CroquemotelGateway(serverWith({ ...gameHotel({ rooms }), money: -500 }).http).snapshot();
  const wealthy = await new CroquemotelGateway(serverWith({ ...gameHotel({ rooms }), money: 5000 }).http).snapshot();

  assert.equal(inDebt.planningFingerprint(), wealthy.planningFingerprint());
});

/** These two plans were settled when a token was worth 3 C€ by default. */
const AT_3_PER_TOKEN = ItemValuation.atRate(Money.of(3));

/** @spec search.whole-proof */
test("on a real hotel with items in stock, the proof finds the guest worth placing only with the humidifier", async () => {
  const stocked = JSON.parse(readFileSync(new URL("./fixtures/stocked-hotel.json", import.meta.url), "utf8"));
  const read = await new CroquemotelGateway(serverWith(stocked).http).snapshot();
  const hotel = new Hotel({ ...read, valuation: AT_3_PER_TOKEN });

  const { best, optimality } = searchBestPlan(hotel, SearchTime.UNLIMITED);

  assert.equal(optimality, "proven");
  assert.deepEqual(best.actions.map(action => action.describe()), ["assign 17140 3759", "equip humidifier 3759"]);
});

/** @spec search.whole-proof @spec repair.idle-staff @spec attend.idle-staff */
test("on a real hotel whose staff are all at the reception, one of them is sent to repair a bedroom before its guest enters, and the plan is proven", async () => {
  const read = await new CroquemotelGateway(serverWith(JSON.parse(readFileSync(new URL("./fixtures/reception-hotel.json", import.meta.url), "utf8")).hotel).http).snapshot();
  const hotel = new Hotel({ ...read, valuation: AT_3_PER_TOKEN });

  const { best, optimality } = searchBestPlan(hotel, SearchTime.UNLIMITED);

  assert.equal(hotel.idleStaff, 2);
  assert.equal(optimality, "proven");
  assert.equal(best.value.amount, 183);
  assert.deepEqual(best.actions.map(action => action.describe()).filter(step => !step.startsWith("assign")), ["repair 3754", "equip humidifier 3754"]);
});

/** @spec apply.stale-check @spec snapshot.server-time */
test("a plan is still applied when the server's two clocks drift by a millisecond between two reads", async () => {
  const rooms = [gameBedroom(10, { serviceEndAt: TOMORROW, guest: gameGuest(1, { stayDays: 5 }) }), gameBedroom(11, { position: 1 })];
  const read = (serverTime: number) => ({ ...gameHotel({ rooms, waitingList: [gameGuest(2)] }), gameTime: { totalHours: NOW_HOURS, serverTime, hourMs: HOUR_MS } });
  const server = serverWith(read(SERVER_TIME)).replies("POST", "/api/guest/assign", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);
  const plan = await proposePlan(gateway, searchingWithin(SearchTime.UNLIMITED));

  server.replies("GET", "/api/hotel", { status: 200, body: read(SERVER_TIME + 1) });
  const applied = await applyPlan(gateway, plan, searchingWithin(SearchTime.UNLIMITED));

  assert.equal(applied.kind, "applied");
});

function gameLab(id: number, overrides: Record<string, unknown> = {}) {
  return { id, type: "special", position: 1, service: "lab", buildingEndAt: null, serviceEndAt: null, progress: 0, guest: null, ...overrides };
}

/** The same hotel, with a guest to place and an Institut, read twice with this drift between the server's two clocks. */
async function appliedWithLab(lab: Record<string, unknown>, drift: { serverTime: number; hours: number }) {
  const rooms = [gameBedroom(10), gameLab(20, lab)];
  const read = (serverTime: number, totalHours: number) => ({ ...gameHotel({ rooms, waitingList: [gameGuest(2)] }), gameTime: { totalHours, serverTime, hourMs: HOUR_MS } });
  const server = serverWith(read(SERVER_TIME, NOW_HOURS)).replies("POST", "/api/guest/assign", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);
  const plan = await proposePlan(gateway, searchingWithin(SearchTime.UNLIMITED));

  server.replies("GET", "/api/hotel", { status: 200, body: read(SERVER_TIME + drift.serverTime, NOW_HOURS + drift.hours) });
  return (await applyPlan(gateway, plan, searchingWithin(SearchTime.UNLIMITED))).kind;
}

/** @spec apply.stale-check @spec snapshot.labs */
test("a plan is still applied when an Institut is busy and the server's two clocks drift by a millisecond", async () => {
  const busy = { serviceEndAt: new Date(SERVER_TIME + HOUR_MS).toISOString() };

  assert.equal(await appliedWithLab(busy, { serverTime: 1, hours: 0 }), "applied");
});

/** @spec apply.stale-check @spec snapshot.labs */
test("an Institut that became free since the plan makes it outdated", async () => {
  const busy = { serviceEndAt: new Date(SERVER_TIME + HOUR_MS).toISOString() };

  assert.equal(await appliedWithLab(busy, { serverTime: 2 * HOUR_MS, hours: 2 }), "outdated");
});

/** @spec snapshot.labs */
test("the Instituts du bonheur are read with their construction and service ends; other special rooms are not", async () => {
  const rooms = [
    gameLab(20, { serviceEndAt: new Date(SERVER_TIME + HOUR_MS).toISOString() }),
    gameLab(21, { service: { name: "lab" }, buildingEndAt: new Date(SERVER_TIME + 2 * HOUR_MS).toISOString() }),
    gameLab(22, { service: "disco" }),
  ];

  const snapshot = await new CroquemotelGateway(serverWith(gameHotel({ rooms }), { padded_cell: 2 }).http).snapshot();

  assert.deepEqual(snapshot.labs.map(lab => lab.id), ["20", "21"]);
  assert.equal(snapshot.lab("20").isFreeAt(snapshot.now), false);
  assert.equal(snapshot.lab("20").serviceEnd!.hours, NOW_HOURS + 1);
  assert.equal(snapshot.lab("21").constructionEnd!.hours, NOW_HOURS + 2);
  assert.equal(snapshot.research.paddedCell, 2);
});

/** @spec apply.lab */
test("a sacrifice is sent to the Institute with the game's own request", async () => {
  const server = serverWith(gameHotel({ rooms: [gameLab(20)], waitingList: [gameGuest(5)] })).replies("POST", "/api/guest/assignLab", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);

  await gateway.snapshot();
  await gateway.execute(new SacrificeAction({ guest: "5", lab: "20" }));

  assert.deepEqual(server.requests.at(-1), { method: "POST", path: "/api/guest/assignLab", body: { guestId: 5, roomId: 20 } });
});

/** @spec snapshot.staff */
test("the staff at the reception count as available, like those waiting in the hall", async () => {
  const staffs = [
    { id: 7, job: null, jobEndHours: null, room: null },
    { id: 8, job: "lobby", jobEndHours: null, room: { id: 99 } },
    { id: 9, job: "lobby", jobEndHours: null, room: { id: 99 } },
  ];

  const snapshot = await new CroquemotelGateway(serverWith(gameHotel({ rooms: [], staffs })).http).snapshot();

  assert.equal(snapshot.idleStaff, 3);
});

/** @spec apply.repair @spec snapshot.staff */
test("the plan sends the staff waiting in the hall first, then those at the reception", async () => {
  const rooms = [gameBedroom(10, { damages: 3 }), gameBedroom(11, { position: 1, damages: 2 })];
  const staffs = [
    { id: 8, job: "lobby", jobEndHours: null, room: { id: 99 } },
    { id: 7, job: null, jobEndHours: null, room: null },
  ];
  const server = serverWith(gameHotel({ rooms, staffs })).replies("POST", "/api/staff/assign", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);

  await gateway.snapshot();
  await gateway.execute(new RepairAction({ bedroom: "10", points: 3 }));
  await gateway.execute(new RepairAction({ bedroom: "11", points: 2 }));

  assert.deepEqual(server.requests.slice(-2).map(request => request.body), [{ staffId: 7, roomId: 10 }, { staffId: 8, roomId: 11 }]);
});

/** @spec snapshot.tokens */
test("the tokens in the till are read, none when the game says nothing", async () => {
  const read = async (hotel: object) => (await new CroquemotelGateway(serverWith(hotel).http).snapshot()).tokens;

  assert.equal(await read({ ...gameHotel({ rooms: [] }), tokens: 55 }), 55);
  assert.equal(await read(gameHotel({ rooms: [] })), 0);
});

/** @spec snapshot.tax */
test("what the till keeps after the Consortium's next tax is read, unknown when the game says nothing", async () => {
  const read = async (hotel: object) => (await new CroquemotelGateway(serverWith(hotel).http).snapshot()).moneyAfterTax?.amount;

  assert.equal(await read({ ...gameHotel(), money: 1072, tax: { amount: 500 } }), 572);
  assert.equal(await read({ ...gameHotel(), money: 300, tax: { amount: 500 } }), -200);
  assert.equal(await read({ ...gameHotel(), money: 300, tax: null }), undefined);
  assert.equal(await read({ ...gameHotel(), tax: { amount: 500 } }), undefined);
});

/** @spec apply.buy */
test("a purchase is sent to the Supermarket with the article's number", async () => {
  const server = serverWith({ ...gameHotel({ rooms: [] }), tokens: 10 }).replies("POST", "/api/shop/buy", { status: 200, body: {} });
  const gateway = new CroquemotelGateway(server.http);

  await gateway.snapshot();
  await gateway.execute(new BuyAction("repairKit"));

  assert.deepEqual(server.requests.at(-1), { method: "POST", path: "/api/shop/buy", body: { id: 18 } });
});
