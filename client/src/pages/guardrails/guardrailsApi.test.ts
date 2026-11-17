/**
 * Unit tests — guardrails API layer: readable errors (GRD-13) and the new sync
 * response (GRD-01). `fetch` is stubbed; nothing leaves the process.
 * Run: npm run test:guardrails
 */
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createGuardrailPolicy,
  normalizeSyncResponse,
  parseGuardrailFieldErrors,
  syncRegistry,
  type ApiError,
} from "./guardrailsApi";

const originalFetch = globalThis.fetch;
const originalLog = console.log;
const originalError = console.error;

function stubFetch(status: number, body: unknown) {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;
}

beforeEach(() => {
  console.log = () => {};
  console.error = () => {};
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  console.log = originalLog;
  console.error = originalError;
});

const policy = { name: "p", config: { timeout_ms: 5000, checks: [] } };
const list400 = [
  { field: "checks[2].check_type", code: "unknown_check_type", message: "Check 'toxicity' is not offered." },
  { field: "checks[0].config.entites", code: "unknown_config_key", message: "Unknown setting 'entites'." },
];

describe("GRD-13: readable save errors", () => {
  it("a 400 detail list never becomes [object Object]", async () => {
    stubFetch(400, { status: "error", message: "x", detail: list400 });
    await assert.rejects(createGuardrailPolicy(policy), (err: ApiError) => {
      assert.doesNotMatch(err.message, /object Object/);
      assert.match(err.message, /toxicity/);
      assert.equal(err.status, 400);
      assert.equal(err.fieldErrors?.length, 2);
      assert.equal(err.fieldErrors?.[0].field, "checks[2].check_type");
      assert.equal(err.fieldErrors?.[1].code, "unknown_config_key");
      return true;
    });
  });

  it("still reads the list when an older proxy put it under message", async () => {
    stubFetch(400, { status: "error", message: list400 });
    await assert.rejects(createGuardrailPolicy(policy), (err: ApiError) => {
      assert.equal(err.fieldErrors?.length, 2);
      assert.doesNotMatch(err.message, /object Object/);
      return true;
    });
  });

  it("a plain string detail is used as-is", async () => {
    stubFetch(409, { detail: "Policy already exists" });
    await assert.rejects(createGuardrailPolicy(policy), (err: ApiError) => {
      assert.equal(err.message, "Policy already exists");
      assert.deepEqual(err.fieldErrors, []);
      return true;
    });
  });

  it("falls back to the HTTP status when the body says nothing", async () => {
    stubFetch(500, {});
    await assert.rejects(createGuardrailPolicy(policy), /HTTP 500/);
  });

  it("parses FastAPI 422 lists into dotted paths", () => {
    const errs = parseGuardrailFieldErrors({
      detail: [{ loc: ["body", "config", "checks", 1, "mode"], msg: "Input should be 'redact' or 'block'", type: "enum" }],
    });
    assert.deepEqual(errs, [
      { field: "config.checks[1].mode", code: "enum", message: "Input should be 'redact' or 'block'" },
    ]);
  });

  it("skips entries without a message", () => {
    assert.deepEqual(parseGuardrailFieldErrors({ detail: [{ field: "x" }, 5, null] }), []);
    assert.deepEqual(parseGuardrailFieldErrors(null), []);
  });
});

describe("GRD-01: sync response", () => {
  it("reads added / total / captured_not_offered (names)", () => {
    assert.deepEqual(normalizeSyncResponse({ added: 2, total: 7, captured_not_offered: ["a", "b"] }), {
      added: 2, total: 7, waiting: ["a", "b"], waitingCount: 2,
    });
  });

  it("accepts lists for added and objects for captured_not_offered", () => {
    const s = normalizeSyncResponse({ added: ["x"], captured_not_offered: [{ check_type: "x" }] });
    assert.deepEqual(s, { added: 1, total: null, waiting: ["x"], waitingCount: 1 });
  });

  it("GRD-02: counts checks waiting to be turned on, even from a bare number", () => {
    assert.equal(normalizeSyncResponse({ captured_not_offered: 3 }).waitingCount, 3);
  });

  it("still understands the old synced / total_engines fields", () => {
    assert.deepEqual(normalizeSyncResponse({ synced: 1, total_engines: 9 }), {
      added: 1, total: 9, waiting: [], waitingCount: 0,
    });
  });

  it("syncRegistry returns the normalised summary", async () => {
    stubFetch(200, { added: 1, total: 5, captured_not_offered: ["new_check"] });
    assert.deepEqual(await syncRegistry(), { added: 1, total: 5, waiting: ["new_check"], waitingCount: 1 });
  });
});
