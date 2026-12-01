import { test } from "node:test";
import assert from "node:assert/strict";
import { Effects } from "../../../../src/core/domain/values/effects.ts";

/** @spec value.effects */
test("the server mask 20 means smells and heat", () => {
  assert.deepEqual(Effects.fromServerMask(20).list(), ["heat", "smells"]);
});

/** @spec value.effects */
test("the server mask 0 means no effect", () => {
  assert.deepEqual(Effects.fromServerMask(0).list(), []);
});

/** @spec value.effects */
test("every known bit is read", () => {
  assert.deepEqual(Effects.fromServerMask(63).list(), ["neighborhood", "humidity", "heat", "noise", "smells", "food"]);
});

/** @spec value.effects */
test("an unknown bit is refused instead of being ignored", () => {
  assert.throws(() => Effects.fromServerMask(64), /unknown/);
  assert.throws(() => Effects.fromServerMask(128 + 4), /unknown/);
});

/** @spec value.effects */
test("effects tell whether they contain an effect", () => {
  const effects = Effects.of("heat", "food");

  assert.equal(effects.has("heat"), true);
  assert.equal(effects.has("noise"), false);
});
