import { test } from "node:test";
import assert from "node:assert/strict";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import {
  applyLabel,
  attendLabel,
  deferredPlacementLabel,
  repairLabel,
  revenueLabel,
  sacrificeLabel,
  serviceNewsLabel,
  departureCostsLabel,
  equipLabel,
  PARCEL_OUT_OF_TIME_LABEL,
  parcelCeilingLabel,
  parcelLabel,
  buyLabel,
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
test("a proven plan is said optimal", () => {
  assert.equal(searchStatusLabel("proven"), "Plan optimal");
});

/** @spec panel.search-status */
test("any other plan is the best found, without a guarantee", () => {
  assert.equal(searchStatusLabel("best-found"), "Meilleur plan trouvé, sans garantie qu'il soit optimal");
});

/** @spec panel.move-label */
test("a move names the guest, the bedroom they leave and the one they go to", () => {
  assert.equal(
    moveLabel({ guestName: "Alice", fromRoomNumber: 101, roomNumber: 203, satisfaction: 6 }),
    "Déménager Alice de la chambre 101 en chambre 203 (satisfaction 6/10)",
  );
});

/** @spec panel.revenue */
test("the revenue is rounded to the C€", () => {
  assert.equal(revenueLabel(Money.of(328.4), Money.of(384)), "Recettes restantes estimées : 328 C€ → 384 C€");
  assert.equal(revenueLabel(Money.of(0), Money.of(12.6)), "Recettes restantes estimées : 0 C€ → 13 C€");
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

/** @spec panel.attend-label */
test("an attention names the guest, the bedroom and the average gain, rounded", () => {
  assert.equal(
    attendLabel({ guestName: "Alice", roomNumber: 101, averageGain: 4.4 }),
    "Petites attentions pour Alice, chambre 101 (+4 C€ en moyenne)",
  );
});

/** @spec panel.repair-label */
test("a repair names the bedroom, its points and its price", () => {
  assert.equal(repairLabel({ roomNumber: 101, points: 3, cost: 18 }), "Réparer la chambre 101 (3 points, 18 C€)");
  assert.equal(repairLabel({ roomNumber: 102, points: 1, cost: 6 }), "Réparer la chambre 102 (1 point, 6 C€)");
});

/** @spec panel.repair-label */
test("a placement after a repair says when to ask again, the minute rounded up", () => {
  assert.equal(
    deferredPlacementLabel({ guestName: "Alice", roomNumber: 101, satisfaction: 8, repairEndHour: 5000 * 24 + 12 + 7.5 / 60 }),
    "Placer Alice en chambre 101 (satisfaction 8/10) après la réparation, vers 12 h 08 : relance alors",
  );
  assert.equal(
    deferredPlacementLabel({ guestName: "Bob", roomNumber: 101, satisfaction: 8, repairEndHour: 5000 * 24 + 23 + 59.5 / 60 }),
    "Placer Bob en chambre 101 (satisfaction 8/10) après la réparation, vers 0 h 00 : relance alors",
  );
});

/** @spec purchase.in-plan */
test("a purchase names the item as the game does and its price at the Supermarket", () => {
  assert.equal(buyLabel("humidifier"), "Acheter Climatiseur déréglé au Supermarché (4 jetons) 🛒");
  assert.equal(buyLabel("repairKit"), "Acheter Vitaclou au Supermarché (5 jetons) 🛒");
});

/** @spec lab.witnesses */
test("a sacrifice names the guest, the Institute and what the other guests' trouble costs", () => {
  assert.equal(
    sacrificeLabel({ guestName: "Bob", roomNumber: 102, cost: 4.4, someSpared: false }),
    "Sacrifier Bob à l'Institut du bonheur (salle 102) : −4 C€ pour les autres clients",
  );
  assert.equal(
    sacrificeLabel({ guestName: "Bob", roomNumber: 102, cost: 2.04, someSpared: true }),
    "Sacrifier Bob à l'Institut du bonheur (salle 102) : −2 C€ en moyenne pour les autres clients",
  );
});

/** @spec service.status @spec service.no-machine */
test("the room service says what it did, what it cannot do, and when it comes back", () => {
  const at = new Date(2026, 11, 30, 14, 2).getTime();
  const nextAt = new Date(2026, 11, 30, 14, 32).getTime();
  const round = { served: 1, refusals: [], withoutMachine: 0, waitBeforeNext: Duration.ofSeconds(1800) };

  assert.equal(serviceNewsLabel({ kind: "off" }), null);
  assert.equal(serviceNewsLabel({ kind: "round", round, at, nextAt }), "Service en chambre, à 14 h 02 : 1 demande servie. Prochaine vérification vers 14 h 32.");
  assert.equal(
    serviceNewsLabel({ kind: "round", round: { ...round, served: 0, withoutMachine: 3, refusals: ["Machine occupée"] }, at, nextAt }),
    "Service en chambre, à 14 h 02 : 0 demande servie. 3 demandes sans machine pour y répondre. Le jeu a refusé : « Machine occupée ». Prochaine vérification vers 14 h 32.",
  );
  assert.equal(
    serviceNewsLabel({ kind: "failed", reason: "HTTP 502", at, nextAt }),
    "Service en chambre, à 14 h 02 : jeu injoignable (« HTTP 502 »). Prochaine vérification vers 14 h 32.",
  );
});
