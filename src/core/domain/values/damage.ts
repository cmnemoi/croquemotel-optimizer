/** @spec value.damage */
export class Damage {
  static readonly NONE = 0;
  static readonly DESTROYED = 5;

  readonly points: number;

  private constructor(points: number) {
    this.points = points;
  }

  static of(points: number): Damage {
    if (!Number.isInteger(points) || points < Damage.NONE || points > Damage.DESTROYED) {
      throw new RangeError(`Damage is an integer from 0 to 5, not ${points}`);
    }
    return new Damage(points);
  }

  /** @spec satisfaction.damages */
  static boundedFrom(points: number): Damage {
    return Damage.of(Math.min(Damage.DESTROYED, Math.max(Damage.NONE, Math.round(points))));
  }
}
