import { scenarioTest } from "../dsl/scenario.ts";

/** @spec attend.best-expected @spec attend.expected-value @spec snapshot.staff @spec apply.attend @spec attend.idle-staff @spec search.whole-proof */
scenarioTest("a staff member in the hall goes to the guest whose stay the attentions help most", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 3, leavesAfterNights: 5 });
  hotel.hasLodgedGuest("Bob", { room: "B", bonus: 6, leavesAfterNights: 5 });
  hotel.hasIdleStaff(1);

  await optimizer.proposesPlan();
  await optimizer.thenPlanIs([{ kind: "attend", room: "B" }]);
  await optimizer.thenPlanIsOptimal();
  await optimizer.appliesPlan();

  await hotel.thenStaffAttendsTo(["B"]);
});

/** @spec attend.best-expected @spec attend.expected-value @spec staff.back-to-reception */
scenarioTest("a guest leaving tomorrow gets no attentions: the +1 does not make up for their cost", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 6, leavesAfterNights: 1 });
  hotel.hasIdleStaff(1);

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([{ kind: "reception" }]);
});

/** @spec attend.idle-staff */
scenarioTest("with nobody in the hall, the plan sends no staff", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 6, leavesAfterNights: 5 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([]);
  await optimizer.thenPlanIsOptimal();
});
