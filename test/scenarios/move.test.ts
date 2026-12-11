import { scenarioTest } from "../dsl/scenario.ts";

/** @spec move.free-destination @spec move.sets-penalty */
scenarioTest("a lodged guest who would leave at 0 moves to the free bedroom that has what she likes", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMoves("Alice", "B");
  await optimizer.thenPredictedSatisfactionIs("Alice", 3);
});

/** @spec panel.settings @spec move.cap */
scenarioTest("when the player allows no move in the settings, the plan moves nobody", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });

  await optimizer.setsMoveCap(0);
  await optimizer.proposesPlan();

  await optimizer.thenPlanMovesNobody();
});

/** @spec move.not-last-day */
scenarioTest("on the day of her departure, a guest is never moved", { onlyOn: ["unit"], because: "the real server's clock cannot be moved" }, async ({ hotel, optimizer }) => {
  hotel.isAt({ hour: 8 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], leavesAfterNights: 0 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMovesNobody();
});

/** @spec move.not-last-day */
scenarioTest("the day before her departure, a guest can still be moved", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], leavesAfterNights: 1 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMoves("Alice", "B");
});

/** @spec move.sets-penalty */
scenarioTest("a first move costs two points of satisfaction: a better room is not worth it", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, level: 3 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 3, leavesAfterNights: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMovesNobody();
});

/** @spec move.sets-penalty */
scenarioTest("a guest already moved once has nothing more to lose: she takes the better room", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, level: 3 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 5, movePenalty: -2, leavesAfterNights: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMoves("Alice", "B");
  await optimizer.thenPredictedSatisfactionIs("Alice", 6);
});

/** @spec move.sets-penalty @spec snapshot.research-bonuses */
scenarioTest("with Faculté d'adaptation, a move costs one point only: the better room is worth it", async ({ hotel, optimizer }) => {
  hotel.hasResearch({ adaptability: 1 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, level: 3 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 3, leavesAfterNights: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMoves("Alice", "B");
  await optimizer.thenPredictedSatisfactionIs("Alice", 5);
});

/** @spec move.sets-penalty */
scenarioTest("a talent bought after a first move brings the discontent back to one point on the next move", async ({ hotel, optimizer }) => {
  hotel.hasResearch({ adaptability: 1 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, level: 3 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 5, movePenalty: -2, leavesAfterNights: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMoves("Alice", "B");
  await optimizer.thenPredictedSatisfactionIs("Alice", 7);
});

/** @spec move.staff-follows */
scenarioTest("the staff follows its guest: the bedroom she leaves takes a waiting guest", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, staffInside: true });
  hotel.hasBedroom("B", { floor: 2, position: 0, level: 3 });
  hotel.hasLodgedGuest("Alice", { room: "A", bonus: 5, movePenalty: -2, leavesAfterNights: 3 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanMoves("Alice", "B");
  await optimizer.thenPlanPlaces("Bob", "A");
});

/** @spec move.free-destination */
scenarioTest("with no free bedroom, nobody moves", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 2, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasLodgedGuest("Carl", { room: "B" });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMovesNobody();
});

/** @spec move.worth-for-neighbors */
scenarioTest("a move that costs the guest but brings more to her neighbours is kept", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasBedroom("D", { floor: 2, position: 4 });
  hotel.hasLodgedGuest("Bob", { room: "A", dislikes: ["noise"], bonus: 1 });
  hotel.hasLodgedGuest("Alice", { room: "B", emits: ["noise"] });
  hotel.hasLodgedGuest("Carl", { room: "C", dislikes: ["noise"], bonus: 1 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMoves("Alice", "D");
  await optimizer.thenPredictedSatisfactionIs("Alice", 1);
});

/** @spec move.sets-penalty @spec move.staff-follows @spec apply.sequential */
scenarioTest("applying the plan moves the guest in the game", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, staffInside: true });
  hotel.hasBedroom("B", { floor: 2, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenGuestIsIn("Alice", "B");
  await hotel.thenGuestIsIn("Bob", "A");
  await hotel.thenSatisfactionIs("Alice", 3);
});

/** @spec plan.cycle-buffer @spec apply.sequential */
scenarioTest("two guests who would each rather have the other's bedroom swap through a free one", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["humidifier"] });
  hotel.hasBedroom("B", { floor: 3, position: 0, equipment: ["radiator"] });
  hotel.hasBedroom("C", { floor: 5, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["humidity"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanMoves("Alice", "B");
  await optimizer.thenPlanMoves("Bob", "A");
  await optimizer.thenPlanHasMoves(3);
  await optimizer.appliesPlan();
  await optimizer.thenApplicationSucceeded();
  await hotel.thenGuestIsIn("Alice", "B");
  await hotel.thenGuestIsIn("Bob", "A");
});
