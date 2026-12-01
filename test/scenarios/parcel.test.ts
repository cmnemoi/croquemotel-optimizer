import { scenarioTest } from "../dsl/scenario.ts";

/** @spec panel.placement-gain */
scenarioTest("a parcel pays nothing, but its placement is worth what its neighbour gains", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasWaitingGuest("Pat", { family: "parcel", emits: ["heat"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Pat", "B");
  await optimizer.thenPlacementGainIs("Pat", 15);
});

/** @spec panel.placement-gain */
scenarioTest("an ordinary guest placed alone is worth their own night", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlacementGainIs("Bob", 7);
});

/** @spec parcel.best-suggestion @spec parcel.own-tastes */
scenarioTest("the ideal parcel gives off what a neighbour likes, in the free bedroom next to them", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A", likes: ["heat"] });
  hotel.hasLodgedGuest("Carl", { room: "Far" });

  await optimizer.proposesPlan();

  await optimizer.thenBestParcelIs({ room: "B", emits: "heat", likes: ["neighborhood"], dislikes: ["humidity"], nightGain: 15 });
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
