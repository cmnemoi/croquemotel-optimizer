import type { Hotel } from "../domain/hotel.ts";
import type { ItemValuation } from "../domain/item.ts";
import type { Action } from "../domain/plan.ts";
import type { HotelGateway } from "./hotel-gateway.ts";

/**
 * The game knows nothing of what a token is worth to the player: this gateway
 * reads the hotel as the player values its items.
 *
 * @spec panel.token-rate
 */
export function valuedAt(gateway: HotelGateway, valuation: ItemValuation): HotelGateway {
  const valued = (hotel: Hotel) => hotel.withValuation(valuation);
  return {
    snapshot: async () => valued(await gateway.snapshot()),
    snapshotWithServerFigures: async () => {
      const { hotel, figures } = await gateway.snapshotWithServerFigures();
      return { hotel: valued(hotel), figures };
    },
    execute: (action: Action) => gateway.execute(action),
  };
}
