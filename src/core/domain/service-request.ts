import type { GameHour } from "./values/game-hour.ts";

/** `SERVICE_VISIBILITY_HOURS`: the game shows a request, and accepts an answer, this long before its deadline. */
const OPEN_HOURS = 6;

/** What a lodged guest asks for: a machine of one service, within a window of six hours. */
export class ServiceRequest {
  readonly bedroomId: string;
  readonly service: string;
  readonly deadline: GameHour;

  constructor(state: { bedroomId: string; service: string; deadline: GameHour }) {
    this.bedroomId = state.bedroomId;
    this.service = state.service;
    this.deadline = state.deadline;
  }

  get opensAt(): GameHour {
    return this.deadline.plusHours(-OPEN_HOURS);
  }

  /** @spec service.window */
  isOpenAt(now: GameHour): boolean {
    return !this.opensAt.isAfter(now) && this.deadline.isAfter(now);
  }
}
