import { test } from "node:test";
import { inMemoryOnly } from "../dsl/drivers.ts";
import { scenario } from "../dsl/scenario.ts";

/** @spec satisfaction.base */
test("a guest without tastes nor neighbours has a satisfaction of 3", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A" });

  await hotel.thenSatisfactionIs("Bob", 3);
});

/** @spec satisfaction.liked-present */
test("a liked effect from one neighbour adds 2", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 5);
});

/** @spec satisfaction.liked-present */
test("a liked effect adds 2 per source", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("Left", { floor: 1, position: 0 });
  hotel.hasBedroom("Middle", { floor: 1, position: 1 });
  hotel.hasBedroom("Right", { floor: 1, position: 2 });
  hotel.hasBedroom("Above", { floor: 2, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "Left", emits: ["heat"] });
  hotel.hasLodgedGuest("Carol", { room: "Right", emits: ["heat"] });
  hotel.hasLodgedGuest("Dave", { room: "Above", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "Middle", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 9);
});

/** @spec satisfaction.liked-absent */
test("a liked effect that nobody gives off removes 3", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec satisfaction.disliked-present */
test("a disliked effect removes 3 per source", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("Left", { floor: 1, position: 0 });
  hotel.hasBedroom("Middle", { floor: 1, position: 1 });
  hotel.hasBedroom("Right", { floor: 1, position: 2 });
  hotel.hasBedroom("Above", { floor: 2, position: 1 });
  hotel.hasBedroom("Below", { floor: 0, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "Left", emits: ["smells"] });
  hotel.hasLodgedGuest("Carol", { room: "Right", emits: ["smells"] });
  hotel.hasLodgedGuest("Dave", { room: "Above", emits: ["heat"] });
  hotel.hasLodgedGuest("Erin", { room: "Below", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "Middle", likes: ["heat"], dislikes: ["smells"] });

  await hotel.thenSatisfactionIs("Bob", 1);
});

/** @spec satisfaction.disliked-absent */
test("a disliked effect that nobody gives off adds 2", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", dislikes: ["noise"] });

  await hotel.thenSatisfactionIs("Bob", 5);
});

/** @spec satisfaction.neighbor-effects */
test("a guest two positions away on the same floor is not a neighbour", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "C", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec satisfaction.neighbor-effects */
test("position -1 touches position 0", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("West", { floor: 1, position: -1 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "West", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 5);
});

/** @spec satisfaction.neighbor-effects */
test("the guest above and the guest below are neighbours", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("Above", { floor: 3, position: 0 });
  hotel.hasBedroom("A", { floor: 2, position: 0 });
  hotel.hasBedroom("Below", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "Above", emits: ["heat"] });
  hotel.hasLodgedGuest("Carol", { room: "Below", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 7);
});

/** @spec satisfaction.neighbor-effects */
test("a diagonal guest and a guest two floors up are not neighbours", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("Diagonal", { floor: 2, position: 1 });
  hotel.hasBedroom("TwoUp", { floor: 3, position: 0 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "Diagonal", emits: ["heat"] });
  hotel.hasLodgedGuest("Carol", { room: "TwoUp", emits: ["heat"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec satisfaction.no-self-effect */
test("a guest never receives their own effect", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["heat"], emits: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec satisfaction.multi-effect-sources */
test("each effect of a plant is a source", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Ivy", { room: "A", family: "plant", emits: ["heat", "smells"] });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["heat", "smells"] });

  await hotel.thenSatisfactionIs("Bob", 7);
});

/** @spec satisfaction.multi-effect-sources */
test("a DJ gives off noise and heat", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["dj"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["noise", "heat"] });

  await hotel.thenSatisfactionIs("Bob", 7);
});

/** @spec satisfaction.multi-effect-sources */
test("a year-old buffet gives off food and smells", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["oldBuffet"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["food", "smells"] });

  await hotel.thenSatisfactionIs("Bob", 7);
});

/** @spec satisfaction.neighborhood */
test("each occupied neighbouring room is a source of neighbourhood", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A" });
  hotel.hasLodgedGuest("Carol", { room: "C" });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["neighborhood"] });

  await hotel.thenSatisfactionIs("Bob", 7);
});

/** @spec satisfaction.neighborhood */
test("an empty neighbouring room is no neighbourhood", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["neighborhood"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec satisfaction.ghost */
test("a ghost does not count as neighbourhood", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Casper", { room: "A", family: "ghost" });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["neighborhood"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec satisfaction.friend-equipment */
test("an imaginary friend is a source of neighbourhood for its room", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["friend"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["neighborhood"] });

  await hotel.thenSatisfactionIs("Bob", 5);
});

/** @spec satisfaction.equipment-effects */
test("equipment acts on its own room", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["radiator"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 5);
});

