import { ItemValuation } from "../../core/domain/item.ts";
import { Money } from "../../core/domain/values/money.ts";

const KEY = "cmo.tokenRate";

/**
 * What a token is worth to the player, kept between visits.
 *
 * @spec panel.token-rate
 */
export class TokenRateSetting {
  readonly #storage: Pick<Storage, "getItem" | "setItem">;

  constructor(storage: Pick<Storage, "getItem" | "setItem">) {
    this.#storage = storage;
  }

  /** C€ per token: the default rate when nothing valid was saved. */
  rate(): number {
    const saved = Number(this.#storage.getItem(KEY) ?? Number.NaN);
    return isValidRate(saved) ? saved : ItemValuation.DEFAULT.moneyPerToken.amount;
  }

  /** Keeps the rate if it is one; returns whether it was kept. */
  save(rate: number): boolean {
    if (!isValidRate(rate)) return false;
    this.#storage.setItem(KEY, String(rate));
    return true;
  }

  valuation(): ItemValuation {
    return ItemValuation.atRate(Money.of(this.rate()));
  }
}

function isValidRate(rate: number): boolean {
  return Number.isFinite(rate) && rate >= 0;
}
