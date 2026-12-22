import { test } from "node:test";
import assert from "node:assert/strict";
import { Hotel } from "../../../src/core/domain/hotel.ts";
import { Lab } from "../../../src/core/domain/lab.ts";
import { sacrificesAfter } from "../../../src/core/domain/lab-sacrifice.ts";
import { AttendAction, RepairAction, SacrificeAction } from "../../../src/core/domain/plan.ts";
import { Outcome } from "../../../src/core/domain/objective.ts";
import { Damage } from "../../../src/core/domain/values/damage.ts";
import { Money } from "../../../src/core/domain/values/money.ts";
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

/** Bob waits for no bedroom; a damaged one and Carol's could take the staff. */
function withMoneyAfterTax(amount: number | null): Hotel {
  const hotel = aHotel([aBedroom("A", 0).withDamage(Damage.of(1)), aBedroom("C", 1, aGuest("Carol"))], [aGuest("Bob")]);
  return new Hotel({ ...withLab(hotel), idleStaff: 1, moneyAfterTax: amount === null ? null : Money.of(amount) });
}

/** @spec lab.tax-first */
test("a till that covers the tax to the last C€ allows a sacrifice, one C€ less does not", () => {
  assert.equal(sacrificesAfter(withMoneyAfterTax(0), []).length, 1);
  assert.equal(sacrificesAfter(withMoneyAfterTax(-1), []).length, 0);
  assert.equal(sacrificesAfter(withMoneyAfterTax(null), []).length, 0);
});

/** @spec lab.tax-first */
test("what the plan's attentions cost must fit in the till besides the tax", () => {
  const attend = [new AttendAction("C")];

  assert.equal(sacrificesAfter(withMoneyAfterTax(10), attend).length, 1);
  assert.equal(sacrificesAfter(withMoneyAfterTax(9), attend).length, 0);
});

/** @spec lab.tax-first */
test("so must its repairs, at 6 C€ a point", () => {
  const twoGuests = (amount: number) => {
    const hotel = withMoneyAfterTax(amount);
    return new Hotel({ ...hotel, waitingGuests: [...hotel.waitingGuests, aGuest("Dan")] });
  };
  const repair = [new RepairAction({ bedroom: "A", points: 1 })];

  assert.equal(sacrificesAfter(twoGuests(6), repair).length, 1);
  assert.equal(sacrificesAfter(twoGuests(5), repair).length, 0);
});

/** @spec snapshot.tax */
test("the till changes the fingerprint of a hotel with an Institute only", () => {
  const rich = withMoneyAfterTax(100);
  const poor = withMoneyAfterTax(-100);
  const withoutLab = (hotel: Hotel) => new Hotel({ ...hotel, labs: [] });

  assert.notEqual(rich.planningFingerprint(), poor.planningFingerprint());
  assert.equal(withoutLab(rich).planningFingerprint(), withoutLab(poor).planningFingerprint());
});
