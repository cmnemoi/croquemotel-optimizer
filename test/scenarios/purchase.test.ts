import { scenarioTest } from "../dsl/scenario.ts";

/** @spec purchase.opt-in @spec panel.buys */
scenarioTest("the player keeps the tokens: unless allowed, the plan buys nothing", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat"] });
  hotel.hasTokens(50);

  await optimizer.setsTokenRate(3);
  await optimizer.proposesPlan();

  await optimizer.thenPlanBuys([]);
});

/** @spec panel.buys */
scenarioTest("forbidding the purchases again takes them out of the plan", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat"] });
  hotel.hasTokens(4);

  await optimizer.setsTokenRate(3);
  await optimizer.allowsPurchases();
  await optimizer.proposesPlan();
  await optimizer.thenPlanBuys(["radiator"]);
  await optimizer.forbidsPurchases();
  await optimizer.proposesPlan();

  await optimizer.thenPlanBuys([]);
});

/** With 4 tokens, the radiator is all the plan can afford. @spec purchase.in-plan */
scenarioTest("a guest who likes heat, with no radiator in stock: the plan buys one and installs it", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat"] });
  hotel.hasTokens(4);

  await optimizer.setsTokenRate(3);
  await optimizer.allowsPurchases();
  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([
    { kind: "buy", item: "radiator" },
    { kind: "assign", guest: "Alice", room: "A" },
    { kind: "equip", equipment: "radiator", room: "A" },
  ]);
});

/**
 * The quick estimate keeps Alice in the plain bedroom, where a kit does
 * nothing: only the plan rebuilt around the kit puts her in the repaired one.
 *
 * @spec purchase.in-plan @spec purchase.candidates
 */
scenarioTest("a wrecked luxury bedroom: the plan buys a repair kit and puts the guest there", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("Damaged", { floor: 1, position: 0, level: 3, damages: 5 });
  hotel.hasBedroom("Plain", { floor: 2, position: 0 });
  hotel.hasWaitingGuest("Alice");
  hotel.hasTokens(5);

  await optimizer.setsTokenRate(3);
  await optimizer.allowsPurchases();
  await optimizer.proposesPlan();

  await optimizer.thenPlanBuys(["repairKit"]);
  await optimizer.thenPlanPlaces("Alice", "Damaged");
});

/** @spec purchase.in-plan */
scenarioTest("with tokens to spare, the plan keeps buying as long as a purchase pays: a radiator, then a big present", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat"] });
  hotel.hasTokens(10);

  await optimizer.setsTokenRate(3);
  await optimizer.allowsPurchases();
  await optimizer.proposesPlan();

  await optimizer.thenPlanBuys(["radiator", "bigPresent"]);
});

/** @spec purchase.only-what-helps */
scenarioTest("with no guest to please, nothing is bought", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasTokens(50);

  await optimizer.setsTokenRate(3);
  await optimizer.allowsPurchases();
  await optimizer.proposesPlan();

  await optimizer.thenPlanBuys([]);
});

/** @spec purchase.only-what-helps */
scenarioTest("when a token is worth more than what the item brings, nothing is bought", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat"] });
  hotel.hasTokens(10);

  await optimizer.setsTokenRate(12);
  await optimizer.allowsPurchases();
  await optimizer.proposesPlan();

  await optimizer.thenPlanBuys([]);
});

/** @spec purchase.tokens */
scenarioTest("without the tokens for the radiator, it is not bought", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat"] });
  hotel.hasTokens(3);

  await optimizer.setsTokenRate(3);
  await optimizer.allowsPurchases();
  await optimizer.proposesPlan();

  await optimizer.thenPlanBuys([]);
});

/** @spec purchase.in-plan @spec apply.buy */
scenarioTest("applying the plan buys the radiator at the Supermarket, then installs it", async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Alice", { likes: ["heat"] });
  hotel.hasTokens(4);

  await optimizer.setsTokenRate(3);
  await optimizer.allowsPurchases();
  await optimizer.proposesPlan();
  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenTokensLeftAre(0);
});
