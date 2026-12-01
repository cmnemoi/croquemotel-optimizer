/** @spec value.probability */
export class Probability {
  readonly chance: number;

  private constructor(chance: number) {
    this.chance = chance;
  }

  static of(chance: number): Probability {
    if (!(chance >= 0 && chance <= 1)) throw new RangeError(`A probability is from 0 to 1, not ${chance}`);
    return new Probability(chance);
  }
}
