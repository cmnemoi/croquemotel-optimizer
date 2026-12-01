import { Real } from "./number-sets.ts";
/** @spec value.probability */
export class Probability {
  readonly chance: number;

  private constructor(chance: number) {
    this.chance = chance;
  }

  static of(chance: number): Probability {
    return new Probability(Real.between(0, 1).require(chance, "A probability"));
  }
}
