import { paymentOf } from "../domain/gain.ts";
import type { Bedroom, Guest, HotelSnapshot } from "../domain/hotel.ts";
import { satisfactionsIn } from "../domain/satisfaction.ts";
import type { Money } from "../domain/values/money.ts";
import type { Satisfaction } from "../domain/values/satisfaction.ts";
import type { HotelGateway } from "./hotel-gateway.ts";

export type HotelAssessment = {
  satisfactionOf(guestId: string): Satisfaction;
  nightGainOf(guestId: string): Money;
};

/** What every lodged guest feels and pays right now, as the server computes it. */
export async function assessHotel(gateway: HotelGateway): Promise<HotelAssessment> {
  const hotel = await gateway.snapshot();
  const satisfactions = satisfactionsIn(hotel);
  const satisfactionOf = (guestId: string): Satisfaction => {
    const satisfaction = satisfactions.get(guestId);
    if (!satisfaction) throw new Error(`No lodged guest ${guestId}`);
    return satisfaction;
  };
  return {
    satisfactionOf,
    nightGainOf(guestId) {
      const [bedroom, guest] = lodging(guestId, hotel);
      return paymentOf(guest, bedroom, satisfactionOf(guestId), hotel.research);
    },
  };
}

function lodging(guestId: string, hotel: HotelSnapshot): [Bedroom, Guest] {
  for (const bedroom of hotel.bedrooms) {
    if (bedroom.guest?.id === guestId) return [bedroom, bedroom.guest];
  }
  throw new Error(`No lodged guest ${guestId}`);
}
