#!/usr/bin/env node
/**
 * npm "preinstall" guard (CVE fix FE-04, CVE-2025-23084).
 *
 * npm does not enforce the project's own package.json "engines" range (not even
 * with engine-strict), so `npm ci` / `npm install` would succeed on an
 * end-of-life Node.js such as 23.x. This script makes them fail instead.
 * Runs before dependencies are installed, so it uses no packages.
 *
 * Same rule as server/nodeRuntime.ts (checked by server/nodeRuntime.test.ts).
 * Emergency override: ALLOW_UNSUPPORTED_NODE=true.
 */

import { pathToFileURL } from "node:url";

const RANGE = "^22.12.0 || ^24.0.0 || >=26.0.0";

export function isSupportedNodeVersion(version) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(version).trim());
  if (!m) return false;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  if (major === 22) return minor >= 12;
  if (major === 24) return true;
  return major >= 26;
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const version = process.versions.node;
  if (!isSupportedNodeVersion(version)) {
    const msg = `Unsupported Node.js ${version}. Supported: ${RANGE} (standard: Node 26 LTS, see .nvmrc). Node 23 and 25 are end-of-life (CVE-2025-23084).`;
    if (process.env.ALLOW_UNSUPPORTED_NODE === "true") {
      console.warn(`WARNING: ${msg} Continuing because ALLOW_UNSUPPORTED_NODE=true.`);
    } else {
      console.error(`ERROR: ${msg}`);
      process.exit(1);
    }
  }
}
