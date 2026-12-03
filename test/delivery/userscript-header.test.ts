import { test } from "node:test";
import assert from "node:assert/strict";
import { userscriptHeader } from "../../tools/userscript-header.ts";

const header = userscriptHeader({ version: "1.2.3", repository: "cmnemoi/croquemotel-optimizer" });
const LATEST = "https://github.com/cmnemoi/croquemotel-optimizer/releases/latest/download/croquemotel-optimizer.user.js";

/** @spec cd.auto-update */
test("the userscript header carries the release version and the licence", () => {
  assert.match(header, /^\/\/ @version\s+1\.2\.3$/m);
  assert.match(header, /^\/\/ @license\s+Apache-2\.0$/m);
});

/** @spec cd.auto-update */
test("Tampermonkey looks for updates in the latest GitHub release", () => {
  assert.match(header, new RegExp(`^// @updateURL\\s+${LATEST.replaceAll(".", "\\.")}$`, "m"));
  assert.match(header, new RegExp(`^// @downloadURL\\s+${LATEST.replaceAll(".", "\\.")}$`, "m"));
});

/** @spec cd.auto-update */
test("the userscript runs on the whole site, which reaches /game without loading a page, with no special permission", () => {
  assert.match(header, /^\/\/ @match\s+https:\/\/croquemotel\.eternaltwin\.org\/\*$/m);
  assert.match(header, /^\/\/ @grant\s+none$/m);
  assert.match(header, /^\/\/ ==UserScript==$/m);
  assert.match(header, /^\/\/ ==\/UserScript==$/m);
});
