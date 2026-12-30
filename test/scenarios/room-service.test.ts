import { scenarioTest, type ScenarioOptions } from "../dsl/scenario.ts";

const ON_SCREEN: ScenarioOptions = { onlyOn: ["e2e"], because: "only the userscript answers requests by itself, in an open game" };

/** @spec service.opt-in @spec service.machine @spec service.status */
scenarioTest("once the player allows it, the guest who asks for a wash gets it: one more point of satisfaction", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.isAtLevel(2);
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasBedroom("C", { floor: 1, position: 2 });
  hotel.hasServiceMachine({ floor: 0, position: 0, service: "wash" });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 2, asksFor: { service: "wash", expiresInHours: 5 } });
  hotel.hasLodgedGuest("Bob", { room: "C", leavesAfterNights: 2, asksFor: { service: "wash", expiresInHours: 3 } });
  await optimizer.proposesPlan();
  await hotel.thenSatisfactionIs("Bob", 3);

  await optimizer.allowsRoomService();

  await optimizer.thenServiceStatusSays("1 demande servie");
  await hotel.thenSatisfactionIs("Bob", 4);
  await hotel.thenSatisfactionIs("Alice", 3);
});

/** @spec service.no-machine */
scenarioTest("a request for a machine the hotel does not have is told to the player", ON_SCREEN, async ({ hotel, optimizer }) => {
  hotel.isAtLevel(4);
  hotel.hasBedroom("A", { floor: 1, position: 0 });
  hotel.hasServiceMachine({ floor: 0, position: 0, service: "wash" });
  hotel.hasLodgedGuest("Alice", { room: "A", leavesAfterNights: 2, asksFor: { service: "shoe", expiresInHours: 5 } });

  await optimizer.allowsRoomService();

  await optimizer.thenServiceStatusSays("1 demande sans machine pour y répondre");
  await hotel.thenSatisfactionIs("Alice", 3);
});
