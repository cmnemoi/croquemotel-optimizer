import { DEFAULT_MOVE_CAP } from "../../core/domain/search.ts";
import { Duration } from "../../core/domain/values/duration.ts";

const BUDGET_KEY = "cmo.searchBudget";
const MOVE_CAP_KEY = "cmo.moveCap";
const DEFAULT_BUDGET_SECONDS = 2;
/** Below this, the search would barely start; above, the player would wait for nothing. */
const SHORTEST_BUDGET_SECONDS = 0.5;
const LONGEST_BUDGET_SECONDS = 60;

/**
 * How long the search may run and how many guests a plan may move, kept
 * between visits.
 *
 * @spec panel.settings
 */
export class SearchSettings {
  readonly #storage: Pick<Storage, "getItem" | "setItem">;

  constructor(storage: Pick<Storage, "getItem" | "setItem">) {
    this.#storage = storage;
  }

  /** In seconds: the default budget when nothing valid was saved. */
  budgetSeconds(): number {
    const saved = this.#saved(BUDGET_KEY);
    return isValidBudget(saved) ? saved : DEFAULT_BUDGET_SECONDS;
  }

  budget(): Duration {
    return Duration.ofSeconds(this.budgetSeconds());
  }

  /** Keeps the budget if it is one; returns whether it was kept. */
  saveBudget(seconds: number): boolean {
    return this.#save(BUDGET_KEY, seconds, isValidBudget(seconds));
  }

  /** The default cap when nothing valid was saved. */
  moveCap(): number {
    const saved = this.#saved(MOVE_CAP_KEY);
    return isValidMoveCap(saved) ? saved : DEFAULT_MOVE_CAP;
  }

  /** Keeps the cap if it is one; returns whether it was kept. */
  saveMoveCap(moves: number): boolean {
    return this.#save(MOVE_CAP_KEY, moves, isValidMoveCap(moves));
  }

  #saved(key: string): number {
    return Number(this.#storage.getItem(key) ?? Number.NaN);
  }

  #save(key: string, value: number, isValid: boolean): boolean {
    if (isValid) this.#storage.setItem(key, String(value));
    return isValid;
  }
}

function isValidBudget(seconds: number): boolean {
  return Number.isFinite(seconds) && seconds >= SHORTEST_BUDGET_SECONDS && seconds <= LONGEST_BUDGET_SECONDS;
}

function isValidMoveCap(moves: number): boolean {
  return Number.isInteger(moves) && moves >= 0;
}
