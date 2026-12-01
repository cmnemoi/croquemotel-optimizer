import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { ensureRemake, REMAKE_DIR } from "./remake.ts";

/** A game hour lasts a hundred real hours: the sandbox's clock stays at noon for the whole run. */
const GAME_HOUR_MS = 360_000_000;
const NOON_OF_DAY_5000 = 5000 * 24 + 12;
const SANDBOX_PORT = 3099;

/**
 * Runs the business scenarios against a real server of the remake.
 *
 * @spec ci.deep-cache
 */
ensureRemake();
const epochMs = Date.now() - NOON_OF_DAY_5000 * GAME_HOUR_MS;
process.env.GAME_EPOCH_MS = String(epochMs);
process.env.SESSION_KEY = randomBytes(32).toString("hex");

const { createSandbox } = await import(join(REMAKE_DIR, "tools", "game.mjs"));
const { databaseUrl } = await import(join(REMAKE_DIR, "tools", "postgres.mjs"));
const sandbox = await createSandbox({ port: SANDBOX_PORT, hourMs: GAME_HOUR_MS });

let status = 1;
try {
  const scenarios = spawnSync(
    process.execPath,
    ["--test", "--test-concurrency=1", ...process.argv.slice(2).concat(process.argv.length > 2 ? [] : ["test/scenarios/*.test.ts"])],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        DRIVER: "croquemotel",
        SANDBOX_URL: sandbox.url,
        SANDBOX_DATABASE_URL: databaseUrl(sandbox.database),
        GAME_HOUR_MS: String(GAME_HOUR_MS),
      },
    },
  );
  status = scenarios.status ?? 1;
} finally {
  await sandbox.stop();
}
process.exit(status);
