import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { Duration } from "../../../src/core/domain/values/duration.ts";
import { REMAKE_DIR } from "../../../tools/remake.ts";

/** A game hour lasts a hundred real hours: a sandbox's clock stays at noon for a whole run. */
export const GAME_HOUR = Duration.ofSeconds(360_000);
const NOON_OF_DAY_5000 = 5000 * 24 + 12;
const FIRST_PORT = 3100;
const PORTS = 800;

export type Sandbox = { url: string; databaseUrl: string; gameHour: Duration; epochMs: number };

let started: Promise<Sandbox & { stop(): Promise<void> }> | null = null;

/**
 * One remake server per test process, on its own port and database, so that
 * test files can run in parallel. Started on first use, at noon of day 5000.
 */
export function sandbox(): Promise<Sandbox> {
  started ??= start();
  return started;
}

export async function stopSandbox(): Promise<void> {
  if (started) await (await started).stop();
}

async function start() {
  const epochMs = Date.now() - NOON_OF_DAY_5000 * GAME_HOUR.milliseconds;
  process.env.GAME_EPOCH_MS = String(epochMs);
  process.env.SESSION_KEY ??= randomBytes(32).toString("hex");
  const { createSandbox } = await import(join(REMAKE_DIR, "tools", "game.mjs"));
  const { databaseUrl } = await import(join(REMAKE_DIR, "tools", "postgres.mjs"));
  const server = await createSandbox({ port: FIRST_PORT + (process.pid % PORTS), hourMs: GAME_HOUR.milliseconds });
  return {
    url: server.url as string,
    databaseUrl: databaseUrl(server.database) as string,
    gameHour: GAME_HOUR,
    epochMs,
    stop: () => server.stop() as Promise<void>,
  };
}
