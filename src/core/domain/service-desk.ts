import type { ServiceRequest } from "./service-request.ts";
import type { GameHour } from "./values/game-hour.ts";

/** Without anything to wait for, new guests may still have come: six times less than a request stays open. */
const LONGEST_WAIT_HOURS = 1;

/** A machine, and when it can serve: once built, and once its last wash is over. */
export type ServiceMachine = { service: string; freeFrom: GameHour };

/** The guests' requests and the machines that answer them, at one instant. */
export class ServiceDesk {
  readonly #now: GameHour;
  readonly #requests: readonly ServiceRequest[];
  readonly #machines: readonly ServiceMachine[];
  /** The Boule de cristal: the player knows when the next requests will open. */
  readonly #foreseesRequests: boolean;

  constructor(state: { now: GameHour; requests: readonly ServiceRequest[]; machines: readonly ServiceMachine[]; foreseesRequests: boolean }) {
    this.#now = state.now;
    this.#requests = state.requests;
    this.#machines = state.machines;
    this.#foreseesRequests = state.foreseesRequests;
  }

  /**
   * The requests to serve now, one per free machine.
   *
   * @spec service.machine
   * @spec service.most-urgent
   */
  toServe(): ServiceRequest[] {
    const freeMachines = this.#machines.filter(machine => !machine.freeFrom.isAfter(this.#now)).map(machine => machine.service);
    return this.#openRequests()
      .sort((one, other) => one.deadline.hours - other.deadline.hours)
      .filter(request => {
        const machine = freeMachines.indexOf(request.service);
        if (machine === -1) return false;
        freeMachines.splice(machine, 1);
        return true;
      });
  }

  /** @spec service.no-machine */
  openWithoutMachine(): number {
    return this.#openRequests().filter(request => this.#machinesFor(request).length === 0).length;
  }

  /**
   * An hour at most, less when something known can be served before. A
   * request that could be served right now was refused: it waits the hour.
   *
   * @spec service.next-check
   * @spec service.crystal-ball
   */
  hoursBeforeNextCheck(): number {
    const waits = this.#requests
      .filter(request => this.#foreseesRequests || request.isOpenAt(this.#now))
      .map(request => this.#hoursBeforeServing(request))
      .filter(hours => hours > 0);
    return Math.min(LONGEST_WAIT_HOURS, ...waits);
  }

  #openRequests(): ServiceRequest[] {
    return this.#requests.filter(request => request.isOpenAt(this.#now));
  }

  #machinesFor(request: ServiceRequest): ServiceMachine[] {
    return this.#machines.filter(machine => machine.service === request.service);
  }

  /** Infinite without a machine for this service. */
  #hoursBeforeServing(request: ServiceRequest): number {
    const firstFree = Math.min(...this.#machinesFor(request).map(machine => machine.freeFrom.hours));
    return Math.max(request.opensAt.hours, firstFree) - this.#now.hours;
  }
}
