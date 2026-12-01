import { test } from "node:test";
import { inMemoryOnly } from "../dsl/drivers.ts";
import { scenario } from "../dsl/scenario.ts";

/** @spec apply.sequential */
test("applying a plan puts every guest where the plan said", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0, forgottenItem: "radiator" });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasWaitingGuest("Alice");
  hotel.hasWaitingGuest("Bob");
  await optimizer.proposesPlan();

  await optimizer.appliesPlan();

  await optimizer.thenApplicationSucceeded();
  await hotel.thenGuestIsIn("Alice", "A");
  await hotel.thenGuestIsIn("Bob", "C");
});

/** @spec apply.stop-on-failure @spec apply.sequential */
test("when the game refuses the second action, the third is never sent", inMemoryOnly("the real game cannot be told to refuse one precise placement"), async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasBedroom("E", { floor: 1, position: 4 });
  hotel.hasWaitingGuest("Alice");
  hotel.hasWaitingGuest("Bob");
  hotel.hasWaitingGuest("Carl");
  hotel.refusesToPlace("Bob", "Cette chambre est en travaux");
  await optimizer.proposesPlan();

  await optimizer.appliesPlan();

  await optimizer.thenApplicationStoppedOn("Bob", "Cette chambre est en travaux", { placed: ["Alice"] });
  await hotel.thenGuestIsIn("Alice", "A");
  await hotel.thenGuestIsWaiting("Bob");
  await hotel.thenGuestIsWaiting("Carl");
});

/** @spec apply.stale-check */
test("when the hotel changed since the plan, nothing is sent and a new plan is shown", async () => {
  const { hotel, optimizer } = scenario();
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasWaitingGuest("Bob", { troubles: 1 });
  await optimizer.proposesPlan();
  hotel.welcomesWaitingGuest("Zoe", { bonus: 3 });

  await optimizer.appliesPlan();

  await optimizer.thenPlanWasOutdated();
  await hotel.thenGuestIsWaiting("Bob");
  await optimizer.thenPlanPlaces("Zoe", "A");
});
