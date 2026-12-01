import { test } from "node:test";
import { scenario } from "../dsl/scenario.ts";

/** @spec isolation.blocks-incoming */
test("an isolated guest receives no effect from neighbours", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1, equipment: ["isolation"] });
  hotel.hasLodgedGuest("Alice", { room: "A", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec isolation.blocks-incoming */
test("an isolated guest receives no neighbourhood and no zombie joy", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1, equipment: ["isolation"] });
  hotel.hasLodgedGuest("Zed", { room: "A", family: "zombie" });
  hotel.hasLodgedGuest("Bob", { room: "B", dislikes: ["neighborhood"] });

  await hotel.thenSatisfactionIs("Bob", 5);
});

/** @spec isolation.blocks-outgoing */
test("an isolated guest gives nothing to neighbours", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["isolation"] });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["heat", "neighborhood"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec isolation.own-equipment-works */
test("the equipment of an isolated room still acts on it", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["isolation", "radiator"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 5);
});
