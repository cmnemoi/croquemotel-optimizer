import { GameHour } from "./values/game-hour.ts";
import { Integer } from "./values/number-sets.ts";

const HOURS_PER_DAY = 24;
const CHECKOUT_HOUR = 10;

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
   * When the guest leaves: the server's date for a lodged guest, at 10 am
   * after the booked nights for one placed now.
   *
   * @spec stay.payments
   */
  departureFrom(now: GameHour): GameHour {
    if (this.departure) return this.departure;
    const today = Math.floor(now.hours / HOURS_PER_DAY);
    return GameHour.of((today + this.nightsBooked!) * HOURS_PER_DAY + CHECKOUT_HOUR);
  }

  /**
   * The server's `CantMoveOnLastDay`: on the game day of their departure, a
   * lodged guest stays where they are.
   *
   * @spec move.not-last-day
   */
  isLastDayAt(now: GameHour): boolean {
    return this.departure !== null && now.midnightsUntil(this.departure) === 0;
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
