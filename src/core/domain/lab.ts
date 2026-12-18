import type { GameHour } from "./values/game-hour.ts";

/** `LAB_DURATION_HOURS`: after a sacrifice, the Institute takes nobody for two hours. */
export const LAB_SERVICE_HOURS = 2;

/**
 * An Institut du bonheur, where a guest is sacrificed for research.
 *
 * @spec snapshot.labs
 */
export class Lab {
  readonly id: string;
  readonly constructionEnd: GameHour | null;
  /** When the two hours that follow the last sacrifice end. */
  readonly serviceEnd: GameHour | null;

  constructor(state: { id: string; constructionEnd: GameHour | null; serviceEnd: GameHour | null }) {
    this.id = state.id;
    this.constructionEnd = state.constructionEnd;
    this.serviceEnd = state.serviceEnd;
  }

  /** Built, and not closed after a sacrifice: the server's `assignGuestToLabRoom` checks. */
  isFreeAt(now: GameHour): boolean {
    const isBuilding = this.constructionEnd !== null && this.constructionEnd.isAfter(now);
    const isServing = this.serviceEnd !== null && this.serviceEnd.isAfter(now);
    return !isBuilding && !isServing;
  }

  /** The same Institute, closed for two hours from now. */
  servingFrom(now: GameHour): Lab {
    return new Lab({ ...this, serviceEnd: now.plusHours(LAB_SERVICE_HOURS) });
  }
}
