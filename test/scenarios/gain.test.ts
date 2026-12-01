import { test } from "node:test";
import { scenario } from "../dsl/scenario.ts";

/** @spec gain.factor */
test("a guest at 10 in a level 1 room pays 50", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 7 });

  await hotel.thenNightGainIs("Bob", 50);
});

/** @spec gain.factor */
test("a guest at 0 pays nothing", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", troubles: 3 });

  await hotel.thenNightGainIs("Bob", 0);
});

/** @spec gain.room-level */
test("a guest at 8 in a level 2 room pays 42, without float rounding error", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 5 });

  await hotel.thenNightGainIs("Bob", 42);
});

/** @spec gain.room-level */
test("a guest at 8 in a level 3 room pays 56", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 3 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 5 });

  await hotel.thenNightGainIs("Bob", 56);
});

/** @spec gain.blob */
test("a broke blob at 10 pays 85", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Blobby", { room: "A", family: "blob", bonus: 7 });

  await hotel.thenNightGainIs("Blobby", 85);
});

/** @spec gain.blob */
test("a broke blob at 9 pays half", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Blobby", { room: "A", family: "blob", bonus: 6 });

  await hotel.thenNightGainIs("Blobby", 20);
});

/** @spec gain.blob @spec gain.room-level */
test("the blob factor applies before the room level", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 3 });
  hotel.hasLodgedGuest("Blobby", { room: "A", family: "blob", bonus: 7 });

  await hotel.thenNightGainIs("Blobby", 136);
});

/** @spec gain.mastery */
test("a deaf fish pays 50 % more per level of its mastery", async () => {
  const { hotel } = scenario();
  hotel.hasResearch({ deafFishMastery: 2 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Nemo", { room: "A", family: "deafFish", bonus: 7 });

  await hotel.thenNightGainIs("Nemo", 100);
});

/** @spec gain.mastery */
test("a mastery only pays for its own family", async () => {
  const { hotel } = scenario();
  hotel.hasResearch({ bombMastery: 2, plantMastery: 2 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Nemo", { room: "A", family: "deafFish", bonus: 7 });

  await hotel.thenNightGainIs("Nemo", 50);
});

/** @spec gain.mastery */
test("bombs and plants have their own mastery", async () => {
  const { hotel } = scenario();
  hotel.hasResearch({ bombMastery: 1, plantMastery: 2 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Boom", { room: "A", family: "bomb", bonus: 7 });
  hotel.hasLodgedGuest("Ivy", { room: "C", family: "plant", bonus: 7 });

  await hotel.thenNightGainIs("Boom", 75);
  await hotel.thenNightGainIs("Ivy", 100);
});

/** @spec gain.wallet */
test("a diamond bed adds 25 %", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["diamondBed"] });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 7 });

  await hotel.thenNightGainIs("Bob", 62);
});

/** @spec gain.parcel */
test("a suspicious parcel never pays", async () => {
  const { hotel } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Parcel", { room: "A", family: "parcel", bonus: 7 });

  await hotel.thenNightGainIs("Parcel", 0);
});

/** @spec gain.mastery */
test("no mastery pays for an ordinary witch", async () => {
  const { hotel } = scenario();
  hotel.hasResearch({ bombMastery: 2, deafFishMastery: 2, plantMastery: 2 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 7 });

  await hotel.thenNightGainIs("Bob", 50);
});
