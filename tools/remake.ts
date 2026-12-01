import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** The remake's commit the deep tests run against; raise it on purpose, never implicitly. */
export const REMAKE_COMMIT = "737672ab1c97100e84fac674ceeda40fb69ecdcf";
/**
 * PostgreSQL's socket path is limited to about 107 characters: CI puts the
 * remake in a short folder through REMAKE_DIR.
 */
export const REMAKE_DIR = resolve(process.env.REMAKE_DIR ?? ".cache/croquemotel");
const REMAKE_REPOSITORY = "https://gitlab.com/eternaltwin/croquemotel/croquemotel.git";
const INSTALLED_MARKER = join(REMAKE_DIR, ".installed-commit");

/**
 * Clones the remake at the pinned commit, installs its dependencies and
 * builds its client, each only when missing.
 *
 * @spec ci.deep-cache
 */
export function ensureRemake(): void {
  ensureInstalled();
  hydrateEmbeddedPostgres();
  if (!existsSync(join(REMAKE_DIR, "public", "index.html"))) {
    execFileSync("npm", ["run", "build:client"], { cwd: REMAKE_DIR, stdio: "inherit" });
  }
}

function ensureInstalled(): void {
  if (!existsSync(join(REMAKE_DIR, ".git"))) {
    execFileSync("git", ["clone", "--quiet", REMAKE_REPOSITORY, REMAKE_DIR], { stdio: "inherit" });
  }
  const installed = existsSync(INSTALLED_MARKER) ? readFileSync(INSTALLED_MARKER, "utf8").trim() : null;
  if (installed === REMAKE_COMMIT) return;
  execFileSync("git", ["fetch", "--quiet", "origin", REMAKE_COMMIT], { cwd: REMAKE_DIR, stdio: "inherit" });
  execFileSync("git", ["checkout", "--quiet", "--force", REMAKE_COMMIT], { cwd: REMAKE_DIR, stdio: "inherit" });
  execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: REMAKE_DIR, stdio: "inherit" });
  writeFileSync(INSTALLED_MARKER, REMAKE_COMMIT);
}

/**
 * embedded-postgres restores its library links in a `postinstall` script,
 * which an npm configured with `ignore-scripts` never runs. Only this one
 * script is run, never the others.
 */
function hydrateEmbeddedPostgres(): void {
  const packages = join(REMAKE_DIR, "node_modules", "@embedded-postgres");
  if (!existsSync(packages)) return;
  for (const platform of readdirSync(packages)) {
    const script = join(packages, platform, "scripts", "hydrate-symlinks.js");
    if (existsSync(script)) execFileSync("node", [script], { cwd: join(packages, platform), stdio: "inherit" });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) ensureRemake();
