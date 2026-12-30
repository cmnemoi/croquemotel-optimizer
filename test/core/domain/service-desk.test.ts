import assert from "node:assert/strict";
import { test } from "node:test";
import { ServiceDesk, type ServiceMachine } from "../../../src/core/domain/service-desk.ts";
import { ServiceRequest } from "../../../src/core/domain/service-request.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";

const NOW = 100;

function request(bedroomId: string, dueInHours: number, service = "wash"): ServiceRequest {
  return new ServiceRequest({ bedroomId, service, deadline: GameHour.of(NOW + dueInHours) });
}

function machine(freeInHours = 0, service = "wash"): ServiceMachine {
  return { service, freeFrom: GameHour.of(NOW + freeInHours) };
}

function desk(state: { requests?: ServiceRequest[]; machines?: ServiceMachine[]; foresees?: boolean }): ServiceDesk {
  return new ServiceDesk({ now: GameHour.of(NOW), requests: state.requests ?? [], machines: state.machines ?? [], foreseesRequests: state.foresees ?? false });
}

const served = (desk: ServiceDesk) => desk.toServe().map(request => request.bedroomId);
const nextCheckIn = (desk: ServiceDesk) => desk.hoursBeforeNextCheck();

/** @spec service.window */
test("a request is served in its last six hours, never before", () => {
  const machines = [machine()];

  assert.deepEqual(served(desk({ machines, requests: [request("A", 6)] })), ["A"]);
  assert.deepEqual(served(desk({ machines, requests: [request("A", 6.01)] })), []);
  assert.deepEqual(served(desk({ machines })), []);
});

/** @spec service.window */
test("a request whose deadline has come is lost", () => {
  assert.deepEqual(served(desk({ machines: [machine()], requests: [request("A", 0)] })), []);
});

/** @spec service.machine */
test("each free machine serves one request of its own service", () => {
  const requests = [request("A", 1), request("B", 2), request("C", 3), request("D", 1, "shoe")];

  assert.deepEqual(served(desk({ requests, machines: [machine(), machine()] })), ["A", "B"]);
  assert.deepEqual(served(desk({ requests, machines: [machine(), machine(0, "shoe")] })), ["A", "D"]);
});

/** @spec service.machine */
test("a machine still washing or under construction serves nobody", () => {
  assert.deepEqual(served(desk({ requests: [request("A", 1)], machines: [machine(0.5)] })), []);
});

/** @spec service.most-urgent */
test("the request that expires first is served first", () => {
  assert.deepEqual(served(desk({ requests: [request("A", 5), request("B", 1)], machines: [machine()] })), ["B"]);
});

/** @spec service.no-machine */
test("open requests without any machine for them are counted, those to come are not", () => {
  const requests = [request("A", 1, "shoe"), request("B", 2), request("C", 9, "shoe")];

  assert.equal(desk({ requests, machines: [machine(0.5)] }).openWithoutMachine(), 1);
});

/** @spec service.next-check */
test("with nothing to wait for, the hotel is read again in an hour", () => {
  assert.equal(nextCheckIn(desk({})), 1);
  assert.equal(nextCheckIn(desk({ requests: [request("A", 1, "shoe")], machines: [machine()] })), 1);
});

/** @spec service.next-check */
test("the hotel is read again as soon as a machine is free for an open request", () => {
  assert.equal(nextCheckIn(desk({ requests: [request("A", 5)], machines: [machine(0.5), machine(0.25)] })), 0.25);
  assert.equal(nextCheckIn(desk({ requests: [request("A", 5)], machines: [machine(2)] })), 1);
});

/** @spec service.next-check */
test("a request the game refused to serve is not tried again at once", () => {
  assert.equal(nextCheckIn(desk({ requests: [request("A", 5)], machines: [machine()] })), 1);
});

/** @spec service.crystal-ball */
test("the Boule de cristal wakes the tool at the very time of the next request", () => {
  const state = { requests: [request("A", 6.5)], machines: [machine()] };

  assert.equal(nextCheckIn(desk({ ...state, foresees: true })), 0.5);
  assert.equal(nextCheckIn(desk({ ...state, foresees: false })), 1);
});

/** @spec service.crystal-ball */
test("a foreseen request waits for its machine too", () => {
  assert.equal(nextCheckIn(desk({ requests: [request("A", 6.25)], machines: [machine(0.5)], foresees: true })), 0.5);
});
