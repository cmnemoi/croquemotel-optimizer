export type DriverName = "unit" | "e2e";

const ALL_DRIVERS: readonly DriverName[] = ["unit", "e2e"];

/** Every driver by default; `DRIVERS=unit` (comma-separated) restricts a run. */
export function activeDrivers(): DriverName[] {
  const chosen = process.env.DRIVERS?.split(",").map(name => name.trim());
  if (!chosen) return [...ALL_DRIVERS];
  const unknown = chosen.filter(name => !ALL_DRIVERS.includes(name as DriverName));
  if (unknown.length > 0) throw new Error(`Unknown test drivers: ${unknown.join(", ")}`);
  return chosen as DriverName[];
}
