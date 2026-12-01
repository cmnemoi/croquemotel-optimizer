import { Real } from "./number-sets.ts";
/** Amounts closer than this only differ by float rounding. */
const SAME_AMOUNT_TOLERANCE = 1e-6;

/** @spec value.money */
export class Money {
  static readonly ZERO = new Money(0);

  readonly amount: number;

  private constructor(amount: number) {
    this.amount = amount;
  }

  static of(amount: number): Money {
    return new Money(Real.finite().require(amount, "An amount of money"));
  }

  static sum(amounts: readonly Money[]): Money {
    return amounts.reduce((total, amount) => total.plus(amount), Money.ZERO);
  }

  plus(other: Money): Money {
    return Money.of(this.amount + other.amount);
  }

  minus(other: Money): Money {
    return Money.of(this.amount - other.amount);
  }

  times(count: number): Money {
    return Money.of(this.amount * count);
  }

  isSameAs(other: Money): boolean {
    return Math.abs(this.amount - other.amount) <= SAME_AMOUNT_TOLERANCE;
  }

  isGreaterThan(other: Money): boolean {
    return !this.isSameAs(other) && this.amount > other.amount;
  }
}
