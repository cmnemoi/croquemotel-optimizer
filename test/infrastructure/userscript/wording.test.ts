import { test } from "node:test";
import assert from "node:assert/strict";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import {
  applyLabel,
  parcelCeilingLabel,
  parcelLabel,
  parcelsWaitingLabel,
  placementLabel,
  searchTimeLabel,
  unlockingParcelLabel,
} from "../../../src/infrastructure/userscript/wording.ts";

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
test("a placement says what it brings to the stay value of the hotel, then the guest's satisfaction", () => {
  assert.equal(
    placementLabel({ guestName: "Bob", isParcel: false, roomNumber: 102, gain: Money.of(7), satisfaction: 3 }),
    "Placer Bob en chambre 102 → +7 C€ sur le séjour (satisfaction 3/10)",
  );
});

/** @spec panel.placement-gain */
test("a parcel's placement says it pays nothing", () => {
  assert.equal(
    placementLabel({ guestName: "Sekhmet", isParcel: true, roomNumber: 104, gain: Money.of(22), satisfaction: 10 }),
    "Placer Sekhmet (colis, ne paie pas) en chambre 104 → +22 C€ sur le séjour (satisfaction 10/10)",
  );
});

/** @spec panel.placement-gain */
test("a placement that costs the hotel shows a minus sign", () => {
  assert.equal(
    placementLabel({ guestName: "Bob", isParcel: false, roomNumber: 102, gain: Money.of(-3), satisfaction: 0 }),
    "Placer Bob en chambre 102 → -3 C€ sur le séjour (satisfaction 0/10)",
  );
});

/** @spec parcel.best-suggestion */
test("the ideal parcel is described with its tastes, its effect, its bedroom and its gain", () => {
  assert.equal(
    parcelLabel({ likes: ["neighborhood"], dislikes: ["humidity"], emits: "heat", roomNumber: 102, gain: Money.of(15) }),
    "Colis idéal : aimant le voisinage, détestant l'humidité, dégageant de la chaleur, en chambre 102 → +15 C€ sur le séjour 👀",
  );
});

/** @spec parcel.best-suggestion */
test("two liked tastes are joined with « et »", () => {
  assert.equal(
    parcelLabel({ likes: ["heat", "food"], dislikes: [], emits: "smells", roomNumber: 204, gain: Money.of(32) }),
    "Colis idéal : aimant la chaleur et la nourriture, dégageant des odeurs, en chambre 204 → +32 C€ sur le séjour 👀",
  );
});

/** @spec parcel.unlocks-waiting */
test("the parcel for the queue names the guests it would let place, and says the plan does not count on it", () => {
  assert.equal(
    unlockingParcelLabel({
      likes: ["neighborhood"],
      dislikes: ["humidity"],
      emits: "humidity",
      roomNumber: 104,
      unlockedGuestNames: ["Eurokin"],
      gain: Money.of(10),
    }),
    "Pour la file : un colis aimant le voisinage, détestant l'humidité, dégageant de l'humidité, en chambre 104, permettrait de placer Eurokin avec un autre plan → +10 C€ sur le séjour. Le plan ci-dessus n'en tient pas compte.",
  );
});

/** @spec parcel.unlocks-waiting */
test("several guests let in by a parcel are joined like a sentence", () => {
  assert.match(
    unlockingParcelLabel({ likes: [], dislikes: ["food", "heat"], emits: "noise", roomNumber: 201, unlockedGuestNames: ["Ana", "Bob", "Cid"], gain: Money.of(40) }),
    /permettrait de placer Ana, Bob et Cid avec un autre plan/,
  );
});

/** @spec parcel.reception-ceiling */
test("at the ceiling, the panel says the game accepts no other parcel", () => {
  assert.equal(parcelCeilingLabel(3), "Déjà 3 colis en attente : le jeu n'en accepte pas d'autre.");
});

/** @spec parcel.waiting-count */
test("waiting parcels are counted in the singular and the plural", () => {
  assert.equal(parcelsWaitingLabel(1), "Tu as déjà 1 colis en attente.");
  assert.equal(parcelsWaitingLabel(2), "Tu as déjà 2 colis en attente.");
});
