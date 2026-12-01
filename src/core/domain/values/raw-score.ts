import { Integer } from "./number-sets.ts";
import { Satisfaction } from "./satisfaction.ts";

/** @spec value.raw-score */
export class RawScore {
  readonly value: number;

  private constructor(value: number) {
    this.value = value;
  }

  static of(value: number): RawScore {
    return new RawScore(Integer.any().require(value, "A raw score"));
  }

  plus(other: RawScore): RawScore {
    return new RawScore(this.value + other.value);
  }

  bounded(): Satisfaction {
    return Satisfaction.of(Math.min(Satisfaction.HIGHEST, Math.max(Satisfaction.LOWEST, this.value)));
  }
}
