import { scenarioTest } from "../dsl/scenario.ts";

/** @spec lab.tax-first */
scenarioTest("nobody is sacrificed while the till does not cover the Consortium's tax", async ({ hotel, optimizer }) => {
  hotel.hasMoney(0);
  hotel.hasLab("Lab", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrificesNobody();
});

/** @spec lab.sacrifice-unplaced */
scenarioTest("one bedroom for two guests: the plan places one and sacrifices the other", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLab("Lab", { floor: 1, position: 1 });
  hotel.hasWaitingGuest("Alice");
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([
    { kind: "assign", guest: "Alice", room: "A" },
    { kind: "sacrifice", guest: "Bob", lab: "Lab", cost: 4 },
  ]);
});

/** @spec lab.sacrifice-unplaced */
scenarioTest("an Abomination is sacrificed before a guest further back in the queue", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasLab("Lab", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob", { family: "abomination" });
  hotel.hasWaitingGuest("Alice");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrifices([{ guest: "Bob", lab: "Lab", cost: 0 }]);
});

/** @spec lab.sacrifice-unplaced */
scenarioTest("each free Institute takes one guest", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasLab("East", { floor: 1, position: 0 });
  hotel.hasLab("West", { floor: 1, position: 1 });
  hotel.hasWaitingGuest("Alice");
  hotel.hasWaitingGuest("Bob");
  hotel.hasWaitingGuest("Carol");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrifices([
    { guest: "Carol", lab: "East", cost: 0 },
    { guest: "Bob", lab: "West", cost: 0 },
  ]);
});

/** @spec lab.sacrifice-unplaced */
scenarioTest("an Institute still closed after a sacrifice takes nobody", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasLab("Lab", { floor: 1, position: 0, busyForHours: 1 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrificesNobody();
});

/** @spec lab.sacrifice-unplaced */
scenarioTest("an Institute under construction takes nobody", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasLab("Lab", { floor: 1, position: 0, constructionEndsInHours: 1 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrificesNobody();
});

/** @spec lab.sacrifice-unplaced */
scenarioTest("a parcel in the queue is never sacrificed", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasLab("Lab", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Parcel", { family: "parcel" });

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrificesNobody();
});

/** @spec lab.keeps-for-tonight */
scenarioTest("a bedroom ready before midnight keeps the first guest of the queue for it", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasBedroom("A", { floor: 1, position: 0, constructionEndsInHours: 2 });
  hotel.hasLab("Lab", { floor: 1, position: 1 });
  hotel.hasWaitingGuest("Alice");
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrifices([{ guest: "Bob", lab: "Lab", cost: 0 }]);
});

/** @spec lab.keeps-for-tonight */
scenarioTest("a departure this morning keeps the only guest left for its bedroom", { onlyOn: ["unit"], because: "the sandbox's clock is fixed at noon" }, async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.isAt({ hour: 8 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Carol", { room: "A", leavesAfterNights: 0 });
  hotel.hasLab("Lab", { floor: 1, position: 1 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrificesNobody();
});

/** @spec lab.witnesses */
scenarioTest("the sacrifice upsets the lodged guests, and its cost is what they will pay less", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Carol", { room: "A", leavesAfterNights: 2 });
  hotel.hasLab("Lab", { floor: 1, position: 1 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrifices([{ guest: "Bob", lab: "Lab", cost: 6 }]);
});

/** @spec lab.witnesses */
scenarioTest("with the whole Cellule capitonnée, the cost is the average over the witnesses spared", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasResearch({ paddedCell: 3 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Carol", { room: "A", leavesAfterNights: 2 });
  hotel.hasLab("Lab", { floor: 1, position: 1 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanSacrifices([{ guest: "Bob", lab: "Lab", cost: 2 }]);
});

/** @spec apply.lab */
scenarioTest("applying the plan sends the guest to the Institute", async ({ hotel, optimizer }) => {
  hotel.hasMoney(10_000);
  hotel.hasLab("Lab", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenGuestHasLeftTheHotel("Bob");
});
