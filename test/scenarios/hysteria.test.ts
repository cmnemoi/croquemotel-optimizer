import { test } from "node:test";
import { scenario } from "../dsl/scenario.ts";

/** @spec hysteria.scream-threshold @spec hysteria.penalty */
test("a hysteric at 4 screams and every other guest loses 3", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 3 });

  await hotel.thenSatisfactionIs("Bob", 3);
});

/** @spec hysteria.scream-threshold */
test("a hysteric at 5 does not scream", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", bonus: 2 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 3 });

  await hotel.thenSatisfactionIs("Bob", 6);
});

/** @spec hysteria.not-herself */
test("a screaming hysteric does not hear herself", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", bonus: 1 });

  await hotel.thenSatisfactionIs("Helga", 4);
});

/** @spec hysteria.cascade */
test("a scream can push a second hysteric to scream", async () => {
  const { hotel } = scenario();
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
test("the threshold reads the bounded satisfaction, not the raw score", async () => {
  const { hotel } = scenario();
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
test("an isolated guest still hears the screams", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("H", { floor: 1, position: 0 });
  hotel.hasBedroom("Far", { floor: 3, position: 0, equipment: ["isolation"] });
  hotel.hasLodgedGuest("Helga", { room: "H", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 3 });

  await hotel.thenSatisfactionIs("Bob", 3);
});

/** @spec hysteria.cascade */
test("the cascade does not depend on which hysteric is looked at first", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("H1", { floor: 1, position: 0 });
  hotel.hasBedroom("H2", { floor: 1, position: 2 });
  hotel.hasBedroom("Far", { floor: 3, position: 0 });
  hotel.hasLodgedGuest("Hilda", { room: "H1", family: "hysteric", bonus: 4 });
  hotel.hasLodgedGuest("Helga", { room: "H2", family: "hysteric", bonus: 1 });
  hotel.hasLodgedGuest("Bob", { room: "Far", bonus: 7 });

  await hotel.thenSatisfactionIs("Bob", 4);
});