/** @spec satisfaction.equipment-effects */
test("a radiator does not heat the neighbouring room", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["radiator"] });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A" });
  hotel.hasLodgedGuest("Bob", { room: "B", likes: ["heat"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec satisfaction.zombie-joy */
test("a zombie neighbour adds 1 of joy", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Zed", { room: "A", family: "zombie" });
  hotel.hasLodgedGuest("Bob", { room: "B" });

  await hotel.thenSatisfactionIs("Bob", 4);
});

/** @spec satisfaction.zombie-joy */
test("a zombie neighbour still counts as neighbourhood for whoever dislikes it", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Zed", { room: "A", family: "zombie" });
  hotel.hasLodgedGuest("Bob", { room: "B", dislikes: ["neighborhood"] });

  await hotel.thenSatisfactionIs("Bob", 1);
});

/** @spec satisfaction.vip-base @spec satisfaction.vip-luxury */
test("a VIP starts at 1 and gains 2 in a luxury room", async () => {
  const { hotel } = scenario();
  hotel.isAtLevel(3);
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2 });
  hotel.hasLodgedGuest("Vic", { room: "A", vip: true });

  await hotel.thenSatisfactionIs("Vic", 3);
});

/** @spec satisfaction.vip-luxury */
test("a VIP loses 3 in a room that is not luxury", async () => {
  const { hotel } = scenario();
  hotel.isAtLevel(3);
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 1 });
  hotel.hasLodgedGuest("Vic", { room: "A", vip: true, bonus: 5 });

  await hotel.thenSatisfactionIs("Vic", 3);
});

/** @spec satisfaction.vip-luxury */
test("from hotel level 4, a level 2 room is no longer luxury", async () => {
  const { hotel } = scenario();
  hotel.isAtLevel(4);
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2 });
  hotel.hasLodgedGuest("Vic", { room: "A", vip: true, bonus: 5 });

  await hotel.thenSatisfactionIs("Vic", 3);
});

/** @spec satisfaction.vip-luxury */
test("from hotel level 4, a level 3 room is luxury", async () => {
  const { hotel } = scenario();
  hotel.isAtLevel(4);
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 3 });
  hotel.hasLodgedGuest("Vic", { room: "A", vip: true, bonus: 5 });

  await hotel.thenSatisfactionIs("Vic", 8);
});

/** @spec satisfaction.mastery-base */
test("a mastery bonus frozen at birth adds to the base", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", family: "blob", masteryBonus: 2 });

  await hotel.thenSatisfactionIs("Bob", 5);
});

/** @spec satisfaction.bonus */
test("bonuses already received add up", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 2 });

  await hotel.thenSatisfactionIs("Bob", 5);
});

/** @spec satisfaction.research-bonus */
test("the research satisfaction bonus adds to every guest", inMemoryOnly("no talent of the remake grants satisfaction_bonus"), async () => {
  const { hotel } = scenario();
  hotel.hasResearch({ satisfactionBonus: 1 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "A" });
  hotel.hasLodgedGuest("Bob", { room: "C" });

  await hotel.thenSatisfactionIs("Alice", 4);
  await hotel.thenSatisfactionIs("Bob", 4);
});

/** @spec satisfaction.troubles */
test("troubles already suffered are removed", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", troubles: 2 });

  await hotel.thenSatisfactionIs("Bob", 1);
});

/** @spec satisfaction.move-penalty */
test("the move penalty is added", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", movePenalty: -2 });

  await hotel.thenSatisfactionIs("Bob", 1);
});

/** @spec satisfaction.damages */
test("each damage point removes 1", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 2 });
  hotel.hasLodgedGuest("Bob", { room: "A" });

  await hotel.thenSatisfactionIs("Bob", 1);
});

/** @spec satisfaction.damages */
test("6 damage points count as 5", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 6 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 6 });

  await hotel.thenSatisfactionIs("Bob", 4);
});

/** @spec satisfaction.vip-damages */
test("each damage point removes 2 from a VIP", async () => {
  const { hotel } = scenario();
  hotel.isAtLevel(1);
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2, damages: 2 });
  hotel.hasLodgedGuest("Vic", { room: "A", vip: true, bonus: 5 });

  await hotel.thenSatisfactionIs("Vic", 4);
});

/** @spec satisfaction.clamp */
test("a raw score above 10 gives a satisfaction of 10", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 10 });

  await hotel.thenSatisfactionIs("Bob", 10);
});

/** @spec satisfaction.clamp */
test("a raw score below 0 gives a satisfaction of 0", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", troubles: 10 });

  await hotel.thenSatisfactionIs("Bob", 0);
});

/** @spec satisfaction.multi-effect-sources @spec satisfaction.equipment-effects */
test("each ordinary equipment gives off its own effect", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["humidifier", "hifi"] });
  hotel.hasBedroom("C", { floor: 1, position: 2, equipment: ["mummy", "buffet"] });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["humidity", "noise"] });
  hotel.hasLodgedGuest("Carl", { room: "C", likes: ["smells", "food"] });

  await hotel.thenSatisfactionIs("Bob", 7);
  await hotel.thenSatisfactionIs("Carl", 7);
});

/** @spec satisfaction.liked-absent */
test("humidity is a taste like the others", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", likes: ["humidity"] });

  await hotel.thenSatisfactionIs("Bob", 0);
});
