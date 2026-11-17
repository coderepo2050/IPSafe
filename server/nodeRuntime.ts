/**
 * Node.js runtime guard (CVE fix FE-04, CVE-2025-23084).
 *
 * package.json "engines" only warns - npm does not enforce the project's own
 * engines range, even with engine-strict. This guard stops the server from
 * starting on an unsupported or end-of-life Node.js release (23.x, 25.x,
 * anything below 22.12). Supported: 22.12+ on the 22.x line, 24.x, and 26+
 * (the standard is Node 26 LTS, see .nvmrc).
 *
 * Keep in sync with package.json "engines.node" and
 * scripts/check-node-version.mjs (the same rule at npm install time);
 * server/nodeRuntime.test.ts checks all three agree.
 *
 * Emergency override: ALLOW_UNSUPPORTED_NODE=true starts anyway with a warning.
 */

export const SUPPORTED_NODE_RANGE = "^22.12.0 || ^24.0.0 || >=26.0.0";

export function isSupportedNodeVersion(version: string): boolean {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!m) return false;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  if (major === 22) return minor >= 12;
  if (major === 24) return true;
  return major >= 26;
}

export type NodeRuntimeCheck =
  | { ok: true; version: string }
  | { ok: false; version: string; overridden: boolean; message: string };

export function checkNodeRuntime(
  version: string = process.versions.node,
  env: NodeJS.ProcessEnv = process.env,
): NodeRuntimeCheck {
  if (isSupportedNodeVersion(version)) return { ok: true, version };
  const overridden = env.ALLOW_UNSUPPORTED_NODE === "true";
  const message =
    `Unsupported Node.js ${version}. Supported: ${SUPPORTED_NODE_RANGE} (standard: Node 26 LTS, see .nvmrc). ` +
    `Node 23 and 25 are end-of-life (CVE-2025-23084).` +
    (overridden ? " Starting anyway because ALLOW_UNSUPPORTED_NODE=true." : " Set ALLOW_UNSUPPORTED_NODE=true only as a temporary emergency override.");
  return { ok: false, version, overridden, message };
}

/** Exits the process on an unsupported runtime unless explicitly overridden. */
export function enforceNodeRuntime(): void {
  const result = checkNodeRuntime();
  if (result.ok) return;
  if (result.overridden) {
    console.warn(`[security] WARNING: ${result.message}`);
    return;
  }
  console.error(`[security] ${result.message}`);
  process.exit(1);
}
