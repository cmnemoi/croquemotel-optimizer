import type { IRuleSetType } from "dependency-cruiser";

const CORE = "(^|/)core/";

/** @spec arch.core-is-isolated @spec arch.domain-does-not-know-application */
export const architectureRules: IRuleSetType = {
  forbidden: [
    {
      name: "core-is-isolated-from-infrastructure",
      severity: "error",
      from: { path: CORE },
      to: { path: "(^|/)infrastructure/" },
    },
    {
      name: "core-is-isolated-from-packages",
      severity: "error",
      from: { path: CORE },
      to: { dependencyTypes: ["core", "npm", "npm-dev", "npm-optional", "npm-peer", "npm-no-pkg", "npm-unknown"] },
    },
    {
      name: "domain-does-not-know-application",
      severity: "error",
      from: { path: "(^|/)core/domain/" },
      to: { path: "(^|/)core/application/" },
    },
  ],
};
