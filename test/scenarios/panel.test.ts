import { scenarioTest, type ScenarioOptions } from "../dsl/scenario.ts";

const ON_SCREEN: ScenarioOptions = { onlyOn: ["e2e"], because: "only the userscript has a panel on screen" };

/** @spec panel.open @spec panel.content @spec panel.room-numbers @spec panel.search-time @spec panel.apply-label */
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
  await optimizer.thenPlanIsOptimal();
  await optimizer.thenNoGapIsShown();
  await optimizer.thenSearchTimeIsShown();
  await optimizer.thenApplyButtonSays("Appliquer cette action");
});

/** @spec panel.plan-cache */
scenarioTest("reopening the panel reuses the plan until the hotel changes", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob", { troubles: 1 });
  await optimizer.proposesPlan();
  await optimizer.thenSearchTimeIsShown();

  await optimizer.proposesPlan();

  await optimizer.thenCacheHitIsShown();
  await optimizer.thenPlanPlaces("Bob", "A");
  hotel.welcomesWaitingGuest("Zoe", { bonus: 3 });

  await optimizer.proposesPlan();

  await optimizer.thenSearchTimeIsShown();
  await optimizer.thenPlanPlaces("Zoe", "A");
});

/** @spec panel.room-numbers */
scenarioTest("a bedroom left of the first column shifts every room number, like in the game", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("West", { floor: 1, position: -1 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasLodgedGuest("Alice", { room: "West" });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanPlaces("Bob", "C");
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

/** @spec search.in-worker */
scenarioTest("the search runs in a Web Worker, so that the game goes on meanwhile", { onlyOn: ["e2e"], because: "only a browser runs Web Workers" }, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob");

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([{ kind: "assign", guest: "Bob", room: "A" }]);
  await optimizer.thenSearchRanInAWorker();
});

/** @spec panel.settings */
scenarioTest("the search settings the player set are still there on the next visit", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });

  await optimizer.setsSearchBudget(5);
  await optimizer.setsMoveCap(3);
  await optimizer.revisitsGame();

  await optimizer.thenSearchSettingsShownAre({ budgetSeconds: 5, moveCap: 3 });
});

/** @spec panel.token-rate */
scenarioTest("the token rate the player set is still there on the next visit", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0 });

  await optimizer.setsTokenRate(7.5);
  await optimizer.revisitsGame();

  await optimizer.thenTokenRateShownIs(7.5);
});

/** @spec panel.repair-label @spec panel.apply-label @spec apply.deferred */
scenarioTest("a repair and the placement after it: the button counts only the repair, which is sent now", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.hasBedroom("A", { floor: 1, position: 0, damages: 3 });
  hotel.hasWaitingGuest("Alice", { stayNights: 5, bonus: 4 });
  hotel.hasIdleStaff(1);

  await optimizer.proposesPlan();

  await optimizer.thenPlanIs([
    { kind: "repair", room: "A" },
    { kind: "assign", guest: "Alice", room: "A", afterRepair: true },
  ]);
  await optimizer.thenApplyButtonSays("Appliquer cette action");
});
