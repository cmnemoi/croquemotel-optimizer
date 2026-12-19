import { scenarioTest } from "../dsl/scenario.ts";

/** @spec item.mattress @spec stay.night-items-before-payment @spec stay.departure-payment @spec objective.known-consequences */
scenarioTest("a Matelalala adds a point every midnight, before the payment, and the departure pays like the last night", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["mattress"] });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanValueBeforeIs(10 + 15 + 22 + 22);
});

/** @spec item.mattress */
scenarioTest("a Matelalala in stock goes to a guest who stays several nights", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 3 });
  hotel.hasInStock("mattress");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", ["mattress"]);
});

/** @spec item.fireworks */
scenarioTest("Fireworks give 6 at the first midnight, then 3 damage points: an ordinary guest gains 3", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", leavesAfterNights: 2 });
  hotel.hasInStock("fireworks");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanEquips("A", ["fireworks"]);
  await optimizer.thenPlanValueIs(22 + 22 + 22);
});

/** @spec item.fireworks */
scenarioTest("for a VIP, Fireworks bring nothing: the 3 damage points cost them 6", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2 });
  hotel.hasLodgedGuest("Vera", { room: "A", vip: true, leavesAfterNights: 2 });
  hotel.hasInStock("fireworks");

  await optimizer.proposesPlan();

  await optimizer.thenPlanEquipsNothing();
});

/** @spec item.fireworks */
scenarioTest("Fireworks take all the equipment away: a Matelalala in the same bedroom is lost after the first night", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["mattress", "fireworks"] });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 2 });

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanValueBeforeIs(27 + 27 + 27);
  await optimizer.thenDepartureCostsAre(15);
});

/** @spec objective.instant-t */
scenarioTest("the plan predicts no departure: a neighbour leaving tomorrow still counts until the end of the stay", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["neighborhood"], leavesAfterNights: 3 });
  hotel.hasLodgedGuest("Bob", { room: "B", leavesAfterNights: 1 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanValueBeforeIs(15 * 4 + 7 * 2);
});
