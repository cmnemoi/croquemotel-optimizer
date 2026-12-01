import { paymentOf } from "../domain/gain.ts";
import type { Hotel } from "../domain/hotel.ts";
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
  return assessmentOf(await gateway.snapshot());
}

export function assessmentOf(hotel: Hotel): HotelAssessment {
  const satisfactions = satisfactionsIn(hotel);
  const satisfactionOf = (guestId: string): Satisfaction => {
    const satisfaction = satisfactions.get(guestId);
    if (!satisfaction) throw new Error(`No lodged guest ${guestId}`);
    return satisfaction;
  };
  return {
    satisfactionOf,
    nightGainOf(guestId) {
      const bedroom = hotel.bedroomOf(guestId);
      return paymentOf(bedroom.guest!, bedroom, satisfactionOf(guestId), hotel.research);
    },
  };
}
