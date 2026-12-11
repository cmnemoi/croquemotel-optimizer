/** How long a search may run, shared between its parts so that each leaves time to the parts after it. */
export type TimeBudget = {
  /** True once this share of the budget, between 0 and 1, is spent. */
  hasSpent: (share: number) => boolean;
};
