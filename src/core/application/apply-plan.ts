import { describeHotel } from "../domain/hotel.ts";
import type { Action } from "../domain/plan.ts";
import type { HotelGateway } from "./hotel-gateway.ts";
import { proposePlan, type ProposedPlan } from "./propose-plan.ts";

export type ApplyResult =
  | { kind: "applied" }
  | { kind: "outdated"; newPlan: ProposedPlan }
  | { kind: "refused"; done: readonly Action[]; refused: Action; reason: string };

/**
 * @spec apply.stale-check
 * @spec apply.sequential
 * @spec apply.stop-on-failure
 */
export async function applyPlan(
  gateway: HotelGateway,
  plan: ProposedPlan,
  search: { isOutOfTime: () => boolean },
): Promise<ApplyResult> {
  if (describeHotel(await gateway.snapshot()) !== describeHotel(plan.basis)) {
    return { kind: "outdated", newPlan: await proposePlan(gateway, search) };
  }
  const done: Action[] = [];
  for (const action of plan.actions) {
    try {
      await gateway.execute(action);
    } catch (refusal) {
      return { kind: "refused", done, refused: action, reason: refusal instanceof Error ? refusal.message : String(refusal) };
    }
    done.push(action);
  }
  return { kind: "applied" };
}
