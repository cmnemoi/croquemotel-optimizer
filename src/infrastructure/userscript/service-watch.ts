import { messageOf } from "../../core/application/failure-message.ts";
import type { ServiceRound } from "../../core/application/serve-guests.ts";
import { Duration } from "../../core/domain/values/duration.ts";

const WAIT_AFTER_FAILURE = Duration.ofSeconds(600);

/** What the watch last did; instants in milliseconds, on the browser's clock. */
export type ServiceNews =
  | { kind: "off" }
  | { kind: "round"; round: ServiceRound; at: number; nextAt: number }
  | { kind: "failed"; reason: string; at: number; nextAt: number };

type WatchNeeds = {
  isOn(): boolean;
  serve(): Promise<ServiceRound>;
  /** The browser's clock, in milliseconds. */
  now(): number;
  report(news: ServiceNews): void;
};

/**
 * Answers the guests' requests when it is time, as long as the player allows
 * it. Meant to be ticked often: it compares the clock with the next check
 * rather than setting one long timer, which a sleeping computer would delay.
 *
 * @spec service.opt-in
 * @spec service.next-check
 * @spec service.failure
 */
export class ServiceWatch {
  readonly #needs: WatchNeeds;
  #nextAt = 0;
  #isServing = false;

  constructor(needs: WatchNeeds) {
    this.#needs = needs;
  }

  async tick(): Promise<void> {
    if (!this.#needs.isOn()) return this.#stop();
    if (this.#isServing || this.#needs.now() < this.#nextAt) return;
    this.#isServing = true;
    try {
      const round = await this.#needs.serve();
      this.#needs.report({ kind: "round", round, ...this.#comeBackAfter(round.waitBeforeNext) });
    } catch (failure) {
      this.#needs.report({ kind: "failed", reason: messageOf(failure), ...this.#comeBackAfter(WAIT_AFTER_FAILURE) });
    } finally {
      this.#isServing = false;
    }
  }

  #stop(): void {
    this.#nextAt = 0;
    this.#needs.report({ kind: "off" });
  }

  #comeBackAfter(wait: Duration): { at: number; nextAt: number } {
    const at = this.#needs.now();
    this.#nextAt = at + wait.milliseconds;
    return { at, nextAt: this.#nextAt };
  }
}
