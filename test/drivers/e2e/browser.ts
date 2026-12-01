import { readFileSync } from "node:fs";
import { chromium, type Browser } from "playwright-core";

export const USERSCRIPT = "dist/croquemotel-optimizer.user.js";

let launched: Promise<Browser> | null = null;

/** One Chrome per test process: the Chrome already installed, never a downloaded one. */
export function browser(): Promise<Browser> {
  launched ??= chromium.launch({ channel: "chrome", headless: true });
  return launched;
}

export async function closeBrowser(): Promise<void> {
  if (launched) await (await launched).close();
}

export function userscriptSource(): string {
  return readFileSync(USERSCRIPT, "utf8");
}
