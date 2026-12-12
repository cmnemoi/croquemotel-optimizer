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
