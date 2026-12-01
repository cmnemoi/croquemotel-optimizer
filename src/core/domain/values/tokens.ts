import { Money } from "./money.ts";

/** @spec value.tokens */
export class Tokens {
  readonly count: number;

  private constructor(count: number) {
    this.count = count;
  }

  static of(count: number): Tokens {
    if (!Number.isInteger(count) || count < 0) throw new RangeError(`Tokens are a whole count from 0, not ${count}`);
    return new Tokens(count);
  }

  valuedAt(moneyPerToken: Money): Money {
    return Money.of(this.count * moneyPerToken.amount);
  }
}
