/** `move.cap`: the default ceiling on moves in one plan. */
export const DEFAULT_MOVE_CAP = 10;

export type ProofCounts = { dispositions: number; localEvaluations: number; cacheHits: number };

/**
 * `moveCap`: the most moves in one plan. `maxDispositions`: up to how many
 * dispositions the search tries them all; 0 leaves the tabu search alone.
 * `buys`: whether the plan may spend tokens at the Supermarket; no by default.
 */
export type SearchOptions = { onProofBest?: () => void; counts?: ProofCounts; moveCap: number; maxDispositions?: number; buys?: boolean };
