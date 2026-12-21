import assert from "node:assert/strict";
import { test } from "node:test";
import { placeAfterRepairs } from "../../../src/core/application/place-after-repairs.ts";
import { AssignAction, RepairAction } from "../../../src/core/domain/plan.ts";
import { Damage } from "../../../src/core/domain/values/damage.ts";
import { InMemoryHotelGateway } from "../../drivers/unit/in-memory-gateway.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

const placeAlice = new AssignAction({ guest: "Alice", bedroom: "A" });

/** A hotel where A is under repair and Alice waits for it. */
async function repairingA(): Promise<InMemoryHotelGateway> {
  const hotel = aHotel([aBedroom("A", 0).withDamage(Damage.of(3))], [aGuest("Alice")]).withIdleStaff(1);
  const gateway = new InMemoryHotelGateway(hotel);
  await gateway.execute(new RepairAction({ bedroom: "A", points: 3 }));
  return gateway;
}

/** Pauses that let the waiting go on, with something happening in the game during each of them. */
function pausesDoing(...during: Array<() => void>): () => Promise<boolean> {
  let pause = 0;
  return async () => {
    during[pause++]?.();
    return true;
  };
}

/** @spec apply.after-repair */
test("the guest is placed once the repair is over, not before", async () => {
  const gateway = await repairingA();

  const report = await placeAfterRepairs(gateway, [placeAlice], pausesDoing(() => {}, () => gateway.finishRepairs()));

  assert.deepEqual(report.placed, [placeAlice]);
  assert.equal(gateway.executed.filter(action => action.kind === "assign").length, 1);
  assert.equal((await gateway.snapshot()).bedroom("A").guest?.id, "Alice");
});

/** @spec apply.after-repair */
test("a guest who no longer waits is forgotten", async () => {
  const gateway = await repairingA();

  const report = await placeAfterRepairs(gateway, [placeAlice], pausesDoing(() => { gateway.sendAway("Alice"); gateway.finishRepairs(); }));

  assert.deepEqual(report.placed, []);
  assert.deepEqual(report.abandoned, [{ action: placeAlice, reason: null }]);
});

/** @spec apply.after-repair */
test("a placement the game keeps refusing is given up after three tries, with its reason", async () => {
  const gateway = await repairingA();
  gateway.refuseToPlace("Alice", "RoomNotVacant");
  let pauses = 0;

  const report = await placeAfterRepairs(gateway, [placeAlice], async () => {
    pauses++;
    gateway.finishRepairs();
    return true;
  });

  assert.equal(pauses, 3);
  assert.deepEqual(report.abandoned, [{ action: placeAlice, reason: "RoomNotVacant" }]);
});

/** @spec apply.after-repair */
test("once the waiting is stopped, nothing more is sent", async () => {
  const gateway = await repairingA();
  const sent = gateway.executed.length;

  const report = await placeAfterRepairs(gateway, [placeAlice], async () => false);

  assert.equal(gateway.executed.length, sent);
  assert.deepEqual(report.stillWaiting, [placeAlice]);
});
