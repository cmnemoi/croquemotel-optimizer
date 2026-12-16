import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { userscriptHeader } from "./userscript-header.ts";

const REPOSITORY = "cmnemoi/croquemotel-optimizer";
const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

/** The search worker, bundled on its own and inlined in the userscript: a userscript is a single file. */
const worker = await build({
  entryPoints: ["src/infrastructure/userscript/search-worker.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  write: false,
});

await build({
  entryPoints: ["src/infrastructure/userscript/main.ts"],
  define: { SCRIPT_VERSION: JSON.stringify(version), SEARCH_WORKER_SOURCE: JSON.stringify(worker.outputFiles[0]!.text) },
  bundle: true,
  format: "iife",
  target: "es2022",
  banner: { js: userscriptHeader({ version, repository: REPOSITORY }) },
  outfile: "dist/croquemotel-optimizer.user.js",
});
console.log(`dist/croquemotel-optimizer.user.js ${version}`);
