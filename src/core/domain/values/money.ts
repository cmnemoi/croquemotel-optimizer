/** @spec value.money */
export class Money {
  readonly amount: number;

  private constructor(amount: number) {
    this.amount = amount;
  }

  static of(amount: number): Money {
    if (!Number.isFinite(amount)) throw new RangeError(`An amount of money is a finite number, not ${amount}`);
    return new Money(amount);
  }
}
