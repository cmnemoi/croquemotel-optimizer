import { test } from "node:test";
import assert from "node:assert/strict";
import { citedIds, specIds, traceabilityProblems, type Citation } from "../../tools/traceability.ts";

const NO_PROBLEM = { withoutTest: [], withoutCode: [], unknown: [], coveredButPending: [] };

function testCiting(...ids: string[]): Citation {
  return { kind: "test", ids };
}

function codeCiting(...ids: string[]): Citation {
  return { kind: "code", ids };
}

/** @spec trace.every-id-has-code-and-test */
test("spec ids are read from their {#id} anchors", () => {
  const spec = "- `{#satisfaction.base}` Base 3.\n- `{#gain.blob}` Blob.\nNo anchor {here}.";

  assert.deepEqual(specIds(spec), ["satisfaction.base", "gain.blob"]);
});

/** @spec trace.every-id-has-code-and-test */
test("several @spec citations on one line are all read", () => {
  const source = "/** @spec arch.core-is-isolated @spec arch.domain-does-not-know-application */";

  assert.deepEqual(citedIds(source), ["arch.core-is-isolated", "arch.domain-does-not-know-application"]);
});

/** @spec trace.no-unknown-id */
test("the word @spec in prose is not a citation", () => {
  assert.deepEqual(citedIds('test("several @spec citations on one line")'), []);
});

/** @spec trace.every-id-has-code-and-test */
test("an id cited by a test and by code has no problem", () => {
  const problems = traceabilityProblems({
    specIds: ["satisfaction.base"],
    citations: [testCiting("satisfaction.base"), codeCiting("satisfaction.base")],
    pendingIds: [],
  });

  assert.deepEqual(problems, NO_PROBLEM);
});

/** @spec trace.every-id-has-code-and-test */
test("an id cited only by a test lacks code", () => {
  const problems = traceabilityProblems({
    specIds: ["satisfaction.base"],
    citations: [testCiting("satisfaction.base")],
    pendingIds: [],
  });

  assert.deepEqual(problems, { ...NO_PROBLEM, withoutCode: ["satisfaction.base"] });
});

/** @spec trace.every-id-has-code-and-test */
test("an id cited only by code lacks a test", () => {
  const problems = traceabilityProblems({
    specIds: ["satisfaction.base"],
    citations: [codeCiting("satisfaction.base")],
    pendingIds: [],
  });

  assert.deepEqual(problems, { ...NO_PROBLEM, withoutTest: ["satisfaction.base"] });
});

/** @spec trace.no-unknown-id */
test("a misspelled citation is an unknown id", () => {
  const problems = traceabilityProblems({
    specIds: ["satisfaction.base"],
    citations: [testCiting("satisfaction.base", "satisfacton.base"), codeCiting("satisfaction.base")],
    pendingIds: [],
  });

  assert.deepEqual(problems, { ...NO_PROBLEM, unknown: ["satisfacton.base"] });
});

/** @spec trace.no-unknown-id */
test("a pending id that is not in the spec is an unknown id", () => {
  const problems = traceabilityProblems({ specIds: [], citations: [], pendingIds: ["gain.removed"] });

  assert.deepEqual(problems, { ...NO_PROBLEM, unknown: ["gain.removed"] });
});

/** @spec trace.pending-shrinks */
test("a pending id without test nor code has no problem", () => {
  const problems = traceabilityProblems({ specIds: ["gain.blob"], citations: [], pendingIds: ["gain.blob"] });

  assert.deepEqual(problems, NO_PROBLEM);
});

/** @spec trace.pending-shrinks */
test("a pending id with only a test is still pending", () => {
  const problems = traceabilityProblems({
    specIds: ["gain.blob"],
    citations: [testCiting("gain.blob")],
    pendingIds: ["gain.blob"],
  });

  assert.deepEqual(problems, NO_PROBLEM);
});

/** @spec trace.pending-shrinks */
test("a pending id with a test and code must leave the pending list", () => {
  const problems = traceabilityProblems({
    specIds: ["gain.blob"],
    citations: [testCiting("gain.blob"), codeCiting("gain.blob")],
    pendingIds: ["gain.blob"],
  });

  assert.deepEqual(problems, { ...NO_PROBLEM, coveredButPending: ["gain.blob"] });
});
