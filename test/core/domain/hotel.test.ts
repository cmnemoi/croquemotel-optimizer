import { test } from "node:test";
import assert from "node:assert/strict";
import { AssignAction } from "../../../src/core/domain/plan.ts";
import { Effects } from "../../../src/core/domain/values/effects.ts";
import { aBedroom, aGuest, aHotel } from "../../support/hotels.ts";

/** @spec plan.ordered */
test("a placed guest leaves the queue", () => {
  const hotel = aHotel([aBedroom("A", 0)], [aGuest("Bob"), aGuest("Carl")]);

  const after = hotel.after([new AssignAction({ guest: "Bob", bedroom: "A" })]);

  assert.deepEqual(after.waitingGuests.map(guest => guest.id), ["Carl"]);
  assert.equal(after.bedroomOf("Bob").id, "A");
});

/** @spec plan.ordered */
test("asking for a bedroom, a lodged guest or a waiting guest that does not exist fails loudly", () => {
  const hotel = aHotel([aBedroom("Empty", 0), aBedroom("A", 2, aGuest("Ann"))], [aGuest("Bob")]);

  assert.equal(hotel.bedroomOf("Ann").id, "A");
  assert.throws(() => hotel.bedroom("Z"), /No bedroom Z/);
  assert.throws(() => hotel.bedroomOf("Zoe"), /No lodged guest Zoe/);
  assert.throws(() => hotel.waitingGuest("Zoe"), /Zoe is not waiting/);
});

/** @spec apply.stale-check */
test("the fingerprint changes when a guest's tastes change, but not when the clock moves", () => {
  const hotel = aHotel([aBedroom("A", 0, aGuest("Ann", { likes: Effects.of("heat") }))]);
  const otherTastes = aHotel([aBedroom("A", 0, aGuest("Ann", { likes: Effects.of("noise") }))]);

  assert.notEqual(hotel.fingerprint(), otherTastes.fingerprint());
  assert.equal(hotel.fingerprint(), aHotel([aBedroom("A", 0, aGuest("Ann", { likes: Effects.of("heat") }))]).fingerprint());
});

/** @spec apply.stale-check */
test("the fingerprint ignores the order in which the server lists bedrooms and waiting guests", () => {
  const listed = aHotel([aBedroom("A", 0), aBedroom("C", 2, aGuest("Ann"))], [aGuest("Bob"), aGuest("Carl")]);
  const reordered = aHotel([aBedroom("C", 2, aGuest("Ann")), aBedroom("A", 0)], [aGuest("Carl"), aGuest("Bob")]);

  assert.equal(listed.fingerprint(), reordered.fingerprint());
});
