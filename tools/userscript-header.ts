const ASSET = "croquemotel-optimizer.user.js";

/**
 * The Tampermonkey metadata block of the built userscript.
 *
 * @spec cd.auto-update
 */
export function userscriptHeader(release: { version: string; repository: string }): string {
  const latest = `https://github.com/${release.repository}/releases/latest/download/${ASSET}`;
  return [
    "// ==UserScript==",
    "// @name         CroqueMotel Optimizer",
    "// @namespace    https://github.com/" + release.repository,
    `// @version      ${release.version}`,
    "// @description  Place les clients de la file d'attente là où ils rapportent le plus.",
    "// @license      Apache-2.0",
    `// @homepageURL  https://github.com/${release.repository}`,
    `// @supportURL   https://github.com/${release.repository}/issues`,
    `// @updateURL    ${latest}`,
    `// @downloadURL  ${latest}`,
    "// @match        https://croquemotel.eternaltwin.org/game*",
    "// @grant        none",
    "// @run-at       document-idle",
    "// ==/UserScript==",
  ].join("\n");
}
