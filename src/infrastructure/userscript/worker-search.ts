import { searchPlan } from "../../core/application/search-plan.ts";
import { valuedAt } from "../../core/application/valued-gateway.ts";
import { ItemValuation } from "../../core/domain/item.ts";
import { Duration } from "../../core/domain/values/duration.ts";
import { Money } from "../../core/domain/values/money.ts";
import { CroquemotelGateway } from "../croquemotel/croquemotel-gateway.ts";
import { messageOf } from "../../core/application/failure-message.ts";
import { encodeFoundPlan, type FoundPlanData } from "./plan-codec.ts";
import { replayedHttp, type GameAnswers } from "./recording-http.ts";
import { searchTimeWithin } from "./search-budget.ts";

/** What the page sends the worker: the game's answers to rebuild the hotel, and how to search it. */
export type SearchRequest = {
  id: number;
  answers: GameAnswers;
  /** The hotel the page read, so that the worker searches that one and no other. */
  fingerprint: string;
  tokenRate: number;
  budgetMilliseconds: number;
  moveCap: number;
  /** Whether the plan may buy from the Supermarket. */
  buys: boolean;
};

export type SearchReply = { id: number; found: FoundPlanData } | { id: number; preview: FoundPlanData } | { id: number; failure: string };

/**
 * Rebuilds the hotel from the game's answers, as the page did, and searches
 * it within the budget.
 *
 * @spec search.in-worker
 */
export async function answer(request: SearchRequest, send?: (reply: SearchReply) => void): Promise<SearchReply> {
  try {
    const game = new CroquemotelGateway(replayedHttp(request.answers));
    const hotel = await valuedAt(game, ItemValuation.atRate(Money.of(request.tokenRate))).snapshot();
    if (hotel.fingerprint() !== request.fingerprint) return { id: request.id, failure: "The game's answers are not those of the hotel read" };
    const budget = searchTimeWithin(Duration.ofMilliseconds(request.budgetMilliseconds));
    const plan = searchPlan(hotel, budget, { moveCap: request.moveCap, buys: request.buys }, () => performance.now(), preview => {
      send?.({ id: request.id, preview: encodeFoundPlan(preview) });
    });
    return { id: request.id, found: encodeFoundPlan(plan) };
  } catch (failure) {
    return { id: request.id, failure: messageOf(failure) };
  }
}
