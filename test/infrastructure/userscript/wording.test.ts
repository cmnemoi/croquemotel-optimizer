import { test } from "node:test";
import assert from "node:assert/strict";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import {
  applyLabel,
  departureCostsLabel,
  equipLabel,
  PARCEL_OUT_OF_TIME_LABEL,
  parcelCeilingLabel,
  parcelLabel,
  parcelsWaitingLabel,
  placementLabel,
  moveLabel,
  searchStatusLabel,
  searchTimeLabel,
  useLabel,
} from "../../../src/infrastructure/userscript/wording.ts";

/** @spec panel.equip-label */
test("an installation names the item as the game does, and the guest it helps", () => {
  assert.equal(
    equipLabel({ equipment: "radiator", roomNumber: 101, guestName: "Alice", satisfaction: 5 }),
    "Poser Radiateur surpuissant en chambre 101 (Alice : satisfaction 5/10)",
  );
});

/** @spec parcel.out-of-time */
test("a parcel search cut by the budget says it could not try everything", () => {
  assert.equal(PARCEL_OUT_OF_TIME_LABEL, "Le temps a manqué pour essayer tous les colis.");
});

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

/** @spec panel.placement-label */
test("a placement shows only the guest, bedroom and predicted satisfaction", () => {
  assert.equal(
    placementLabel({ guestName: "Bob", roomNumber: 102, satisfaction: 3 }),
    "Placer Bob en chambre 102 (satisfaction 3/10)",
  );
});

/** @spec panel.placement-label */
test("a parcel uses the same concise placement label", () => {
  assert.equal(
    placementLabel({ guestName: "Sekhmet", roomNumber: 104, satisfaction: 10 }),
    "Placer Sekhmet en chambre 104 (satisfaction 10/10)",
  );
});

/** @spec panel.placement-label */
test("a dissatisfied guest still shows their satisfaction", () => {
  assert.equal(
    placementLabel({ guestName: "Bob", roomNumber: 102, satisfaction: 0 }),
    "Placer Bob en chambre 102 (satisfaction 0/10)",
  );
});

/** @spec parcel.best-suggestion */
test("the ideal parcel is described with its tastes, its effect, its bedroom and its gain", () => {
  assert.equal(
    parcelLabel({ likes: ["neighborhood"], dislikes: ["humidity"], emits: "heat", roomNumber: 102, unlockedGuestNames: [], gain: Money.of(15) }),
    "Colis idéal : aimant le voisinage, détestant l'humidité, dégageant de la chaleur, en chambre 102 → +15 C€ sur le séjour 👀",
  );
});

/** @spec parcel.best-suggestion */
test("two liked tastes are joined with « et »", () => {
  assert.equal(
    parcelLabel({ likes: ["heat", "food"], dislikes: [], emits: "smells", roomNumber: 204, unlockedGuestNames: [], gain: Money.of(32) }),
    "Colis idéal : aimant la chaleur et la nourriture, dégageant des odeurs, en chambre 204 → +32 C€ sur le séjour 👀",
  );
});

/** @spec parcel.unlocks-waiting */
test("a parcel for the queue names the guest it lets in, and warns that it needs another plan", () => {
  assert.equal(
    parcelLabel({ likes: ["neighborhood"], dislikes: ["humidity"], emits: "humidity", roomNumber: 104, unlockedGuestNames: ["Eurokin"], gain: Money.of(10) }),
    "Colis idéal : aimant le voisinage, détestant l'humidité, dégageant de l'humidité, en chambre 104 → +10 C€ sur le séjour en plaçant aussi Eurokin, avec un autre plan 👀",
  );
});

/** @spec parcel.unlocks-waiting */
test("several guests let in by a parcel are joined like a sentence", () => {
  assert.match(
    parcelLabel({ likes: [], dislikes: ["food", "heat"], emits: "noise", roomNumber: 201, unlockedGuestNames: ["Ana", "Bob", "Cid"], gain: Money.of(40) }),
    /en plaçant aussi Ana, Bob et Cid, avec un autre plan/,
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

/** @spec panel.search-status */
test("a finished exact search says the plan is guaranteed optimal", () => {
  assert.equal(searchStatusLabel("proven"), "Plan optimal garanti");
});

/** @spec panel.search-status */
test("a search cut by the budget says the plan is the best found, not proven", () => {
  assert.equal(searchStatusLabel("out-of-time"), "Temps écoulé avant la fin de la recherche : meilleur plan trouvé, sans garantie d'optimalité");
});

/** @spec panel.search-status */
test("with equipment, the status says only the placements are proven", () => {
  assert.equal(searchStatusLabel("placements-only"), "Placements optimaux garantis, équipements et objets au mieux sans garantie");
});

/** @spec panel.search-status */
test("when the search with moves runs out of time, the status says only the placements without moves are proven", () => {
  assert.equal(searchStatusLabel("moves-unproven"), "Placements optimaux garantis sans déménager ; déménagements au mieux, sans garantie");
});

/** @spec panel.move-label */
test("a move names the guest, the bedroom they leave and the one they go to", () => {
  assert.equal(
    moveLabel({ guestName: "Alice", fromRoomNumber: 101, roomNumber: 203, satisfaction: 6 }),
    "Déménager Alice de la chambre 101 en chambre 203 (satisfaction 6/10)",
  );
});

/** @spec panel.departure-costs */
test("departure costs are rounded to the C€", () => {
  assert.equal(departureCostsLabel(Money.of(28.8)), "Coûts de départ prévus : 29 C€");
});

/** @spec panel.use-label */
test("a gift names the item as the game does, and the guest who receives it", () => {
  assert.equal(
    useLabel({ item: "present", roomNumber: 101, guest: { name: "Alice", satisfaction: 5 } }),
    "Offrir Cadeau de bienvenue en chambre 101 (Alice : satisfaction 5/10)",
  );
});

/** @spec panel.use-label */
test("a repair in an empty bedroom names no guest", () => {
  assert.equal(useLabel({ item: "repairKit", roomNumber: 102, guest: null }), "Utiliser Vitaclou en chambre 102");
});
