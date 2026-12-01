import { Real } from "./number-sets.ts";
const HOURS_PER_DAY = 24;

/**
 * An instant of the game, in game hours as the server counts them.
 *
 * @spec value.game-hour
 */
export class GameHour {
  readonly hours: number;

  private constructor(hours: number) {
    this.hours = hours;
  }

  static of(hours: number): GameHour {
    return new GameHour(Real.finite().require(hours, "A game hour"));
  }

  midnightsUntil(later: GameHour): number {
    return later.#day() - this.#day();
  }

  isAfter(other: GameHour): boolean {
    return this.hours > other.hours;
  }

  plusHours(hours: number): GameHour {
    return GameHour.of(this.hours + hours);
  }

  #day(): number {
    return Math.floor(this.hours / HOURS_PER_DAY);
  }
}
