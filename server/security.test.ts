/**
 * Unit tests — SAST remediation helpers (M1, M2, M3, M7).
 * Spec: FixSummary/requirements/SAST_REMEDIATION_REQUIREMENTS.md
 * Run: npm run test:security
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { pathSegments, resolveInside, splitAtShareRoot } from "./fileShare";
import { SECRET_MASK, describeBody, maskSecrets, restoreMaskedSecrets } from "./redact";

const ROOT = path.join(os.tmpdir(), "cc-share-test", "SampleInput");

describe("file share containment (M2, M3)", () => {
  it("M2: resolves nested sub-folders inside the root", () => {
    assert.equal(
      resolveInside(ROOT, "johnson", "ClaimsManagement", "CLM6008", "01_Claim_Form.pdf"),
      path.join(ROOT, "johnson", "ClaimsManagement", "CLM6008", "01_Claim_Form.pdf"),
    );
  });

  it("M2: refuses '..' segments that leave the root", () => {
    assert.equal(resolveInside(ROOT, "..", "secret.txt"), null);
    assert.equal(resolveInside(ROOT, "johnson", "..", "..", "x.pdf"), null);
  });

  it("M2: refuses a sibling folder that only shares the root's prefix", () => {
    assert.equal(resolveInside(ROOT, "..", "SampleInput2", "x.pdf"), null);
  });

  it("M2: refuses absolute paths and the root itself", () => {
    assert.equal(resolveInside(ROOT, path.resolve(os.tmpdir(), "other.pdf")), null);
    assert.equal(resolveInside(ROOT), null);
    assert.equal(resolveInside("", "x.pdf"), null);
  });

  it("M3: re-roots a stored UNC path after its share folder and drops the host", () => {
    const shared = splitAtShareRoot("\\\\attacker-host\\SampleInput\\johnson\\MSA.pdf");
    assert.ok(shared);
    assert.deepEqual(shared.segments, ["johnson", "MSA.pdf"]);
    assert.equal(shared.root.toLowerCase().includes("attacker-host"), false);
  });

  it("M3: a path outside any known share root is not mapped", () => {
    assert.equal(splitAtShareRoot("\\\\attacker-host\\c$\\Windows\\win.ini"), null);
    assert.deepEqual(pathSegments("a/b\\c//d"), ["a", "b", "c", "d"]);
  });
});

describe("secret masking (M1, M7)", () => {
  const stored = {
    bucketName: "docs",
    accessKeyId: "AKIA123",
    secretAccessKey: "s3cr3t",
    nested: { serviceAccountJson: "{...}", pathPrefix: "in/" },
  };

  it("M1: masks secret-named fields at any depth and keeps the rest", () => {
    const masked = maskSecrets(stored);
    assert.equal(masked.bucketName, "docs");
    assert.equal(masked.accessKeyId, SECRET_MASK);
    assert.equal(masked.secretAccessKey, SECRET_MASK);
    assert.equal(masked.nested.serviceAccountJson, SECRET_MASK);
    assert.equal(masked.nested.pathPrefix, "in/");
    assert.equal(stored.secretAccessKey, "s3cr3t", "the original is not modified");
  });

  it("M1: a masked value sent back on update keeps the stored secret", () => {
    const incoming = { ...maskSecrets(stored), bucketName: "docs-2", accessKeyId: "AKIA999" };
    const merged = restoreMaskedSecrets(incoming, stored) as typeof stored;
    assert.equal(merged.bucketName, "docs-2");
    assert.equal(merged.accessKeyId, "AKIA999");
    assert.equal(merged.secretAccessKey, "s3cr3t");
    assert.equal(merged.nested.serviceAccountJson, "{...}");
  });

  it("M7: describeBody logs field names only", () => {
    const line = describeBody({ username: "a", password: "hunter2" });
    assert.equal(line, "{ username, password }");
    assert.equal(line.includes("hunter2"), false);
  });
});
