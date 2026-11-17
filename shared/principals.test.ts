/**
 * Unit tests — security-group principals (Chat V1: AU-5, AU-6, AU-7).
 * Run: npm run test:chat
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PUBLIC_PRINCIPAL, checkPrincipal, firstPrincipalError, normalizePrincipals } from "./principals";

describe("principal format", () => {
  it("AU-6: accepts namespace:group:name", () => {
    assert.deepEqual(checkPrincipal("claims:group:finance"), { valid: true });
    assert.equal(checkPrincipal("hr.eu:group:payroll-team").valid, true);
    assert.equal(checkPrincipal("corp:group:jane@example.com").valid, true);
  });

  it("AU-6: accepts the reserved public:all principal", () => {
    assert.equal(PUBLIC_PRINCIPAL, "public:all");
    assert.deepEqual(checkPrincipal("public:all"), { valid: true });
  });

  it("AU-6: rejects anything else with a readable error", () => {
    for (const bad of ["finance", "claims:finance", "claims:team:finance", "claims:group:", ":group:x", "a b:group:c"]) {
      const r = checkPrincipal(bad);
      assert.equal(r.valid, false, bad);
      assert.match(r.error ?? "", /namespace:group:name|Empty/, bad);
    }
    assert.equal(checkPrincipal("   ").error, "Empty principal");
  });

  it("AU-7: warns (does not block) on upper-case letters — matching is exact", () => {
    const r = checkPrincipal("Claims:group:Finance");
    assert.equal(r.valid, true);
    assert.match(r.warning ?? "", /case-sensitive/);
  });

  it("AU-6: trims before checking", () => {
    assert.equal(checkPrincipal("  claims:group:finance  ").valid, true);
  });
});

describe("principal lists", () => {
  it("AU-5: one principal per chip — trims, drops empties and duplicates, keeps order", () => {
    assert.deepEqual(normalizePrincipals([" b:group:x ", "", "a:group:y", "b:group:x"]), ["b:group:x", "a:group:y"]);
  });

  it("AU-6: the first blocking error is reported; warnings do not block", () => {
    assert.equal(firstPrincipalError(["a:group:x", "Upper:group:X"]), undefined);
    assert.match(firstPrincipalError(["a:group:x", "oops", "also-bad"]) ?? "", /"oops"/);
  });
});
