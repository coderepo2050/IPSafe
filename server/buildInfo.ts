import fs from "fs";
import path from "path";

/**
 * Identifies which deployed instance of the app this process is, and which build
 * of the source it is running.
 *
 * Every value comes from environment variables set by the deploy pipeline, with
 * local-development fallbacks so `npm run dev` still reports something sensible.
 * Nothing here is baked in at build time, so the same `dist/` artifact can be
 * promoted between environments and will correctly report where it landed.
 */

export type AppEnvironment = "development" | "qa" | "uat" | "production" | "local";

const KNOWN_ENVIRONMENTS: readonly string[] = [
  "development",
  "qa",
  "uat",
  "production",
  "local",
];

/** Port each deployed environment owns. Kept here so there is exactly one source of truth. */
export const ENVIRONMENT_PORTS: Record<AppEnvironment, number> = {
  development: 5000,
  qa: 5001,
  uat: 5002,
  production: 5005,
  local: 6001,
};

function resolveEnvironment(): AppEnvironment {
  const raw = (process.env.APP_ENV ?? "").trim().toLowerCase();
  if (KNOWN_ENVIRONMENTS.includes(raw)) {
    return raw as AppEnvironment;
  }
  // No APP_ENV means nobody deployed this - it is a developer's own machine.
  return "local";
}

function resolveVersion(): string {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;

  // Deployed: the process runs with cwd = deploy dir, package.json alongside dist/.
  // Dev: the process runs from frontend/, package.json alongside server/.
  // Both are covered by cwd; the parent is a fallback for unusual launch dirs.
  const candidates = [
    path.resolve(process.cwd(), "package.json"),
    path.resolve(process.cwd(), "..", "package.json"),
  ];

  for (const candidate of candidates) {
    try {
      const pkg = JSON.parse(fs.readFileSync(candidate, "utf8")) as { version?: string };
      if (pkg.version) return pkg.version;
    } catch {
      // Not readable or not JSON - try the next candidate.
    }
  }

  return "0.0.0";
}

const environment = resolveEnvironment();
const commit = (process.env.APP_COMMIT ?? "").trim();

export const buildInfo = {
  /** Which deployed environment this is. "local" when run from a developer machine. */
  environment,
  /** Semantic version from package.json, or APP_VERSION when the pipeline overrides it. */
  version: resolveVersion(),
  /** Full commit SHA the build came from. Empty when built outside a pipeline. */
  commit,
  /** First 8 characters of the commit, for display. */
  shortCommit: commit ? commit.slice(0, 8) : "",
  /** ISO timestamp of when the pipeline built this artifact. */
  buildTime: process.env.APP_BUILD_TIME ?? "",
  /** The port this environment is supposed to own. */
  expectedPort: ENVIRONMENT_PORTS[environment],
  /** True for anything the pipeline deployed, false on a developer machine. */
  isDeployed: environment !== "local",

  // The three below exist so the status dashboard needs nothing but this endpoint.
  // Reading them from here rather than calling the Azure DevOps API means the
  // dashboard stores no credentials and keeps working if that subscription lapses.

  /** Pipeline run name, e.g. "Frontend [QA] 20260821.2". Empty outside a pipeline. */
  buildNumber: process.env.APP_BUILD_NUMBER ?? "",
  /** Deep link to the pipeline run that produced this build. */
  runUrl: process.env.APP_RUN_URL ?? "",
  /** Branch this was built from, e.g. "qa". */
  branch: process.env.APP_BRANCH ?? "",
} as const;

export type BuildInfo = typeof buildInfo;
