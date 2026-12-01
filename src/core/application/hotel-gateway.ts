import type { HotelSnapshot } from "../domain/hotel.ts";
import type { Action } from "../domain/plan.ts";

/** The port through which the application reads and changes the hotel. */
export interface HotelGateway {
  snapshot(): Promise<HotelSnapshot>;
  /** Rejects with the server's message when the game refuses the action. */
  execute(action: Action): Promise<void>;
}
