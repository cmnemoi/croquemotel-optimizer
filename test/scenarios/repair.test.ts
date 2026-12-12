import { scenarioTest } from "../dsl/scenario.ts";

/** @spec repair.value @spec repair.deferred-placement @spec apply.repair @spec apply.deferred @spec repair.idle-staff */
scenarioTest("a damaged bedroom is repaired before its guest comes in: only the repair is sent", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 3 });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, bonus: 4 });
  hotel.hasIdleStaff(1);

  await optimizer.proposesPlan();
  await optimizer.thenPlanIs([
    { kind: "repair", room: "A" },
    { kind: "assign", guest: "Alice", room: "A", afterRepair: true },
  ]);
  await optimizer.appliesPlan();

  await hotel.thenStaffRepairs(["A"]);
  await hotel.thenGuestIsWaiting("Alice");
});

/** @spec repair.idle-staff */
scenarioTest("with nobody in the hall, the guest goes into the damaged bedroom as it is", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 3 });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, bonus: 4 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([{ kind: "assign", guest: "Alice", room: "A" }]);
});

/** @spec repair.deferred-placement @spec snapshot.repairs */
scenarioTest("a bedroom already under repair waits for the best guest of the queue", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 2, repairing: true });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, bonus: 4 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([{ kind: "assign", guest: "Alice", room: "A", afterRepair: true }]);
});

/** @spec repair.deferred-placement @spec apply.deferred */
scenarioTest("a bedroom under repair takes its equipment right away, for the guest who comes in at the end", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 2, repairing: true });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, likes: ["heat"] });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();
  await optimizer.thenPlanEquips("A", ["radiator"]);
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenGuestIsWaiting("Alice");
});

/** @spec repair.before-midnight @spec staff.back-to-reception */
scenarioTest("a repair that would end after midnight is not started", { onlyOn: ["unit"], because: "the real server's clock cannot be moved" }, async ({ hotel, optimizer }) => {
  hotel.isAt({ hour: 23 + 50 / 60 });
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 5 });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, bonus: 6 });
  hotel.hasIdleStaff(1);

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([{ kind: "assign", guest: "Alice", room: "A" }, { kind: "reception" }]);
});
