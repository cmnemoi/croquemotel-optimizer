import { scenarioTest } from "../dsl/scenario.ts";

/** @spec item.present */
scenarioTest("a present raises a guest who has no bonus yet", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 3 });
  hotel.hasInStock("present");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanUses("present", ["A"]);
});

/** @spec item.present */
scenarioTest("two presents for the same guest: only one is offered", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 3 });
  hotel.hasInStock("present", 2);

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanUses("present", ["A"]);
});

/** @spec item.present */
scenarioTest("a big present goes before a small one", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 3 });
  hotel.hasInStock("present");
  hotel.hasInStock("bigPresent");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanUses("bigPresent", ["A"]);
  await optimizer.thenPlanUses("present", []);
});

/** @spec item.present */
scenarioTest("a guest who already has a bonus gets no present", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 1 });
  hotel.hasInStock("present");

  await optimizer.proposesPlan();

  await optimizer.thenPlanUsesNothing();
});

/** @spec item.repair-kit */
scenarioTest("a repair kit is never used on a clean bedroom", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 1 });
  hotel.hasInStock("repairKit");

  await optimizer.proposesPlan();

  await optimizer.thenPlanUsesNothing();
});

/** @spec item.repair-kit */
scenarioTest("a repair kit is used on a damaged bedroom", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2, damages: 3 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 1 });
  hotel.hasInStock("repairKit");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanUses("repairKit", ["A"]);
});

/** @spec item.present @spec apply.sequential */
scenarioTest("applying the plan offers the present in the game", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 3 });
  hotel.hasInStock("present");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenSatisfactionIs("Alice", 4);
});

/** @spec item.repair-kit @spec apply.sequential */
scenarioTest("applying the plan uses the repair kit in the game", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2, damages: 3 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 1 });
  hotel.hasInStock("repairKit");
  await optimizer.setsTokenRate(3);

  await optimizer.proposesPlan();
  await optimizer.thenPlanIs([{ kind: "use", item: "repairKit", room: "A" }]);
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
});

/** @spec panel.token-rate @spec item.value */
scenarioTest("when the player values a token at 10 C€, a present is worth more than what it brings: it stays in stock", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 3 });
  hotel.hasInStock("present");

  await optimizer.setsTokenRate(10);
  await optimizer.proposesPlan();

  await optimizer.thenPlanUsesNothing();
});

/** @spec search.whole-proof @spec item.present */
scenarioTest("in a stocked hotel, the big present goes to the longer stay and each guest receives at most one", async ({ hotel, optimizer }) => {
  hotel.isAtLevel(3);
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 3 });
  hotel.hasLodgedGuest("Bob", { room: "B", leavesAfterNights: 5 });
  hotel.hasInStock("present");
  hotel.hasInStock("bigPresent");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanUses("present", ["A"]);
  await optimizer.thenPlanUses("bigPresent", ["B"]);
  await optimizer.thenPlanIsOptimal();
});
