import { test } from "node:test";
import { inMemoryOnly } from "../dsl/drivers.ts";
import { scenario } from "../dsl/scenario.ts";

/** @spec assign.from-queue */
test("with nobody waiting, the plan does nothing and is guaranteed optimal", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanHasNoAction();
  await optimizer.thenPlanIsGuaranteedOptimal();
});

/** @spec assign.from-queue */
test("a waiting guest goes to the free bedroom", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "A");
  await optimizer.thenPredictedSatisfactionIs("Bob", 3);
});

/** @spec assign.from-queue */
test("a waiting guest goes where a neighbour gives off what they like", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", emits: ["heat"] });
  hotel.hasWaitingGuest("Bob", { likes: ["heat"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "B");
  await optimizer.thenPredictedSatisfactionIs("Bob", 5);
});

/** @spec assign.from-queue @spec assign.unplaced-worth-nothing */
test("with one bedroom for fifteen guests, the most profitable one gets it", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  for (const alias of ["G01", "G02", "G03", "G04", "G05", "G06", "G07", "G08", "G09", "G10", "G11", "G12", "G13", "G14"]) {
    hotel.hasWaitingGuest(alias, { likes: ["heat"] });
  }
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "A");
  await optimizer.thenPlanLeavesWaiting("G01");
});

/** @spec assign.unplaced-worth-nothing */
test("a guest who would pay nothing stays in the queue", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob", { likes: ["heat"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanHasNoAction();
});

/** @spec assign.from-queue @spec stay.payments */
test("a three-night guest gets the luxury room before a one-night guest", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("Plain", { floor: 1, position: 0, level: 1 });
  hotel.hasBedroom("Luxury", { floor: 3, position: 0, level: 2 });
  hotel.hasWaitingGuest("Bob", { stayNights: 1 });
  hotel.hasWaitingGuest("Alice", { stayNights: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Alice", "Luxury");
  await optimizer.thenPlanPlaces("Bob", "Plain");
});

/** @spec stay.payments @spec objective.net-value */
test("a guest pays every midnight and once more on departure", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob", { stayNights: 2 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanValueIs(21);
});

/** @spec stay.payments */
test("a lodged guest who leaves this morning has one payment left", inMemoryOnly("the real server's clock cannot be moved"), async () => {
  const { hotel, optimizer } = scenario();
  hotel.isAt({ hour: 8 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 0 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanValueIs(7);
});

/** @spec stay.payments */
test("a lodged guest who leaves in two nights has three payments left", inMemoryOnly("the real server's clock cannot be moved"), async () => {
  const { hotel, optimizer } = scenario();
  hotel.isAt({ hour: 23 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 2 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanValueIs(21);
});

/** @spec objective.net-value */
test("placing a guest also counts what the neighbours gain or lose", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", dislikes: ["smells"], bonus: 5 });
  hotel.hasWaitingGuest("Bob", { emits: ["smells"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "Far");
});

/** @spec objective.ranking @spec search.deterministic */
test("between two bedrooms of equal value, the plan is always the same", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "A");
});

/** @spec room.accepts-guest */
test("a bedroom with a staff member inside does not accept a guest", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, staffInside: true });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanHasNoAction();
});

/** @spec room.accepts-guest */
test("a bedroom still under construction does not accept a guest", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, constructionEndsInHours: 1 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanHasNoAction();
});

/** @spec room.accepts-guest */
test("a bedroom whose construction ended a second ago accepts a guest", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, constructionEndsInHours: -1 / 3600 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "A");
});

/** @spec room.damaged-accepts */
test("a damaged bedroom accepts a guest", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 1 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "A");
  await optimizer.thenPredictedSatisfactionIs("Bob", 2);
});

/** @spec collect.always @spec room.accepts-guest */
test("a forgotten item is collected first, which frees the bedroom", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, forgottenItem: "radiator" });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanStartsByCollectingIn("A");
  await optimizer.thenPlanPlaces("Bob", "A");
});

/** @spec collect.always */
test("a forgotten item is collected even with nobody waiting", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, forgottenItem: "present" });

  await optimizer.proposesPlan();

  await optimizer.thenPlanStartsByCollectingIn("A");
});
