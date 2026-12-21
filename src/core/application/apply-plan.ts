import type { Hotel } from "../domain/hotel.ts";
import { AssignAction, deferredPlacementsOf, type Action } from "../domain/plan.ts";
import { messageOf } from "./failure-message.ts";
import type { HotelGateway } from "./hotel-gateway.ts";
import { proposePlan, type PlanSettings, type ProposedPlan } from "./propose-plan.ts";
import type { PlanSearcher } from "./search-plan.ts";

export type ApplyResult =
  /** The placements left for the end of their repair (`apply.after-repair`). */
  | { kind: "applied"; deferred: readonly AssignAction[] }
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
  settings?: PlanSettings,
  now?: () => number,
): Promise<ApplyResult> {
  if (hasChangedSince(plan, await gateway.snapshot())) {
    return { kind: "outdated", newPlan: await proposePlan(gateway, searcher, undefined, settings, now) };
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
  return { kind: "applied", deferred: [...deferred].filter(action => action instanceof AssignAction) };
}

/**
 * What the plan reads changed, as for the cache: the dates the game sends
 * convert with two readings of the server's clock, which may differ by a
 * millisecond from one read to the next.
 */
function hasChangedSince(plan: ProposedPlan, hotel: Hotel): boolean {
  return hotel.planningFingerprint() !== plan.basis.planningFingerprint();
}
