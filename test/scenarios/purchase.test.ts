import { scenarioTest } from "../dsl/scenario.ts";

/** @spec purchase.best-suggestion */
scenarioTest("a guest who likes heat, with no radiator in stock: a radiator is advised", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat"] });

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenBestPurchaseIs({ item: "radiator", price: 4, gain: 18 });
});

/** @spec purchase.only-what-helps */
scenarioTest("with a radiator already in stock, the plan uses it and advises what else she likes", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat", "humidity"] });
  hotel.hasInStock("radiator");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenBestPurchaseIs({ item: "humidifier", price: 4, gain: 30 });
});

/** @spec purchase.only-what-helps */
scenarioTest("with no guest to please, no purchase is advised", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });

  await optimizer.proposesPlan();

  await optimizer.thenNoPurchaseIsSuggested();
});


/**
 * With the kit in stock, the plan would put Alice in the repaired bedroom;
 * the advice keeps her where the proposed plan puts her.
 *
 * @spec purchase.same-placements
 */
scenarioTest("the advice keeps the placements of the proposed plan, even for a repair kit", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("Damaged", { floor: 1, position: 0, level: 3, damages: 5 });
  hotel.hasBedroom("Plain", { floor: 2, position: 0 });
  hotel.hasWaitingGuest("Alice");

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Alice", "Plain");
  await optimizer.thenBestPurchaseIs({ item: "repairKit", price: 5, gain: 45 });
});

/** @spec purchase.same-placements */
scenarioTest("with the same kit already in stock, the plan moves Alice into the repaired bedroom", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("Damaged", { floor: 1, position: 0, level: 3, damages: 5 });
  hotel.hasBedroom("Plain", { floor: 2, position: 0 });
  hotel.hasWaitingGuest("Alice");
  hotel.hasInStock("repairKit");

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Alice", "Damaged");
});
