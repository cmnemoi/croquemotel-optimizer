import { test } from "node:test";
import assert from "node:assert/strict";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import { applyLabel, parcelLabel, placementLabel, searchTimeLabel } from "../../../src/infrastructure/userscript/wording.ts";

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

/** @spec panel.placement-gain */
test("a placement says what it brings to the hotel per night, then the guest's satisfaction", () => {
  assert.equal(
    placementLabel({ guestName: "Bob", isParcel: false, roomNumber: 102, nightGain: Money.of(7), satisfaction: 3 }),
    "Placer Bob en chambre 102 → +7 C€ par nuit pour l'hôtel (satisfaction 3/10)",
  );
});

/** @spec panel.placement-gain */
test("a parcel's placement says it pays nothing", () => {
  assert.equal(
    placementLabel({ guestName: "Sekhmet", isParcel: true, roomNumber: 104, nightGain: Money.of(22), satisfaction: 10 }),
    "Placer Sekhmet (colis, ne paie pas) en chambre 104 → +22 C€ par nuit pour l'hôtel (satisfaction 10/10)",
  );
});

/** @spec panel.placement-gain */
test("a placement that costs the hotel shows a minus sign", () => {
  assert.equal(
    placementLabel({ guestName: "Bob", isParcel: false, roomNumber: 102, nightGain: Money.of(-3), satisfaction: 0 }),
    "Placer Bob en chambre 102 → -3 C€ par nuit pour l'hôtel (satisfaction 0/10)",
  );
});

/** @spec parcel.best-suggestion */
test("the ideal parcel is described with its tastes, its effect, its bedroom and its gain", () => {
  assert.equal(
    parcelLabel({ likes: ["neighborhood"], dislikes: ["humidity"], emits: "heat", roomNumber: 102, nightGain: Money.of(15) }),
    "Colis idéal : aimant le voisinage, détestant l'humidité, dégageant de la chaleur, en chambre 102 → +15 C€ par nuit 👀",
  );
});

/** @spec parcel.best-suggestion */
test("two liked tastes are joined with « et »", () => {
  assert.equal(
    parcelLabel({ likes: ["heat", "food"], dislikes: [], emits: "smells", roomNumber: 204, nightGain: Money.of(32) }),
    "Colis idéal : aimant la chaleur et la nourriture, dégageant des odeurs, en chambre 204 → +32 C€ par nuit 👀",
  );
});
