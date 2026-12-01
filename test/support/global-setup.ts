import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { ensureRemake, REMAKE_DIR } from "../../tools/remake.ts";
import { activeDrivers } from "../dsl/drivers.ts";

/**
 * Runs once before the test processes: prepares what the e2e driver
 * shares (the remake, its PostgreSQL cluster, the template database), so that
 * parallel test files never race to create it.
 *
 * @spec ci.deep-cache
 */
export async function globalSetup(): Promise<void> {
  const drivers = activeDrivers();
  if (drivers.includes("e2e")) execFileSync(process.execPath, ["tools/build-userscript.ts"], { stdio: "inherit" });
  if (!drivers.includes("e2e")) return;
  ensureRemake();
  const { ensureCluster, snapshotTemplate } = await import(join(REMAKE_DIR, "tools", "postgres.mjs"));
  const { TEST_BASE } = await import(join(REMAKE_DIR, "tools", "game.mjs"));
  await ensureCluster();
  await snapshotTemplate(TEST_BASE);
}
