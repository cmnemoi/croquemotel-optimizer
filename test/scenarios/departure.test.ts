import { scenarioTest } from "../dsl/scenario.ts";

/** @spec departure.repair-cost @spec departure.zero-satisfaction */
scenarioTest("a guest at 0 destroys their bedroom on departure: the repair up to 5 points is counted, cheaper with Bricol-boys", async ({ hotel, optimizer }) => {
  hotel.hasResearch({ repairCost: 1 });
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2, damages: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A", troubles: 1 });

  await optimizer.proposesPlan();

  await optimizer.thenDepartureCostsAre(24);
});

/** @spec departure.destruction-cost */
scenarioTest("a bedroom already at 5 damage costs no repair, but its equipment is lost", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 5, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Alice", { room: "A" });

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenDepartureCostsAre(12);
});

/** @spec departure.zero-satisfaction @spec objective.net-value */
scenarioTest("a guest at 0 who brings their neighbour more than the destruction costs is placed", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], bonus: 1, leavesAfterNights: 2 });
  hotel.hasWaitingGuest("Bob", { emits: ["heat"], troubles: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "B");
  await optimizer.thenDepartureCostsAre(30);
});

/** @spec departure.zero-satisfaction @spec objective.net-value */
scenarioTest("a guest at 0 who brings their neighbour less than the destruction costs stays waiting", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1, level: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], bonus: 1, leavesAfterNights: 1 });
  hotel.hasWaitingGuest("Bob", { emits: ["heat"], troubles: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanHasNoAction();
});

/** @spec departure.bomb */
scenarioTest("a Bomb at 10 explodes before paying anything: a Bomb at 9 is worth more", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bart", { family: "bomb", bonus: 7, stayNights: 3 });
  hotel.hasWaitingGuest("Bea", { family: "bomb", bonus: 6, stayNights: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bea", "A");
  await optimizer.thenPlanLeavesWaiting("Bart");
});

/** @spec departure.pyromaniac */
scenarioTest("a Pyromaniac costs more in an equipped level 3 bedroom than in an empty level 1 one", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("L1", { floor: 1, position: 0 });
  hotel.hasBedroom("L3", { floor: 1, position: 2, level: 3, equipment: ["radiator", "humidifier"] });
  hotel.hasWaitingGuest("Pyro", { family: "pyromaniac", bonus: 4 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Pyro", "L1");
  await optimizer.thenDepartureCostsAre(30);
});

/** @spec departure.pyromaniac */
scenarioTest("a Pyromaniac always breaks the equipment, and destroys the bedroom less often with the right talents", async ({ hotel, optimizer }) => {
  hotel.hasResearch({ fireMastery: 2, damageResistance: 3 });
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Pyro", { room: "A", family: "pyromaniac", bonus: 4 });

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenDepartureCostsAre(29);
});

/** @spec departure.no-ordinary-wear */
scenarioTest("an ordinary departure costs nothing: the usual wear is not counted", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 2 });

  await optimizer.proposesPlan();

  await optimizer.thenDepartureCostsAre(0);
});
