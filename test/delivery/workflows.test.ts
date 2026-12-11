import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

/** @spec ci.main */
test("CI checks types, runs the unit tests, then builds the userscript and runs the e2e tests on it, on every push to main and every pull request", () => {
  const ci = read(".github/workflows/ci.yml");

  assert.match(ci, /push:\s*\n\s*branches:\s*\[main\]/);
  assert.match(ci, /pull_request:/);
  const steps = ["npm ci", "npm run typecheck", "npm run test:unit", "npm run test:e2e"].map(step => ci.indexOf(`run: ${step}`));
  assert.ok(steps.every(position => position >= 0), "every step is there");
  assert.deepEqual(steps, [...steps].sort((first, second) => first - second), "unit tests fail fast, before the e2e ones");
  assert.match(JSON.parse(read("package.json")).scripts["test:e2e"], /^npm run build && /, "the e2e tests always run on a fresh build");
});

/** @spec cd.release */
test("release-please keeps a release pull request from the conventional commits on main", () => {
  const release = read(".github/workflows/release.yml");
  const config = JSON.parse(read("release-please-config.json"));

  assert.match(release, /push:\s*\n\s*branches:\s*\[main\]/);
  assert.match(release, /uses: googleapis\/release-please-action@v4/);
  assert.equal(config.packages["."]["release-type"], "node");
  assert.equal(config.packages["."]["changelog-path"], "CHANGELOG.md");
  assert.ok(JSON.parse(read(".release-please-manifest.json"))["."], "the manifest knows the current version");
});

/** @spec cd.userscript-asset */
test("a created release receives the userscript built at its version", () => {
  const release = read(".github/workflows/release.yml");

  assert.match(release, /if: \$\{\{ steps\.release\.outputs\.release_created \}\}/);
  assert.ok(release.includes("run: npm run build"));
  assert.ok(release.includes("gh release upload ${{ steps.release.outputs.tag_name }} dist/croquemotel-optimizer.user.js"));
});

/** @spec ci.deep-cache */
test("CI runs every driver, with the remake cached by the file that pins its commit", () => {
  const ci = read(".github/workflows/ci.yml");

  assert.match(read("tools/remake.ts"), /REMAKE_COMMIT = "[0-9a-f]{40}"/, "tools/remake.ts pins a commit");
  assert.ok(ci.includes('echo "REMAKE_DIR=$RUNNER_TEMP/croquemotel" >> "$GITHUB_ENV"'), "in a folder short enough for PostgreSQL's socket");
  assert.ok(ci.includes("${{ runner.temp }}/croquemotel\n"), "the remake is cached");
  assert.ok(ci.includes("!${{ runner.temp }}/croquemotel/parties"), "but not its database files");
  assert.ok(ci.includes("key: remake-${{ runner.os }}-${{ hashFiles('tools/remake.ts') }}"), "keyed by the file that pins the commit");
  assert.ok(ci.includes("run: npm run test:unit") && ci.includes("run: npm run test:e2e"), "both drivers run in CI");
  assert.ok(ci.includes("uses: actions/cache/save@v4") && ci.includes("if: always()"), "the remake is cached even when tests fail");
});

/** @spec ci.e2e-queue */
test("the e2e tests queue per branch behind the fast checks: one run at a time, never cancelled, the newest ready commit next", () => {
  const ci = read(".github/workflows/ci.yml");
  const e2eJob = ci.slice(ci.indexOf("\n  e2e:"));

  assert.ok(ci.indexOf("run: npm run test:unit") < ci.indexOf("\n  e2e:"), "the fast checks run in their own job, on every commit");
  assert.match(e2eJob, /\n    needs: fast\n/, "only a commit that passed the fast checks enters the queue");
  assert.match(e2eJob, /\n    concurrency:\n      group: e2e-\$\{\{ github\.ref \}\}\n      cancel-in-progress: false\n/, "one queue per branch, the running e2e goes to the end, the newest pending one replaces the older");
  assert.ok(e2eJob.includes("run: npm run test:e2e"));
  assert.doesNotMatch(ci.slice(0, ci.indexOf("\njobs:")), /concurrency:/, "no workflow-wide concurrency cancels the fast checks");
});
