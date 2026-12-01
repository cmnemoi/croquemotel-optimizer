import { globSync, readFileSync } from "node:fs";
import { citedIds, specIds, type Citation } from "./traceability.ts";

const SPEC = "docs/specs/placement.md";
const PENDING_IDS = "test/traceability/pending-ids.txt";
const SOURCES = ["src/**/*.ts", "tools/**/*.ts", "test/**/*.ts", "*.ts", ".github/**/*.yml"];
const NOT_SOURCES = ["node_modules/**", ".cache/**", "dist/**", "test/fixtures/**"];

/** @spec trace.every-id-has-code-and-test @spec trace.pending-shrinks */
export function readRepositoryTraceability(): { specIds: string[]; citations: Citation[]; pendingIds: string[] } {
  const citations = globSync(SOURCES, { exclude: NOT_SOURCES }).map(path => ({
    kind: path.startsWith("test/") ? ("test" as const) : ("code" as const),
    ids: citedIds(readFileSync(path, "utf8")),
  }));
  return {
    specIds: specIds(readFileSync(SPEC, "utf8")),
    citations,
    pendingIds: readFileSync(PENDING_IDS, "utf8").split("\n").map(line => line.trim()).filter(Boolean),
  };
}
