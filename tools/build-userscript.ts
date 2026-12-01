import { build } from "esbuild";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version?: string };

const HEADER = `// ==UserScript==
// @name         CroqueMotel Optimizer
// @namespace    croquemotel-optimizer
// @version      ${version ?? "0.0.0"}
// @description  Place les clients de la file d'attente là où ils rapportent le plus.
// @match        https://croquemotel.eternaltwin.org/game*
// @grant        none
// @run-at       document-idle
// ==/UserScript==`;

await build({
  entryPoints: ["src/infrastructure/userscript/main.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  banner: { js: HEADER },
  outfile: "dist/croquemotel-optimizer.user.js",
});
console.log("dist/croquemotel-optimizer.user.js");
