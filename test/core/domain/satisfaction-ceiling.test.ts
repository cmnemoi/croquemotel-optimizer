import assert from "node:assert/strict";
import { test } from "node:test";
import { AssignAction } from "../../../src/core/domain/plan.ts";
import { satisfactionCeiling } from "../../../src/core/domain/satisfaction.ts";
import { StaysEvaluation } from "../../../src/core/domain/stays.ts";
import { randomBusyHotel, seededRandom } from "../../support/random-hotels.ts";

/** @spec search.exact-first */
test("on 500 busy random hotels, nobody ever feels more than their ceiling, whoever comes into the bedrooms left open", () => {
  const random = seededRandom(31);
  for (let sample = 0; sample < 500; sample++) {
    const hotel = randomBusyHotel(random);
    const open = new Set(hotel.freeBedrooms().filter(() => random() < 0.7).map(bedroom => bedroom.id));
    const ceilings = new Map(
      hotel.occupiedBedrooms().map(bedroom => [bedroom.guest!.id, satisfactionCeiling(bedroom.guest!, bedroom, hotel, bedroom.guest!.movePenalty, neighbour => open.has(neighbour.id))]),
    );
    let filled = hotel;
    for (const bedroomId of open) {
      const guest = filled.waitingGuests[Math.floor(random() * filled.waitingGuests.length)];
      if (guest && random() < 0.8) filled = new AssignAction({ guest: guest.id, bedroom: bedroomId }).appliedTo(filled);
    }

    const { satisfactionsNow, departures } = StaysEvaluation.of(filled).forecast;
    for (const [guestId, ceiling] of ceilings) {
      assert.ok(satisfactionsNow.get(guestId)!.value <= ceiling, `sample ${sample}: ${guestId} feels ${satisfactionsNow.get(guestId)!.value} now, above ${ceiling}`);
      const departure = departures.find(leaving => leaving.bedroom.guest!.id === guestId)!;
      assert.ok(departure.satisfaction.value <= ceiling, `sample ${sample}: ${guestId} leaves at ${departure.satisfaction.value}, above ${ceiling}`);
    }
  }
});
