import type { HotelSnapshot } from "../domain/hotel.ts";

/** The port through which the application reads the hotel. */
export interface HotelGateway {
  snapshot(): Promise<HotelSnapshot>;
}
