import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

/** @spec ci.main */
test("CI checks types, runs the tests and builds the userscript on every push to main and every pull request", () => {
  const ci = read(".github/workflows/ci.yml");

  assert.match(ci, /push:\s*\n\s*branches:\s*\[main\]/);
  assert.match(ci, /pull_request:/);
  for (const step of ["npm ci", "npm run typecheck", "npm test", "npm run build"]) assert.ok(ci.includes(`run: ${step}`), step);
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
