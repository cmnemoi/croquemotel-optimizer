import type { ServiceRequest } from "../domain/service-request.ts";
import type { Duration } from "../domain/values/duration.ts";
import { messageOf } from "./failure-message.ts";
import type { ServiceGateway } from "./service-gateway.ts";

/** What one visit to the guests' requests did, and when to come back. */
export type ServiceRound = {
  served: number;
  /** Why the game refused the others. */
  refusals: readonly string[];
  /** Open requests that no machine of the hotel can answer. */
  withoutMachine: number;
  waitBeforeNext: Duration;
};

/**
 * Serves every request that can be. The hotel is then read again: the
 * machines just started decide when to come back.
 *
 * @spec service.refusal
 * @spec service.next-check
 */
export async function serveGuests(gateway: ServiceGateway): Promise<ServiceRound> {
  const before = await gateway.readDesk();
  const requests = before.desk.toServe();
  const refusals = await refusalsWhenServing(gateway, requests);
  const after = requests.length === 0 ? before : await gateway.readDesk();
  return {
    served: requests.length - refusals.length,
    refusals,
    withoutMachine: after.desk.openWithoutMachine(),
    waitBeforeNext: after.gameHour.times(after.desk.hoursBeforeNextCheck()),
  };
}

async function refusalsWhenServing(gateway: ServiceGateway, requests: readonly ServiceRequest[]): Promise<string[]> {
  const refusals: string[] = [];
  for (const request of requests) {
    try {
      await gateway.serve(request);
    } catch (refusal) {
      refusals.push(messageOf(refusal));
    }
  }
  return refusals;
}
