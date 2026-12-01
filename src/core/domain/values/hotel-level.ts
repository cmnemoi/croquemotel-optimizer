import { Integer } from "./number-sets.ts";

/** @spec value.hotel-level */
export class HotelLevel {
  readonly level: number;

  private constructor(level: number) {
    this.level = level;
  }

  static of(level: number): HotelLevel {
    return new HotelLevel(Integer.from(1).require(level, "A hotel level"));
  }

  isAtMost(level: number): boolean {
    return this.level <= level;
  }
}
