/**
 * Unit tests — document-security label values and the search `degraded` block
 * (document-security-api-indicator, search-degraded-response).
 * Run: npm run test:handover
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DOCUMENT_SECURITY_TEXT, isDocumentSecurity, readDocumentSecurity } from "./documentSecurity";
import { degradedReasonText, readDegraded, splitDegraded } from "./searchDegraded";

describe("HO-6: document-security label values", () => {
  it("accepts exactly the three backend values", () => {
    for (const v of ["enforced", "not_enforced", "unknown"]) assert.ok(isDocumentSecurity(v));
    for (const v of ["", "true", null, undefined, "Enforced"]) assert.ok(!isDocumentSecurity(v));
  });

  it("reads the value from each endpoint's body (live shapes)", () => {
    assert.equal(readDocumentSecurity({ pipeline_name: "doc_sec_19_v1_d1", pipeline_id: null, document_security: "enforced" }), "enforced");
    assert.equal(readDocumentSecurity({ search_api_name: "x", document_security: "not_enforced" }), "not_enforced");
    assert.equal(readDocumentSecurity({ detail: "Search API 'zz' not found" }), null);
    assert.equal(readDocumentSecurity(null), null);
  });

  it("'unknown' is never worded as 'not enforced'", () => {
    assert.equal(DOCUMENT_SECURITY_TEXT.unknown.label, "not yet determined");
    assert.notEqual(DOCUMENT_SECURITY_TEXT.unknown.label, DOCUMENT_SECURITY_TEXT.not_enforced.label);
    assert.match(DOCUMENT_SECURITY_TEXT.unknown.meaning, /filtered as if enforced/);
  });
});

describe("HO-7: search degraded block", () => {
  it("absent key → nothing degraded", () => {
    assert.deepEqual(readDegraded({ query: "q", results: [] }), []);
    assert.deepEqual(readDegraded(null), []);
    assert.deepEqual(readDegraded({ degraded: "oops" }), []);
  });

  it("keeps well-formed entries only", () => {
    const entries = readDegraded({
      degraded: [
        { signal: "confidence", reason: "document_metadata_unavailable" },
        { signal: "results", reason: "confidence_threshold_filtered", count: 3 },
        { reason: "no_signal" },
      ],
    });
    assert.equal(entries.length, 2);
  });

  it("separates the informational threshold filter from faults", () => {
    const { faults, filtered } = splitDegraded([
      { signal: "ranking", reason: "reranker_unavailable" },
      { signal: "results", reason: "confidence_threshold_filtered", count: 3 },
    ]);
    assert.deepEqual(faults.map((e) => e.reason), ["reranker_unavailable"]);
    assert.equal(filtered[0].count, 3);
  });

  it("maps every documented reason to text, and never shows an unknown reason raw", () => {
    for (const reason of ["trust_rules_unavailable", "document_metadata_unavailable", "reranker_unavailable", "query_logging_disabled"]) {
      assert.ok(!degradedReasonText({ signal: "x", reason }).includes("_"), reason);
    }
    assert.equal(degradedReasonText({ signal: "ranking", reason: "new_thing_down" }), "ranking: new thing down");
  });
});
