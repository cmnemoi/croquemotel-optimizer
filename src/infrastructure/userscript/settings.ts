import { ItemValuation } from "../../core/domain/item.ts";
import { DEFAULT_MOVE_CAP } from "../../core/domain/search-options.ts";
import { Duration } from "../../core/domain/values/duration.ts";
import { Money } from "../../core/domain/values/money.ts";

type KeptBetweenVisits = Pick<Storage, "getItem" | "setItem">;

const TOKEN_RATE_KEY = "cmo.tokenRate";
const BUDGET_KEY = "cmo.searchBudget";
const MOVE_CAP_KEY = "cmo.moveCap";
const BUYS_KEY = "cmo.buys";
const ROOM_SERVICE_KEY = "cmo.roomService";
const DEFAULT_BUDGET_SECONDS = 2;
/** Below this, the search would barely start; above, the player would wait for nothing. */
const SHORTEST_BUDGET_SECONDS = 0.5;
const LONGEST_BUDGET_SECONDS = 60;

/** A number the player sets, kept between visits. */
export class NumberSetting {
  readonly #storage: KeptBetweenVisits;
  readonly #key: string;
  readonly #fallback: number;
  readonly #isValid: (value: number) => boolean;

  constructor(setting: { storage: KeptBetweenVisits; key: string; fallback: number; isValid: (value: number) => boolean }) {
    this.#storage = setting.storage;
    this.#key = setting.key;
    this.#fallback = setting.fallback;
    this.#isValid = setting.isValid;
  }

  /** The default when nothing valid was saved. */
  value(): number {
    const saved = Number(this.#storage.getItem(this.#key) ?? Number.NaN);
    return this.#isValid(saved) ? saved : this.#fallback;
  }

  /** Keeps the value if it is a valid one; returns whether it was kept. */
  save(value: number): boolean {
    const isValid = this.#isValid(value);
    if (isValid) this.#storage.setItem(this.#key, String(value));
    return isValid;
  }
}

/** A choice the player ticks, kept between visits; unticked until then. */
export class SwitchSetting {
  readonly #storage: KeptBetweenVisits;
  readonly #key: string;

  constructor(setting: { storage: KeptBetweenVisits; key: string }) {
    this.#storage = setting.storage;
    this.#key = setting.key;
  }

  value(): boolean {
    return this.#storage.getItem(this.#key) === "true";
  }

  save(value: boolean): void {
    this.#storage.setItem(this.#key, String(value));
  }
}

/**
 * What the player sets on the panel: what a token is worth, how long the
 * search may run, how many guests a plan may move, whether it may buy, and
 * whether the tool answers the guests' requests by itself.
 *
 * @spec panel.buys
 * @spec service.opt-in
 * @spec panel.settings
 * @spec panel.token-rate
 */
export class Settings {
  /** C€ per token. */
  readonly tokenRate: NumberSetting;
  readonly searchBudgetSeconds: NumberSetting;
  /** The most guests a plan may move. */
  readonly moveCap: NumberSetting;
  /** Whether the plan may buy from the Supermarket. */
  readonly buys: SwitchSetting;
  /** Whether the tool answers the guests' requests by itself. */
  readonly roomService: SwitchSetting;

  constructor(storage: KeptBetweenVisits) {
    this.tokenRate = new NumberSetting({ storage, key: TOKEN_RATE_KEY, fallback: ItemValuation.DEFAULT.moneyPerToken.amount, isValid: isValidRate });
    this.searchBudgetSeconds = new NumberSetting({ storage, key: BUDGET_KEY, fallback: DEFAULT_BUDGET_SECONDS, isValid: isValidBudget });
    this.moveCap = new NumberSetting({ storage, key: MOVE_CAP_KEY, fallback: DEFAULT_MOVE_CAP, isValid: isValidMoveCap });
    this.buys = new SwitchSetting({ storage, key: BUYS_KEY });
    this.roomService = new SwitchSetting({ storage, key: ROOM_SERVICE_KEY });
  }

  valuation(): ItemValuation {
    return ItemValuation.atRate(Money.of(this.tokenRate.value()));
  }

  searchBudget(): Duration {
    return Duration.ofSeconds(this.searchBudgetSeconds.value());
  }
}

function isValidRate(rate: number): boolean {
  return Number.isFinite(rate) && rate >= 0;
}

function isValidBudget(seconds: number): boolean {
  return Number.isFinite(seconds) && seconds >= SHORTEST_BUDGET_SECONDS && seconds <= LONGEST_BUDGET_SECONDS;
}

function isValidMoveCap(moves: number): boolean {
  return Number.isInteger(moves) && moves >= 0;
}
