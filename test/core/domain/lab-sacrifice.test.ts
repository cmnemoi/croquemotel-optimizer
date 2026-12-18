import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Lab } from "../../../src/core/domain/lab.ts";
import { SacrificeAction } from "../../../src/core/domain/plan.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

const FREE_LAB = new Lab({ id: "Lab", constructionEnd: null, serviceEnd: null });

function withLab(hotel: Hotel): Hotel {
  return new Hotel({ ...hotel, labs: [FREE_LAB] });
}

/** @spec lab.witnesses */
test("a sacrifice removes the guest, upsets every other guest, lodged or waiting, and closes the Institute for two hours", () => {
  const hotel = withLab(aHotel([aBedroom("A", 0, aGuest("Carol"))], [aGuest("Bob"), aGuest("Dan")]));

  const after = hotel.after([new SacrificeAction({ guest: "Bob", lab: "Lab" })]);

  assert.deepEqual(after.waitingGuests.map(guest => [guest.id, guest.troubles]), [["Dan", 1]]);
  assert.equal(after.bedroomOf("Carol").guest!.troubles, 1);
  assert.equal(after.lab("Lab").isFreeAt(after.now), false);
  assert.equal(after.lab("Lab").isFreeAt(after.now.plusHours(2)), true);
});

/** @spec lab.witnesses */
test("the lodged witnesses lose one point of satisfaction", () => {
  const hotel = withLab(aHotel([aBedroom("A", 0, aGuest("Carol"))], [aGuest("Bob")]));

  const before = Outcome.of(hotel, []).satisfactions.get("Carol")!.value;
  const after = Outcome.of(hotel, [new SacrificeAction({ guest: "Bob", lab: "Lab" })]).satisfactions.get("Carol")!.value;

  assert.equal(after, before - 1);
});

/** @spec snapshot.labs */
test("asking for an Institute the hotel does not have fails loudly", () => {
  assert.throws(() => aHotel([]).lab("Z"), /No lab Z/);
});

/** @spec apply.stale-check */
test("the fingerprint changes when an Institute closes after a sacrifice", () => {
  const hotel = withLab(aHotel([]));
  const closed = hotel.withLab(FREE_LAB.servingFrom(hotel.now));

  assert.notEqual(hotel.fingerprint(), closed.fingerprint());
});
