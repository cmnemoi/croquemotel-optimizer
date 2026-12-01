import { scenarioTest } from "../dsl/scenario.ts";

/** @spec hysteria.scream-threshold @spec hysteria.penalty */
scenarioTest("a hysteric at 4 screams and every other guest loses 3", async ({ hotel }) => {
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 3 });

  await hotel.thenSatisfactionIs("Bob", 3);
});

/** @spec hysteria.scream-threshold */
scenarioTest("a hysteric at 5 does not scream", async ({ hotel }) => {
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", bonus: 2 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 3 });

  await hotel.thenSatisfactionIs("Bob", 6);
});

/** @spec hysteria.not-herself */
scenarioTest("a screaming hysteric does not hear herself", async ({ hotel }) => {
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", bonus: 1 });

  await hotel.thenSatisfactionIs("Helga", 4);
});

/** @spec hysteria.cascade */
scenarioTest("a scream can push a second hysteric to scream", async ({ hotel }) => {
  hotel.hasBedroom("H1", { floor: 1, position: 0 });
  hotel.hasBedroom("H2", { floor: 1, position: 2 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H1", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Hilda", { room: "H2", family: "hysteric", bonus: 4 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 7 });

  await hotel.thenSatisfactionIs("Bob", 4);
  await hotel.thenSatisfactionIs("Hilda", 4);
});

/** @spec hysteria.scream-threshold */
scenarioTest("the threshold reads the bounded satisfaction, not the raw score", async ({ hotel }) => {
  hotel.hasBedroom("H1", { floor: 1, position: 0 });
  hotel.hasBedroom("H2", { floor: 1, position: 2 });
  hotel.hasBedroom("H3", { floor: 1, position: 4 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H1", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Hilda", { room: "H2", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Hedy", { room: "H3", family: "hysteric", bonus: 9 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 7 });

  await hotel.thenSatisfactionIs("Bob", 1);
});

/** @spec hysteria.penalty */
scenarioTest("an isolated guest still hears the screams", async ({ hotel }) => {
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasBedroom("Far", { floor: 3, position: 0, equipment: ["isolation"] });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 3 });

  await hotel.thenSatisfactionIs("Bob", 3);
});

/** @spec hysteria.cascade */
scenarioTest("the cascade does not depend on which hysteric is looked at first", async ({ hotel }) => {
  hotel.hasBedroom("H1", { floor: 1, position: 0 });
  hotel.hasBedroom("H2", { floor: 1, position: 2 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Hilda", { room: "H1", family: "hysteric", bonus: 4 });
  hotel.hasLodgedGuest("Helga", { room: "H2", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 7 });

  await hotel.thenSatisfactionIs("Bob", 4);
});
