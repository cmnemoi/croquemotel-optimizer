import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

/** @spec ci.main */
test("CI checks types, runs the unit tests, then the property tests, then builds the userscript and runs the e2e tests on it, on every push to main and every pull request", () => {
  const ci = read(".github/workflows/ci.yml");

  assert.match(ci, /push:\s*\n\s*branches:\s*\[main\]/);
  assert.match(ci, /pull_request:/);
  const steps = ["npm ci", "npm run typecheck", "npm run test:unit", "npm run test:properties", "npm run test:e2e"].map(step => ci.indexOf(`run: ${step}`));
  assert.ok(steps.every(position => position >= 0), "every step is there");
  assert.deepEqual(steps, [...steps].sort((first, second) => first - second), "the fast tests fail first, the e2e ones last");
  assert.match(JSON.parse(read("package.json")).scripts["test:e2e"], /^npm run build && /, "the e2e tests always run on a fresh build");
});

/** @spec ci.fast-unit */
test("the unit tests leave out the property tests, which run on their own", () => {
  const scripts = JSON.parse(read("package.json")).scripts;

  assert.match(scripts["test:unit"], /"test\/!\(properties\)\/\*\*\/\*\.test\.ts"/);
  assert.match(scripts["test:properties"], /"test\/properties\/\*\*\/\*\.test\.ts"/);
  assert.match(scripts.test, /test:unit && npm run test:properties && npm run test:e2e/);
  assert.ok(JSON.parse(read("stryker.config.json")).tap.testFiles.includes("test/properties/**/*.test.ts"), "the mutants of the search are killed by the property tests");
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

/** @spec ci.coverage */
test("CI measures the coverage of src by the unit tests with Node's own runner and sends it to Codecov, without failing when the upload does", () => {
  const ci = read(".github/workflows/ci.yml");
  const coverage = JSON.parse(read("package.json")).scripts["test:coverage"];

  assert.match(coverage, /node --test .*--experimental-test-coverage/);
  assert.match(coverage, /--test-coverage-include="src\/\*\*"/);
  assert.match(coverage, /--test-reporter=lcov --test-reporter-destination=coverage\/lcov\.info/);
  assert.match(coverage, /"test\/!\(properties\)\/\*\*\/\*\.test\.ts"$/, "the unit tests only: the budget tests would not hold under measurement");
  assert.ok(ci.indexOf("run: npm run test:coverage") > ci.indexOf("run: npm run test:properties"), "after the tests that must fail first");
  assert.match(ci, /uses: codecov\/codecov-action@v5\s*\n\s*with:\s*\n\s*files: coverage\/lcov\.info\s*\n\s*use_oidc: true/);
  assert.match(ci, /id-token: write/, "Codecov trusts the workflow itself: no secret to keep");
  assert.doesNotMatch(ci, /fail_ci_if_error: true/);
  assert.ok(read(".gitignore").split("\n").includes("coverage/"));
});

/** @spec ci.badges */
test("the README shows the state of CI, of the release workflow and the coverage right under its title", () => {
  const [title, , badges] = read("README.md").split("\n");
  const repository = "https://github.com/cmnemoi/croquemotel-optimizer";

  assert.equal(title, "# CroqueMotel Optimizer");
  assert.ok(badges!.includes(`[![CI](${repository}/actions/workflows/ci.yml/badge.svg?branch=main)](${repository}/actions/workflows/ci.yml)`));
  assert.ok(badges!.includes(`[![Release](${repository}/actions/workflows/release.yml/badge.svg?branch=main)](${repository}/actions/workflows/release.yml)`));
  assert.ok(badges!.includes("[![Couverture](https://codecov.io/gh/cmnemoi/croquemotel-optimizer/graph/badge.svg)](https://codecov.io/gh/cmnemoi/croquemotel-optimizer)"));
});
