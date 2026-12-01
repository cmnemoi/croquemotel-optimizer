/**
 * A set of allowed numbers: every value object that holds a number declares
 * its set, and checks values against it in one place.
 */
export class NumberSet {
  readonly #wholeOnly: boolean;
  readonly #lowest: number | null;
  readonly #highest: number | null;

  private constructor(wholeOnly: boolean, lowest: number | null, highest: number | null) {
    this.#wholeOnly = wholeOnly;
    this.#lowest = lowest;
    this.#highest = highest;
  }

  static of(set: { wholeOnly: boolean; lowest: number | null; highest: number | null }): NumberSet {
    return new NumberSet(set.wholeOnly, set.lowest, set.highest);
  }

  contains(value: number): boolean {
    const wellFormed = this.#wholeOnly ? Number.isInteger(value) : Number.isFinite(value);
    const aboveLowest = this.#lowest === null || value >= this.#lowest;
    const belowHighest = this.#highest === null || value <= this.#highest;
    return wellFormed && aboveLowest && belowHighest;
  }

  /** Returns the value when it belongs to the set; otherwise says which quantity and which set. */
  require(value: number, quantity: string): number {
    if (!this.contains(value)) throw new RangeError(`${quantity} is ${this.#describe()}, not ${value}`);
    return value;
  }

  #describe(): string {
    const kind = this.#wholeOnly ? "an integer" : "a finite number";
    const from = this.#lowest === null ? "" : ` from ${this.#lowest}`;
    const to = this.#highest === null ? "" : ` to ${this.#highest}`;
    return `${kind}${from}${to}`;
  }
}

/** @spec value.integer */
export const Integer = {
  any: () => NumberSet.of({ wholeOnly: true, lowest: null, highest: null }),
  from: (lowest: number) => NumberSet.of({ wholeOnly: true, lowest, highest: null }),
  between: (lowest: number, highest: number) => NumberSet.of({ wholeOnly: true, lowest, highest }),
};

/** @spec value.real */
export const Real = {
  finite: () => NumberSet.of({ wholeOnly: false, lowest: null, highest: null }),
  between: (lowest: number, highest: number) => NumberSet.of({ wholeOnly: false, lowest, highest }),
};
