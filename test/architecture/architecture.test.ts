import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cruise } from "dependency-cruiser";
import { architectureRules } from "../../architecture.config.ts";

const FIXTURES = "test/fixtures/architecture";

async function brokenRules(directory: string): Promise<string[]> {
  const result = await cruise([directory], { validate: true, ruleSet: architectureRules });
  if (typeof result.output === "string") throw new Error("dependency-cruiser returned text instead of a report");
  return result.output.summary.violations.map(violation => violation.rule.name);
}

async function compilationErrors(project: string): Promise<string> {
  try {
    await promisify(execFile)("npx", ["tsc", "--noEmit", "-p", project]);
    return "";
  } catch (failure) {
    return String((failure as { stdout?: string }).stdout ?? failure);
  }
}

/** @spec arch.core-is-isolated @spec arch.domain-does-not-know-application */
test("the product respects every architecture rule", async () => {
  assert.deepEqual(await brokenRules("src"), []);
});

/** @spec arch.core-is-isolated */
test("the core is rejected when it imports the infrastructure", async () => {
  assert.deepEqual(await brokenRules(`${FIXTURES}/infrastructure-import`), ["core-is-isolated-from-infrastructure"]);
});

/** @spec arch.core-is-isolated */
test("the core is rejected when it imports a package", async () => {
  assert.deepEqual(await brokenRules(`${FIXTURES}/package-import`), ["core-is-isolated-from-packages"]);
});

/** @spec arch.core-is-isolated */
test("the core compiles without browser APIs", { todo: "the core has no file before batch 2" }, async () => {
  assert.equal(await compilationErrors("tsconfig.core.json"), "");
});

/** @spec arch.core-is-isolated */
test("the core is rejected when it uses a browser API", async () => {
  assert.match(await compilationErrors(`${FIXTURES}/browser-global/tsconfig.json`), /Cannot find name 'window'/);
});

/** @spec arch.domain-does-not-know-application */
test("the domain is rejected when it imports the application layer", async () => {
  assert.deepEqual(await brokenRules(`${FIXTURES}/application-import`), ["domain-does-not-know-application"]);
});
