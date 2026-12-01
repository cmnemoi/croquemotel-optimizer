import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { userscriptHeader } from "./userscript-header.ts";

const REPOSITORY = "cmnemoi/croquemotel-optimizer";
const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

await build({
  entryPoints: ["src/infrastructure/userscript/main.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  banner: { js: userscriptHeader({ version, repository: REPOSITORY }) },
  outfile: "dist/croquemotel-optimizer.user.js",
});
console.log(`dist/croquemotel-optimizer.user.js ${version}`);
