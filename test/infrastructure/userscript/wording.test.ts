import { test } from "node:test";
import assert from "node:assert/strict";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { applyLabel, searchTimeLabel } from "../../../src/infrastructure/userscript/wording.ts";

/** @spec panel.apply-label */
test("one action is offered in the singular", () => {
  assert.equal(applyLabel(1), "Appliquer cette action");
});

/** @spec panel.apply-label */
test("several actions are offered in the plural", () => {
  assert.equal(applyLabel(2), "Appliquer ces 2 actions");
  assert.equal(applyLabel(12), "Appliquer ces 12 actions");
});

/** @spec panel.search-time */
test("a search under a second is told in milliseconds", () => {
  assert.equal(searchTimeLabel(Duration.ofMilliseconds(37.4)), "calculé en 37 ms");
  assert.equal(searchTimeLabel(Duration.ofMilliseconds(0.2)), "calculé en moins d'1 ms");
});

/** @spec panel.search-time */
test("a search of a second or more is told in seconds, the French way", () => {
  assert.equal(searchTimeLabel(Duration.ofMilliseconds(1000)), "calculé en 1,0 s");
  assert.equal(searchTimeLabel(Duration.ofMilliseconds(2040)), "calculé en 2,0 s");
});
