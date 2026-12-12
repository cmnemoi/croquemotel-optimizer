/** Whether this share of a search's time, between 0 and 1, is spent. The domain is given this clock: it never reads one. */
export type SpentShare = (share: number) => boolean;

/**
 * The time a search may take, or the first part of it: each part of the
 * search gets its own, and so leaves time to the parts after it.
 *
 * @spec search.budget
 */
export class SearchTime {
  static readonly UNLIMITED = new SearchTime(() => false);
  static readonly SPENT = new SearchTime(() => true);

  readonly #hasSpent: SpentShare;
  readonly #share: number;

  constructor(hasSpent: SpentShare, share = 1) {
    this.#hasSpent = hasSpent;
    this.#share = share;
  }

  isOver(): boolean {
    return this.#hasSpent(this.#share);
  }

  /** The first part of this time: half of the first half is the first quarter. */
  first(share: number): SearchTime {
    return new SearchTime(this.#hasSpent, this.#share * share);
  }

  /**
   * The same end for every part of a search, however it shares its time:
   * for a search run in what another one left, too short to be shared again.
   */
  unshared(): SearchTime {
    return new SearchTime(() => this.isOver());
  }
}
