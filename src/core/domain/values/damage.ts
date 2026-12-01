import { Integer } from "./number-sets.ts";
/** @spec value.damage */
export class Damage {
  static readonly NONE = 0;
  static readonly DESTROYED = 5;

  readonly points: number;

  private constructor(points: number) {
    this.points = points;
  }

  static of(points: number): Damage {
    return new Damage(Integer.between(Damage.NONE, Damage.DESTROYED).require(points, "Damage"));
  }

  /** @spec satisfaction.damages */
  static boundedFrom(points: number): Damage {
    return Damage.of(Math.min(Damage.DESTROYED, Math.max(Damage.NONE, Math.round(points))));
  }
}
