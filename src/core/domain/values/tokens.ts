import { Integer } from "./number-sets.ts";
import { Money } from "./money.ts";

/** @spec value.tokens */
export class Tokens {
  readonly count: number;

  private constructor(count: number) {
    this.count = count;
  }

  static of(count: number): Tokens {
    return new Tokens(Integer.from(0).require(count, "A count of tokens"));
  }

  valuedAt(moneyPerToken: Money): Money {
    return Money.of(this.count * moneyPerToken.amount);
  }
}
