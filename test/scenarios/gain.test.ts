import { scenarioTest } from "../dsl/scenario.ts";

/** @spec gain.factor */
scenarioTest("a guest at 10 in a level 1 room pays 50", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 7 });

  await hotel.thenNightGainIs("Bob", 50);
});

/** @spec gain.factor */
scenarioTest("a guest at 0 pays nothing", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", troubles: 3 });

  await hotel.thenNightGainIs("Bob", 0);
});

/** @spec gain.room-level */
scenarioTest("a guest at 8 in a level 2 room pays 42, without float rounding error", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 2 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 5 });

  await hotel.thenNightGainIs("Bob", 42);
});

/** @spec gain.room-level */
scenarioTest("a guest at 8 in a level 3 room pays 56", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 3 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 5 });

  await hotel.thenNightGainIs("Bob", 56);
});

/** @spec gain.blob */
scenarioTest("a broke blob at 10 pays 85", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Blobby", { room: "A", family: "blob", bonus: 7 });

  await hotel.thenNightGainIs("Blobby", 85);
});

/** @spec gain.blob */
scenarioTest("a broke blob at 9 pays half", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Blobby", { room: "A", family: "blob", bonus: 6 });

  await hotel.thenNightGainIs("Blobby", 20);
});

/** @spec gain.blob @spec gain.room-level */
scenarioTest("the blob factor applies before the room level", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, level: 3 });
  hotel.hasLodgedGuest("Blobby", { room: "A", family: "blob", bonus: 7 });

  await hotel.thenNightGainIs("Blobby", 136);
});

/** @spec gain.mastery */
scenarioTest("a deaf fish pays 50 % more per level of its mastery", async ({ hotel }) => {
  hotel.hasResearch({ deafFishMastery: 2 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Nemo", { room: "A", family: "deafFish", bonus: 7 });

  await hotel.thenNightGainIs("Nemo", 100);
});

/** @spec gain.mastery */
scenarioTest("a mastery only pays for its own family", async ({ hotel }) => {
  hotel.hasResearch({ bombMastery: 2, plantMastery: 2 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Nemo", { room: "A", family: "deafFish", bonus: 7 });

  await hotel.thenNightGainIs("Nemo", 50);
});

/** @spec gain.mastery */
scenarioTest("bombs and plants have their own mastery", async ({ hotel }) => {
  hotel.hasResearch({ bombMastery: 1, plantMastery: 2 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Boom", { room: "A", family: "bomb", bonus: 7 });
  hotel.hasLodgedGuest("Ivy", { room: "C", family: "plant", bonus: 7 });

  await hotel.thenNightGainIs("Boom", 75);
  await hotel.thenNightGainIs("Ivy", 100);
});

/** @spec gain.wallet */
scenarioTest("a diamond bed adds 25 %", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, equipment: ["diamondBed"] });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 7 });

  await hotel.thenNightGainIs("Bob", 62);
});

/** @spec gain.parcel */
scenarioTest("a suspicious parcel never pays", async ({ hotel }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Parcel", { room: "A", family: "parcel", bonus: 7 });

  await hotel.thenNightGainIs("Parcel", 0);
});

/** @spec gain.mastery */
scenarioTest("no mastery pays for an ordinary witch", async ({ hotel }) => {
  hotel.hasResearch({ bombMastery: 2, deafFishMastery: 2, plantMastery: 2 });
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Bob", { room: "A", bonus: 7 });

  await hotel.thenNightGainIs("Bob", 50);
});
