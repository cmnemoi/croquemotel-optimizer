import { test } from "node:test";
import assert from "node:assert/strict";
import { Bedroom } from "../../../src/core/domain/bedroom.ts";
import { Guest, type GuestTraits } from "../../../src/core/domain/guest.ts";
import { ResearchBonuses } from "../../../src/core/domain/research.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { Damage } from "../../../src/core/domain/values/damage.ts";
import { Effects } from "../../../src/core/domain/values/effects.ts";
import { RoomLevel } from "../../../src/core/domain/values/room-level.ts";

const ORDINARY: GuestTraits = {
  id: "Bob",
  stay: Stay.waiting(1),
  family: "witch",
  isVip: false,
  likes: Effects.of(),
  dislikes: Effects.of(),
  emits: Effects.of(),
  masteryBonus: 0,
  bonus: 0,
  troubles: 0,
  movePenalty: 0,
};

/** @spec snapshot.whole-counts */
test("a guest refuses a fractional bonus and negative troubles", () => {
  assert.throws(() => new Guest({ ...ORDINARY, bonus: 1.5 }), RangeError);
  assert.throws(() => new Guest({ ...ORDINARY, troubles: -1 }), RangeError);
  assert.throws(() => new Guest({ ...ORDINARY, masteryBonus: -1 }), RangeError);
});

/** @spec snapshot.whole-counts */
test("a move penalty goes from -2 to 0", () => {
  assert.equal(new Guest({ ...ORDINARY, movePenalty: -2 }).movePenalty, -2);
  assert.throws(() => new Guest({ ...ORDINARY, movePenalty: -3 }), RangeError);
  assert.throws(() => new Guest({ ...ORDINARY, movePenalty: 1 }), RangeError);
});

/** @spec snapshot.whole-counts */
test("a stay books at least one night", () => {
  assert.throws(() => Stay.waiting(0), RangeError);
});

/** @spec snapshot.whole-counts */
test("a bedroom is on a whole floor from 0, at a whole position that may be negative", () => {
  const bedroom = (floor: number, position: number) =>
    new Bedroom({
      id: "A",
      floor,
      position,
      level: RoomLevel.of(1),
      damage: Damage.of(0),
      equipment: [],
      guest: null,
      constructionEnd: null,
      forgottenItem: null,
      hasStaff: false,
    });

  assert.equal(bedroom(1, -1).position, -1);
  assert.throws(() => bedroom(-1, 0), RangeError);
  assert.throws(() => bedroom(1, 0.5), RangeError);
});

/** @spec snapshot.whole-counts */
test("talent levels are whole and never negative", () => {
  const research = { satisfactionBonus: 0, bombMastery: 0, deafFishMastery: 0, plantMastery: 0 };

  assert.equal(new ResearchBonuses({ ...research, plantMastery: 2 }).plantMastery, 2);
  assert.throws(() => new ResearchBonuses({ ...research, bombMastery: -1 }), RangeError);
});
