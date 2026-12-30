import { Real } from "./number-sets.ts";

const MILLISECONDS_PER_SECOND = 1000;

/**
 * A gap of real time. Negative when it points to an instant already past.
 *
 * @spec value.duration
 */
export class Duration {
  readonly milliseconds: number;

  private constructor(milliseconds: number) {
    this.milliseconds = milliseconds;
  }

  static ofMilliseconds(milliseconds: number): Duration {
    return new Duration(Real.finite().require(milliseconds, "A duration in milliseconds"));
  }

  static ofSeconds(seconds: number): Duration {
    return Duration.ofMilliseconds(Real.finite().require(seconds, "A duration in seconds") * MILLISECONDS_PER_SECOND);
  }

  /** The gap from one instant to another, both read from the same clock in milliseconds. */
  static between(earlierInstantMs: number, laterInstantMs: number): Duration {
    return Duration.ofMilliseconds(laterInstantMs - earlierInstantMs);
  }

  get seconds(): number {
    return this.milliseconds / MILLISECONDS_PER_SECOND;
  }

  isShorterThan(other: Duration): boolean {
    return this.milliseconds < other.milliseconds;
  }

  times(factor: number): Duration {
    return Duration.ofMilliseconds(this.milliseconds * factor);
  }

  dividedBy(other: Duration): number {
    return this.milliseconds / other.milliseconds;
  }
}
