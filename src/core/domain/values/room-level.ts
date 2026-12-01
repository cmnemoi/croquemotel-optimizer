import { Integer } from "./number-sets.ts";
/** @spec value.room-level */
export class RoomLevel {
  readonly level: 1 | 2 | 3;

  private constructor(level: 1 | 2 | 3) {
    this.level = level;
  }

  static of(level: number): RoomLevel {
    return new RoomLevel(Integer.between(1, 3).require(level, "A room level") as 1 | 2 | 3);
  }
}
