import type { GameHour } from "./values/game-hour.ts";
import { Integer } from "./values/number-sets.ts";

/**
 * Where a guest stands in their stay: still waiting for a bedroom, or lodged
 * until a departure hour given by the server.
 */
export class Stay {
  readonly nightsBooked: number | null;
  readonly departure: GameHour | null;

  private constructor(nightsBooked: number | null, departure: GameHour | null) {
    this.nightsBooked = nightsBooked;
    this.departure = departure;
  }

  /** @spec snapshot.whole-counts */
  static waiting(nights: number): Stay {
    return new Stay(Integer.from(1).require(nights, "A number of booked nights"), null);
  }

  static lodgedUntil(departure: GameHour): Stay {
    return new Stay(null, departure);
  }

  /**
   * One payment per midnight before the departure, plus the departure itself.
   *
   * @spec stay.payments
   */
  paymentsLeftAt(now: GameHour): number {
    const midnightsBeforeDeparture = this.departure ? now.midnightsUntil(this.departure) : this.nightsBooked!;
    return midnightsBeforeDeparture + 1;
  }
}
