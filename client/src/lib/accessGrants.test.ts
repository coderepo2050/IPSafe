/**
 * Unit tests — machine-account grant picker (service-account-pipeline-access-ui,
 * consumer-app-access-ui, document-security-api-indicator placement 3).
 * Payloads follow the live eligible endpoints (captured 2026-10-07).
 * Run: npm run test:handover
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { grantSaveRequest, grantedNames, parseAccessRows, revokedNames } from "./accessGrants";

describe("HO-4: grant picker rows — pipeline templates", () => {
  const payload = {
    templates: [
      { template_name: "hr_intake_v2", pipeline_names: ["hr_intake_v2_d1", "hr_intake_v2_d2"], granted: true },
      { template_name: "finance_export_v1", pipeline_names: ["finance_export_v1_d1"], granted: false },
      { pipeline_names: ["no_template_name"] },
    ],
  };

  it("one row per TEMPLATE, instances kept as secondary data, sorted by name", () => {
    const rows = parseAccessRows("pipeline", payload);
    assert.deepEqual(rows.map((r) => r.name), ["finance_export_v1", "hr_intake_v2"]);
    assert.deepEqual(rows[1].instances, ["hr_intake_v2_d1", "hr_intake_v2_d2"]);
  });

  it("granted is null on the create flow (no user_id → nothing to pre-check)", () => {
    const rows = parseAccessRows("pipeline", { templates: [{ template_name: "t", pipeline_names: [], granted: null }] });
    assert.equal(rows[0].granted, null);
  });

  it("empty or malformed payload → no rows (empty state, not a crash)", () => {
    assert.deepEqual(parseAccessRows("pipeline", {}), []);
    assert.deepEqual(parseAccessRows("pipeline", null), []);
  });
});

describe("HO-4: grant picker rows — consumer search APIs", () => {
  it("carries each API's document_security, and drops unrecognised values", () => {
    const rows = parseAccessRows("search-api", {
      search_apis: [
        { search_api_name: "docsec_e2e", granted: true, document_security: "enforced" },
        { search_api_name: "ab_test", granted: false, document_security: "unknown" },
        { search_api_name: "zz_weird", granted: false, document_security: "maybe" },
      ],
    });
    assert.deepEqual(
      rows.map((r) => [r.name, r.documentSecurity]),
      [["ab_test", "unknown"], ["docsec_e2e", "enforced"], ["zz_weird", undefined]],
    );
  });
});

describe("HO-5: authoritative PUT semantics", () => {
  const rows = parseAccessRows("search-api", {
    search_apis: [
      { search_api_name: "a", granted: true },
      { search_api_name: "b", granted: true },
      { search_api_name: "c", granted: false },
    ],
  });

  it("an edit starts from the granted rows, never from an empty selection", () => {
    assert.deepEqual(Array.from(grantedNames(rows)).sort(), ["a", "b"]);
  });

  it("names what a shorter list would revoke", () => {
    assert.deepEqual(revokedNames(grantedNames(rows), new Set(["a", "c"])), ["b"]);
    assert.deepEqual(revokedNames(grantedNames(rows), new Set()), ["a", "b"]);
  });

  it("builds the exact PUT bodies the backend expects", () => {
    assert.deepEqual(grantSaveRequest("pipeline", "u-1", ["hr_intake_v2", "finance_export_v1"]), {
      url: "/api/pipeline/trigger-grants/u-1",
      body: { template_names: ["finance_export_v1", "hr_intake_v2"] },
    });
    assert.deepEqual(grantSaveRequest("search-api", "u/2", ["hr_policies_60303ebe"]), {
      url: "/api/search-api/consumer-grants/u%2F2",
      body: { search_api_names: ["hr_policies_60303ebe"] },
    });
  });
});
