import { test } from "node:test";
import assert from "node:assert/strict";
import type { HotelGateway } from "../../../src/core/application/hotel-gateway.ts";
import { valuedAt } from "../../../src/core/application/valued-gateway.ts";
import { ItemValuation } from "../../../src/core/domain/item.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
import { aBedroom, aHotel } from "../../support/hotels.ts";

/** @spec panel.token-rate */
test("the hotel read with the server's figures is valued like any other read, and the figures stay the server's", async () => {
  const hotel = aHotel([aBedroom("A", 0)]);
  const figures = [{ guestId: "Ann", satisfaction: 7, gain: 42 }];
  const game: HotelGateway = {
    snapshot: async () => hotel,
    snapshotWithServerFigures: async () => ({ hotel, figures }),
    execute: async () => {},
  };

  const read = await valuedAt(game, ItemValuation.atRate(Money.of(10))).snapshotWithServerFigures();

  assert.equal(read.hotel.valuation.valueOf("present").amount, 20);
  assert.deepEqual(read.figures, figures);
});
