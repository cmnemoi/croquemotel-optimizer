import type { Hotel } from "../domain/hotel.ts";
import type { Action } from "../domain/plan.ts";

/** What the server itself says a lodged guest feels and pays, as shown in the game. */
export type ServerFigures = { guestId: string; satisfaction: number; gain: number };

/** The port through which the application reads and changes the hotel. */
export interface HotelGateway {
  snapshot(): Promise<Hotel>;
  /** The hotel and the server's own figures, from one single read. */
  snapshotWithServerFigures(): Promise<{ hotel: Hotel; figures: readonly ServerFigures[] }>;
  /** Rejects with the server's message when the game refuses the action. */
  execute(action: Action): Promise<void>;
}
