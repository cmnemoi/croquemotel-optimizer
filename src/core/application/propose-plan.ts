import type { HotelSnapshot } from "../domain/hotel.ts";
import { outcomeOf } from "../domain/objective.ts";
import type { Action } from "../domain/plan.ts";
import { searchBestPlan } from "../domain/search.ts";
import type { Money } from "../domain/values/money.ts";
import type { Satisfaction } from "../domain/values/satisfaction.ts";
import type { HotelGateway } from "./hotel-gateway.ts";

export type ProposedPlan = {
  /** The hotel the plan was computed on. */
  basis: HotelSnapshot;
  actions: readonly Action[];
  guaranteedOptimal: boolean;
  valueBefore: Money;
  valueAfter: Money;
  predictedSatisfactions: ReadonlyMap<string, Satisfaction>;
};

export async function proposePlan(gateway: HotelGateway, search: { isOutOfTime: () => boolean }): Promise<ProposedPlan> {
  const hotel = await gateway.snapshot();
  const { best, guaranteedOptimal } = searchBestPlan(hotel, search.isOutOfTime);
  return {
    basis: hotel,
    actions: best.actions,
    guaranteedOptimal,
    valueBefore: outcomeOf(hotel, []).value,
    valueAfter: best.value,
    predictedSatisfactions: best.satisfactions,
  };
}
