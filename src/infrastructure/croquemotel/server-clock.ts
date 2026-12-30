import { Duration } from "../../core/domain/values/duration.ts";
import { GameHour } from "../../core/domain/values/game-hour.ts";
import type { GameHotel } from "./game-format.ts";

/** Converts the server's dates to game hours with the server's own clock, never the browser's. */
export class ServerClock {
  readonly #gameTime: GameHotel["gameTime"];

  constructor(gameTime: GameHotel["gameTime"]) {
    this.#gameTime = gameTime;
  }

  now(): GameHour {
    return GameHour.of(this.#gameTime.totalHours);
  }

  at(isoDate: string): GameHour {
    const sinceServerRead = Duration.between(this.#gameTime.serverTime, Date.parse(isoDate));
    return this.now().plusHours(sinceServerRead.dividedBy(Duration.ofMilliseconds(this.#gameTime.hourMs)));
  }
}
