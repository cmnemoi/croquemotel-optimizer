import { scenarioTest } from "../dsl/scenario.ts";

/** @spec staff.reception-available @spec snapshot.staff @spec repair.idle-staff */
scenarioTest("with both staff members at the reception, one of them repairs the damaged bedroom", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 3 });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, bonus: 4 });
  hotel.hasReceptionStaff(2);

  await optimizer.proposesPlan();
  await optimizer.thenPlanIs([
    { kind: "repair", room: "A" },
    { kind: "assign", guest: "Alice", room: "A", afterRepair: true },
  ]);
  await optimizer.appliesPlan();

  await hotel.thenStaffRepairs(["A"]);
  await hotel.thenStaffAtReceptionIs(1);
});

/** @spec staff.reception-available */
scenarioTest("the staff member of the hall repairs before the one of the reception", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 3 });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, bonus: 4 });
  hotel.hasIdleStaff(1);
  hotel.hasReceptionStaff(1);

  await optimizer.proposesPlan();
  await optimizer.appliesPlan();

  await hotel.thenStaffRepairs(["A"]);
  await hotel.thenStaffAtReceptionIs(1);
});

/** @spec staff.back-to-reception @spec apply.reception @spec panel.reception-label */
scenarioTest("a staff member with nothing to do in the hall goes back to the reception", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasIdleStaff(1);

  await optimizer.proposesPlan();
  await optimizer.thenPlanIs([{ kind: "reception" }]);
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenStaffAtReceptionIs(1);
});

/** @spec staff.back-to-reception */
scenarioTest("a staff member stays in the hall when the reception is full", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasIdleStaff(1);
  hotel.hasReceptionStaff(2);

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([]);
});

/** @spec staff.back-to-reception @spec repair.idle-staff */
scenarioTest("of two staff members in the hall, one repairs and the other goes to the reception", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 3 });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, bonus: 4 });
  hotel.hasIdleStaff(2);

  await optimizer.proposesPlan();
  await optimizer.thenPlanIs([
    { kind: "repair", room: "A" },
    { kind: "assign", guest: "Alice", room: "A", afterRepair: true },
    { kind: "reception" },
  ]);
  await optimizer.appliesPlan();

  await hotel.thenStaffRepairs(["A"]);
  await hotel.thenStaffAtReceptionIs(1);
});
