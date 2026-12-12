import { test } from "node:test";
import assert from "node:assert/strict";
import { greedyInstallations } from "../../../src/core/domain/installation/greedy-installations.ts";
import { Inventory } from "../../../src/core/domain/inventory.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { SearchTime } from "../../../src/core/domain/search-time.ts";
import { Stay } from "../../../src/core/domain/stay.ts";
import { Effects } from "../../../src/core/domain/values/effects.ts";
import { GameHour } from "../../../src/core/domain/values/game-hour.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

const IN_FIVE_NIGHTS = Stay.lodgedUntil(GameHour.of(5005 * 24 + 10));

/** @spec equip.greedy @spec search.budget */
test("greedy installations given a time limit keep what they installed before it ran out", () => {
  const lovesHeat = (id: string) => aGuest(id, { likes: Effects.of("heat"), stay: IN_FIVE_NIGHTS });
  const hotel = aHotel([aBedroom("A", 0, lovesHeat("Ann")), aBedroom("C", 4, lovesHeat("Cid"))], [], Inventory.of({ radiator: 2 }));
  let checks = 0;
  const forOneInstallation = new SearchTime(() => ++checks > 1);

  const unlimited = greedyInstallations(hotel, Outcome.of(hotel, []));
  const cutShort = greedyInstallations(hotel, Outcome.of(hotel, []), forOneInstallation);

  assert.equal(unlimited.actions.length, 2);
  assert.equal(cutShort.actions.length, 1);
});
