import { readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright-core";

export const USERSCRIPT = "dist/croquemotel-optimizer.user.js";

let launched: Promise<Browser> | null = null;

/** One Chrome per test process: the Chrome already installed, never a downloaded one. */
export function browser(): Promise<Browser> {
  launched ??= chromium.launch({ channel: "chrome", headless: true });
  return launched;
}

/**
 * A fresh page for the next scenario. The previous scenario's game page is
 * closed first: an open game keeps animating its canvas, which, without a
 * GPU on CI, costs a full CPU core per page.
 */
export async function freshPage(): Promise<Page> {
  const opened = await browser();
  await Promise.all(opened.contexts().flatMap(context => context.pages()).map(page => page.close()));
  return opened.newPage();
}

export async function closeBrowser(): Promise<void> {
  if (launched) await (await launched).close();
}

export function userscriptSource(): string {
  return readFileSync(USERSCRIPT, "utf8");
}
