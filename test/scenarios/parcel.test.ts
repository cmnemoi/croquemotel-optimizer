import { scenarioTest } from "../dsl/scenario.ts";

/** @spec panel.placement-label */
scenarioTest("a parcel pays nothing, but its placement is worth what its neighbour gains", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasWaitingGuest("Pat", { family: "parcel", emits: ["heat"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Pat", "B");
  await optimizer.thenPlanValueBeforeIs(0);
  await optimizer.thenPlanValueIs(30);
});

/** @spec panel.placement-label */
scenarioTest("an ordinary guest placed alone is worth their own stay", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanValueIs(14);
});

/** @spec panel.placement-label */
scenarioTest("two mutually beneficial placements show a single total and both satisfactions", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasWaitingGuest("Alice", { likes: ["neighborhood"], troubles: 3 });
  hotel.hasWaitingGuest("Bob", { likes: ["neighborhood"], troubles: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenPlanValueIs(20);
  await optimizer.thenPredictedSatisfactionIs("Alice", 2);
  await optimizer.thenPredictedSatisfactionIs("Bob", 2);
});

/** @spec parcel.best-suggestion @spec parcel.own-tastes */
scenarioTest("the ideal parcel gives off what a neighbour likes, in the free bedroom next to them", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], bonus: 1 });
  hotel.hasLodgedGuest("Carl", { room: "Far" });

  await optimizer.proposesPlan();

  await optimizer.thenBestParcelIs({ room: "B", emits: "heat", likes: ["neighborhood"], dislikes: ["humidity"], gain: 40 });
});

/** @spec parcel.no-suggestion */
scenarioTest("with no free bedroom, no parcel is suggested", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });

  await optimizer.proposesPlan();

  await optimizer.thenNoParcelIsSuggested();
});

/** @spec parcel.no-suggestion */
scenarioTest("when no parcel would raise the night, none is suggested", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A" });

  await optimizer.proposesPlan();

  await optimizer.thenNoParcelIsSuggested();
});

/** @spec parcel.reception-ceiling @spec parcel.waiting-count */
scenarioTest("with three parcels already waiting, no other parcel is suggested", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasWaitingGuest("P1", { family: "parcel" });
  hotel.hasWaitingGuest("P2", { family: "parcel" });
  hotel.hasWaitingGuest("P3", { family: "parcel" });

  await optimizer.proposesPlan();

  await optimizer.thenParcelsWaitingAre(3);
  await optimizer.thenNoParcelIsSuggested();
});

/** @spec parcel.waiting-count */
scenarioTest("with two parcels already waiting, a parcel is still suggested, with how many wait", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], bonus: 1 });
  hotel.hasWaitingGuest("P1", { family: "parcel" });
  hotel.hasWaitingGuest("P2", { family: "parcel" });

  await optimizer.proposesPlan();

  await optimizer.thenParcelsWaitingAre(2);
  await optimizer.thenBestParcelIs({ room: "B", emits: "heat", likes: ["neighborhood"], dislikes: ["humidity"], gain: 40 });
});

/** @spec parcel.unlocks-waiting */
scenarioTest("the ideal parcel can be one that would let a waiting guest be placed, without changing the plan", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasWaitingGuest("Eve", { likes: ["humidity"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanLeavesWaiting("Eve");
  await optimizer.thenBestParcelIs({ room: "B", emits: "humidity", likes: ["neighborhood"], dislikes: ["humidity"], unlocks: ["Eve"], gain: 30 });
});

/** @spec parcel.unlocks-waiting */
scenarioTest("at equal gain, the ideal parcel is the one that needs no other plan", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("C", { floor: 3, position: 0 });
  hotel.hasBedroom("D", { floor: 3, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"], bonus: 1 });
  hotel.hasWaitingGuest("Eve", { likes: ["humidity"] });

  await optimizer.proposesPlan();

  await optimizer.thenBestParcelIs({ room: "B", emits: "heat", likes: ["neighborhood"], dislikes: ["humidity"], gain: 40 });
});

/** @spec parcel.unlocks-waiting @spec parcel.reception-ceiling */
scenarioTest("with three parcels already waiting, no parcel is suggested even for the queue", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasWaitingGuest("Eve", { likes: ["humidity"] });
  hotel.hasWaitingGuest("P1", { family: "parcel" });
  hotel.hasWaitingGuest("P2", { family: "parcel" });
  hotel.hasWaitingGuest("P3", { family: "parcel" });

  await optimizer.proposesPlan();

  await optimizer.thenNoParcelIsSuggested();
});
