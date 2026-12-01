import { scenarioTest, type ScenarioOptions } from "../dsl/scenario.ts";

const ON_SCREEN: ScenarioOptions = { onlyOn: ["userscript"], because: "only the userscript has a panel on screen" };

/** @spec panel.open @spec panel.content */
scenarioTest("the panel shows the stay value before and after, and each placement with its predicted satisfaction", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("B", { floor: 1, position: 1 });
  hotel.hasLodgedGuest("Alice", { room: "A", emits: ["heat"] });
  hotel.hasWaitingGuest("Bob", { likes: ["heat"] });

  await optimizer.proposesPlan();

  await optimizer.thenPlanValueBeforeIs(14);
  await optimizer.thenPlanValueIs(44);
  await optimizer.thenPlanPlaces("Bob", "B");
  await optimizer.thenPredictedSatisfactionIs("Bob", 5);
  await optimizer.thenPlanIsGuaranteedOptimal();
  await optimizer.thenNoGapIsShown();
});

/** @spec apply.confirm @spec apply.refresh */
scenarioTest("once the player confirms, the game itself shows the guest in the planned bedroom", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob");
  await optimizer.proposesPlan();

  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenGameShowsGuestIn("Bob", "A");
});

/** @spec apply.single-run */
scenarioTest("a double click on the apply button applies the plan only once", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob");
  await optimizer.proposesPlan();

  await optimizer.appliesPlanWithDoubleClick();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenGuestIsIn("Bob", "A");
});

/** @spec oracle.show-gaps */
scenarioTest("when the server announces another satisfaction, the panel shows the gap", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasLodgedGuest("Alice", { room: "A" });
  hotel.serverAnnouncesSatisfaction("Alice", 9);

  await optimizer.proposesPlan();

  await optimizer.thenGapIsShownFor("Alice", { figure: "satisfaction", server: 9, computed: 3 });
});
