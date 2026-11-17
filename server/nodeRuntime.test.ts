import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SUPPORTED_NODE_RANGE, checkNodeRuntime, isSupportedNodeVersion } from "./nodeRuntime";
// @ts-ignore - plain .mjs install-time script, no type declarations
import { isSupportedNodeVersion as preinstallCheck } from "../scripts/check-node-version.mjs";

const CASES: Array<[string, boolean]> = [
  ["18.20.6", false],
  ["20.19.0", false],
  ["22.11.0", false],
  ["22.12.0", true],
  ["22.16.0", true],
  ["v22.23.5", true],
  ["23.0.0", false],
  ["23.6.1", false],
  ["23.11.0", false],
  ["24.0.0", true],
  ["24.22.3", true],
  ["25.0.0", false],
  ["25.9.0", false],
  ["26.0.0", true],
  ["26.13.1", true],
  ["27.0.0", true],
  ["garbage", false],
];

test("server guard accepts only supported Node.js releases", () => {
  for (const [v, expected] of CASES) assert.equal(isSupportedNodeVersion(v), expected, v);
});

test("preinstall script applies the same rule as the server guard", () => {
  for (const [v, expected] of CASES) assert.equal(preinstallCheck(v), expected, v);
});

test("package.json engines.node matches the guarded range", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.engines.node, SUPPORTED_NODE_RANGE);
  assert.match(pkg.scripts.preinstall, /check-node-version\.mjs/);
  assert.equal(readFileSync(new URL("../.nvmrc", import.meta.url), "utf8").trim(), "26");
});

test("unsupported runtime is rejected unless explicitly overridden", () => {
  const blocked = checkNodeRuntime("23.11.0", {});
  assert.equal(blocked.ok, false);
  assert.equal(blocked.ok === false && blocked.overridden, false);
  assert.match(blocked.ok === false ? blocked.message : "", /CVE-2025-23084/);
  const overridden = checkNodeRuntime("23.11.0", { ALLOW_UNSUPPORTED_NODE: "true" });
  assert.equal(overridden.ok === false && overridden.overridden, true);
  assert.equal(checkNodeRuntime("26.13.1", {}).ok, true);
});
