import type { Hotel } from "../domain/hotel.ts";
import { deferredPlacementsOf, type Action } from "../domain/plan.ts";
import type { SearchOptions } from "../domain/search-options.ts";
import { messageOf } from "./failure-message.ts";
import type { HotelGateway } from "./hotel-gateway.ts";
import { proposePlan, type ProposedPlan } from "./propose-plan.ts";
import type { PlanSearcher } from "./search-plan.ts";

export type ApplyResult =
  | { kind: "applied" }
  | { kind: "outdated"; newPlan: ProposedPlan }
  | { kind: "refused"; done: readonly Action[]; refused: Action; reason: string };

/**
 * @spec apply.stale-check
 * @spec apply.sequential
 * @spec apply.stop-on-failure
 * @spec apply.deferred
 */
export async function applyPlan(
  gateway: HotelGateway,
  plan: ProposedPlan,
  searcher: PlanSearcher,
  options?: SearchOptions,
): Promise<ApplyResult> {
  if (hasChangedSince(plan, await gateway.snapshot())) {
    return { kind: "outdated", newPlan: await proposePlan(gateway, searcher, undefined, options) };
  }
  const done: Action[] = [];
  const deferred = deferredPlacementsOf(plan.basis, plan.actions);
  for (const action of plan.actions.filter(action => !deferred.has(action))) {
    try {
      await gateway.execute(action);
    } catch (refusal) {
      return { kind: "refused", done, refused: action, reason: messageOf(refusal) };
    }
    done.push(action);
  }
  return { kind: "applied" };
}

function hasChangedSince(plan: ProposedPlan, hotel: Hotel): boolean {
  return hotel.fingerprint() !== plan.basis.fingerprint();
}
