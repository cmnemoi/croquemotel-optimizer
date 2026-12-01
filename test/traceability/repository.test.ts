import { test } from "node:test";
import assert from "node:assert/strict";
import { readRepositoryTraceability } from "../../tools/repository-traceability.ts";
import { traceabilityProblems } from "../../tools/traceability.ts";

/**
 * @spec trace.every-id-has-code-and-test
 * @spec trace.no-unknown-id
 * @spec trace.pending-shrinks
 */
test("every rule of the spec is tested and implemented, or explicitly pending", () => {
  const problems = traceabilityProblems(readRepositoryTraceability());

  assert.deepEqual(problems, { withoutTest: [], withoutCode: [], unknown: [], coveredButPending: [] });
});
