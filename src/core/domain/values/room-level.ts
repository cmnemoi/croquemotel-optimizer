/** @spec value.room-level */
export class RoomLevel {
  readonly level: 1 | 2 | 3;

  private constructor(level: 1 | 2 | 3) {
    this.level = level;
  }

  static of(level: number): RoomLevel {
    if (level !== 1 && level !== 2 && level !== 3) throw new RangeError(`A room level is 1, 2 or 3, not ${level}`);
    return new RoomLevel(level);
  }
}
