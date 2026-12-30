import type { ServiceDesk } from "../domain/service-desk.ts";
import type { ServiceRequest } from "../domain/service-request.ts";
import type { Duration } from "../domain/values/duration.ts";

/** The port through which the application answers the guests' requests. */
export interface ServiceGateway {
  /** The requests and the machines, and how long a game hour lasts. */
  readDesk(): Promise<{ desk: ServiceDesk; gameHour: Duration }>;
  /** Rejects with the server's message when the game refuses. */
  serve(request: ServiceRequest): Promise<void>;
}
