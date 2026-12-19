import { scenarioTest } from "../dsl/scenario.ts";

/** @spec equip.greedy @spec equip.cost @spec snapshot.inventory */
scenarioTest("a radiator in stock goes to the guest who likes heat", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", ["radiator"]);
  await optimizer.thenPredictedSatisfactionIs("Alice", 5);
  await optimizer.thenPlanValueIs(30);
});

/** @spec equip.local-search */
scenarioTest("a guest who would leave at 0 gets the two items that save her, though one alone would not", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat", "humidity"], troubles: 2 });
  hotel.hasInStock("radiator");
  hotel.hasInStock("humidifier");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", ["humidifier", "radiator"]);
  await optimizer.thenPlanValueIs(30);
});

/** @spec equip.from-inventory */
scenarioTest("with an empty inventory, the plan places no equipment", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquipsNothing();
});

/** @spec equip.greedy */
scenarioTest("an empty bedroom never gets equipment", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquipsNothing();
});

/** @spec equip.greedy @spec plan.ordered */
scenarioTest("equipment is installed after the guest is placed", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob", { likes: ["heat"], bonus: 3 });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([
    { kind: "assign", guest: "Bob", room: "A" },
    { kind: "equip", equipment: "radiator", room: "A" },
  ]);
  await optimizer.thenPredictedSatisfactionIs("Bob", 8);
});

/** @spec equip.cost */
scenarioTest("a radiator that brings 4 C€ over the stay stays in stock", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 5 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], bonus: 1 });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquipsNothing();
});

/** @spec equip.cost */
scenarioTest("a radiator that brings 14 C€ over the stay is installed, and the revenue shown does not count its cost", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], troubles: 2 });
  hotel.hasInStock("radiator");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", ["radiator"]);
  await optimizer.thenPlanValueIs(14);
});

/** @spec equip.no-duplicate */
scenarioTest("a bedroom never gets the same equipment twice", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasInStock("radiator", 2);

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", ["radiator"]);
});

/** @spec equip.slots @spec equip.never-remove */
scenarioTest("a bedroom with both slots taken keeps its equipment", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["radiator", "humidifier"] });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["noise"] });
  hotel.hasInStock("hifi");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquipsNothing();
});

/** @spec equip.not-under-construction */
scenarioTest("a bedroom under construction gets no equipment", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, constructionEndsInHours: 5 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquipsNothing();
});

/** @spec equip.global-effect */
scenarioTest("the radiator calms a hysteric rather than pleasing a guest who would gain more alone", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasBedroom("C", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", likes: ["heat"] });
  hotel.hasLodgedGuest("Carl", { room: "C", likes: ["heat"], bonus: 5 });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("H", ["radiator"]);
  await optimizer.thenPredictedSatisfactionIs("Helga", 5);
  await optimizer.thenPlanValueIs(60);
});

/** @spec search.whole-proof @spec panel.search-status */
scenarioTest("with a radiator in stock in a small hotel, every installation is tried and the plan is optimal", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", ["radiator"]);
  await optimizer.thenPlanIsOptimal();
});

/** @spec equip.greedy @spec apply.sequential */
scenarioTest("applying the plan installs the equipment in the game", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenSatisfactionIs("Alice", 5);
});

/** @spec item.wallet @spec equip.greedy */
scenarioTest("a diamond bed goes to a guest at 10", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 7 });
  hotel.hasInStock("diamondBed");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", ["diamondBed"]);
  await optimizer.thenPlanValueIs(124);
});

/** @spec item.wallet @spec equip.cost */
scenarioTest("a diamond bed that brings 4 C€ over the stay stays in stock", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A" });
  hotel.hasInStock("diamondBed");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquipsNothing();
});

/** @spec item.isolation @spec equip.global-effect */
scenarioTest("an isolation box goes to the guest who gives off smells, not to the neighbours who hate them", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A", dislikes: ["smells"] });
  hotel.hasLodgedGuest("Bob", { room: "B", emits: ["smells"] });
  hotel.hasLodgedGuest("Carl", { room: "C", dislikes: ["smells"] });
  hotel.hasInStock("isolation");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("B", ["isolation"]);
  await optimizer.thenPlanValueIs(74);
});

/** @spec search.whole-proof @spec equip.from-inventory @spec equip.slots */
scenarioTest("in a stocked hotel, the single radiator goes to the longer stay even when the other room can fit it", async ({ hotel, optimizer }) => {
  hotel.isAtLevel(3);
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["hifi"] });
  hotel.hasBedroom("B", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 1, bonus: 3, likes: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "B", leavesAfterNights: 4, bonus: 3, likes: ["heat"] });
  hotel.hasInStock("radiator");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", []);
  await optimizer.thenPlanEquips("B", ["radiator"]);
  await optimizer.thenPlanIsOptimal();
});

/** @spec search.whole-proof @spec isolation.blocks-outgoing */
scenarioTest("in a stocked hotel, an isolation box on the smelly guest protects both neighbours", async ({ hotel, optimizer }) => {
  hotel.isAtLevel(3);
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A", dislikes: ["smells"], leavesAfterNights: 3 });
  hotel.hasLodgedGuest("Bob", { room: "B", emits: ["smells"], leavesAfterNights: 3 });
  hotel.hasLodgedGuest("Carol", { room: "C", dislikes: ["smells"], leavesAfterNights: 3 });
  hotel.hasInStock("isolation");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("B", ["isolation"]);
  await optimizer.thenPlanIsOptimal();
  // Only Bob appears in the action list. The forecast covers all three stays.
  await optimizer.thenPlanValueIs(148);
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenSatisfactionIs("Alice", 5);
  await hotel.thenSatisfactionIs("Carol", 5);
});
