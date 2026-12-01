import { Duration } from "../../core/domain/values/duration.ts";

const ONE_MILLISECOND = Duration.ofMilliseconds(1);
const ONE_SECOND = Duration.ofSeconds(1);

/** @spec panel.apply-label */
export function applyLabel(actionCount: number): string {
  return actionCount === 1 ? "Appliquer cette action" : `Appliquer ces ${actionCount} actions`;
}

/** @spec panel.search-time */
export function searchTimeLabel(searchTime: Duration): string {
  if (searchTime.isShorterThan(ONE_MILLISECOND)) return "calculé en moins d'1 ms";
  if (searchTime.isShorterThan(ONE_SECOND)) return `calculé en ${Math.round(searchTime.milliseconds)} ms`;
  return `calculé en ${searchTime.seconds.toFixed(1).replace(".", ",")} s`;
}
