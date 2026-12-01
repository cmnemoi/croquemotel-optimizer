/** @spec value.satisfaction */
export class Satisfaction {
  static readonly LOWEST = 0;
  static readonly HIGHEST = 10;

  readonly value: number;

  private constructor(value: number) {
    this.value = value;
  }

  static of(value: number): Satisfaction {
    if (!Number.isInteger(value) || value < Satisfaction.LOWEST || value > Satisfaction.HIGHEST) {
      throw new RangeError(`A satisfaction is an integer from 0 to 10, not ${value}`);
    }
    return new Satisfaction(value);
  }
}
