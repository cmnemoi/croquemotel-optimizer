/** Where an id is cited: a test proves the rule, code implements it. */
export type Citation = { kind: "test" | "code"; ids: string[] };

export type TraceabilityProblems = {
  withoutTest: string[];
  withoutCode: string[];
  unknown: string[];
  coveredButPending: string[];
};

const SPEC_ANCHOR = /\{#([a-z0-9.-]+)\}/g;
const SPEC_CITATION = /@spec\s+([a-z0-9-]+\.[a-z0-9.-]+)/g;

/** @spec trace.every-id-has-code-and-test */
export function specIds(specText: string): string[] {
  return [...specText.matchAll(SPEC_ANCHOR)].map(match => match[1]!);
}

/** @spec trace.every-id-has-code-and-test */
export function citedIds(sourceText: string): string[] {
  return [...sourceText.matchAll(SPEC_CITATION)].map(match => match[1]!);
}

/**
 * @spec trace.every-id-has-code-and-test
 * @spec trace.no-unknown-id
 * @spec trace.pending-shrinks
 */
export function traceabilityProblems(repository: {
  specIds: string[];
  citations: Citation[];
  pendingIds: string[];
}): TraceabilityProblems {
  const known = new Set(repository.specIds);
  const pending = new Set(repository.pendingIds);
  const testedIds = idsCitedBy(repository.citations, "test");
  const implementedIds = idsCitedBy(repository.citations, "code");
  const isCovered = (id: string) => testedIds.has(id) && implementedIds.has(id);
  const awaitedIds = repository.specIds.filter(id => !pending.has(id));
  const allCitedIds = [...repository.citations.flatMap(citation => citation.ids), ...repository.pendingIds];

  return {
    withoutTest: awaitedIds.filter(id => !testedIds.has(id)),
    withoutCode: awaitedIds.filter(id => !implementedIds.has(id)),
    unknown: [...new Set(allCitedIds.filter(id => !known.has(id)))],
    coveredButPending: repository.pendingIds.filter(id => known.has(id) && isCovered(id)),
  };
}

function idsCitedBy(citations: Citation[], kind: Citation["kind"]): Set<string> {
  return new Set(citations.filter(citation => citation.kind === kind).flatMap(citation => citation.ids));
}
