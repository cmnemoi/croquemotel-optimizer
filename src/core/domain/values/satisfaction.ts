import { Integer } from "./number-sets.ts";
/** @spec value.satisfaction */
export class Satisfaction {
  static readonly LOWEST = 0;
  static readonly HIGHEST = 10;
  static readonly #SCALE = Integer.between(Satisfaction.LOWEST, Satisfaction.HIGHEST);

  readonly value: number;

  private constructor(value: number) {
    this.value = value;
  }

  static of(value: number): Satisfaction {
    return new Satisfaction(Satisfaction.#SCALE.require(value, "A satisfaction"));
  }

  isHighest(): boolean {
    return this.value === Satisfaction.HIGHEST;
  }

  isLowest(): boolean {
    return this.value === Satisfaction.LOWEST;
  }
}
