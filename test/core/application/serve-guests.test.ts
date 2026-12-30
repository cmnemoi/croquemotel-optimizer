import assert from "node:assert/strict";
import { test } from "node:test";
import type { ServiceGateway } from "../../../src/core/application/service-gateway.ts";
import { serveGuests } from "../../../src/core/application/serve-guests.ts";
import { ServiceDesk, type ServiceMachine } from "../../../src/core/domain/service-desk.ts";
import { ServiceRequest } from "../../../src/core/domain/service-request.ts";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";

const NOW = 100;

/** A game whose machines run for half an hour, like the server's. */
class FakeRooms implements ServiceGateway {
  readonly gameHour = Duration.ofSeconds(3600);
  readonly refused = new Set<string>();
  reads = 0;
  #requests: ServiceRequest[];
  #machines: ServiceMachine[];

  constructor(bedroomIds: string[], machines: number) {
    this.#requests = bedroomIds.map((bedroomId, index) => new ServiceRequest({ bedroomId, service: "wash", deadline: GameHour.of(NOW + 1 + index) }));
    this.#machines = Array.from({ length: machines }, () => ({ service: "wash", freeFrom: GameHour.of(NOW) }));
  }

  async readDesk() {
    this.reads++;
    const desk = new ServiceDesk({ now: GameHour.of(NOW), requests: this.#requests, machines: this.#machines, foreseesRequests: false });
    return { desk, gameHour: this.gameHour };
  }

  async serve(request: ServiceRequest) {
    if (this.refused.has(request.bedroomId)) throw new Error("Refusé");
    this.#requests = this.#requests.filter(waiting => waiting.bedroomId !== request.bedroomId);
    this.#machines = [...this.#machines.slice(1), { service: "wash", freeFrom: GameHour.of(NOW + 0.5) }];
  }
}

/** @spec service.next-check */
test("one machine, two requests: one is served, and the next check waits for the machine", async () => {
  const round = await serveGuests(new FakeRooms(["A", "B"], 1));

  assert.equal(round.served, 1);
  assert.equal(round.waitBeforeNext.seconds, 1800);
});

/** @spec service.refusal */
test("a refused request does not stop the others, and its reason is reported", async () => {
  const rooms = new FakeRooms(["A", "B"], 2);
  rooms.refused.add("A");

  const round = await serveGuests(rooms);

  assert.equal(round.served, 1);
  assert.deepEqual(round.refusals, ["Refusé"]);
});

/** @spec service.next-check */
test("nobody asks for anything: nothing is served, and the hotel is read only once", async () => {
  const rooms = new FakeRooms([], 1);

  const round = await serveGuests(rooms);

  assert.equal(rooms.reads, 1);
  assert.deepEqual({ served: round.served, refusals: round.refusals, withoutMachine: round.withoutMachine }, { served: 0, refusals: [], withoutMachine: 0 });
  assert.equal(round.waitBeforeNext.seconds, 3600);
});
