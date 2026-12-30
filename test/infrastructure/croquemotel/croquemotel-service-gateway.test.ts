import assert from "node:assert/strict";
import { test } from "node:test";
import { CroquemotelServiceGateway } from "../../../src/infrastructure/croquemotel/croquemotel-service-gateway.ts";
import { FakeGameServer } from "./fake-game-server.ts";

const SERVER_TIME = 1_798_592_935_565;
const HOUR_MS = 3_600_000;
const NOW_HOURS = 138_050;

const inHours = (hours: number) => new Date(SERVER_TIME + hours * HOUR_MS).toISOString();

function bedroom(id: number, guest: { serviceType: string | null; serviceEndHours: number } | null) {
  return { id, type: "bed", position: 0, serviceEndAt: inHours(30), guest: guest && { id: id * 10, type: "witch", ...guest } };
}

function machine(id: number, service: unknown, dates: { serviceEndAt?: string; buildingEndAt?: string } = {}) {
  return { id, type: "service", position: 0, service, serviceEndAt: null, buildingEndAt: null, ...dates };
}

function serverWith(rooms: unknown[], research: unknown = {}): FakeGameServer {
  const hotel = { level: 4, gameTime: { totalHours: NOW_HOURS, serverTime: SERVER_TIME, hourMs: HOUR_MS }, floors: [{ level: 0, rooms }] };
  return new FakeGameServer()
    .replies("GET", "/api/hotel", { status: 200, body: hotel })
    .replies("GET", "/api/research/bonuses", { status: 200, body: research })
    .replies("POST", "/api/service-requests/fulfill", { status: 200, body: {} });
}

/** @spec service.from-api */
test("the guests' requests and the machines are read from the game; a guest who asks for nothing is left alone", async () => {
  const server = serverWith([
    bedroom(1, { serviceType: "wash", serviceEndHours: NOW_HOURS + 2 }),
    bedroom(2, { serviceType: null, serviceEndHours: NOW_HOURS + 700 }),
    bedroom(3, null),
    machine(9, { name: "wash" }),
  ]);

  const { desk, gameHour } = await new CroquemotelServiceGateway(server.http).readDesk();

  assert.deepEqual(desk.toServe().map(request => request.bedroomId), ["1"]);
  assert.equal(gameHour.seconds, 3600);
});

/** @spec service.from-api @spec service.machine */
test("a machine is busy until its wash and its construction are both over", async () => {
  const asks = bedroom(1, { serviceType: "wash", serviceEndHours: NOW_HOURS + 5 });
  const waitWith = async (dates: { serviceEndAt?: string; buildingEndAt?: string }) => {
    const { desk } = await new CroquemotelServiceGateway(serverWith([asks, machine(9, "wash", dates)]).http).readDesk();
    return { served: desk.toServe().length, wait: desk.hoursBeforeNextCheck() };
  };

  assert.deepEqual(await waitWith({ serviceEndAt: inHours(0.25) }), { served: 0, wait: 0.25 });
  assert.deepEqual(await waitWith({ buildingEndAt: inHours(0.5) }), { served: 0, wait: 0.5 });
  assert.deepEqual(await waitWith({ serviceEndAt: inHours(-3) }), { served: 1, wait: 1 });
});

/** @spec service.crystal-ball */
test("the talent Boule de cristal is read from the game's research", async () => {
  const rooms = [bedroom(1, { serviceType: "wash", serviceEndHours: NOW_HOURS + 6.5 }), machine(9, "wash")];
  const waitWith = async (research: unknown) => (await new CroquemotelServiceGateway(serverWith(rooms, research).http).readDesk()).desk.hoursBeforeNextCheck();

  assert.equal(await waitWith({ service_medium: 1 }), 0.5);
  assert.equal(await waitWith({}), 1);
});

/** @spec service.from-api */
test("a request is answered through the game's own route, with the guest's bedroom", async () => {
  const server = serverWith([bedroom(1, { serviceType: "wash", serviceEndHours: NOW_HOURS + 2 }), machine(9, "wash")]);
  const gateway = new CroquemotelServiceGateway(server.http);
  const { desk } = await gateway.readDesk();

  await gateway.serve(desk.toServe()[0]!);

  assert.deepEqual(server.requests.at(-1), { method: "POST", path: "/api/service-requests/fulfill", body: { roomId: 1 } });
});
